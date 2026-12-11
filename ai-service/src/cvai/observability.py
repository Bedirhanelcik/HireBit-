"""Run recording.

Collects what an operation actually did, so the trace the UI renders is a read
of recorded fact rather than a story the frontend tells while it waits. Nothing
is recorded that did not happen: a step appears here only after the work it
describes has returned.

What deliberately never enters a step: prompts, model completions, resume text,
or any chain of thought. These rows are rendered to users and persisted to
`agent_steps`, whose `detail` column is capped at 500 characters precisely to
keep that boundary obvious.
"""

from __future__ import annotations

import time
from dataclasses import dataclass, field

from cvai.capabilities import Agent, Capability

MAX_DETAIL_CHARS = 500


@dataclass(frozen=True)
class Step:
    seq: int
    agent: str
    action: str
    status: str
    capability: str | None = None
    tool: str | None = None
    detail: str | None = None
    duration_ms: int | None = None

    def as_dict(self) -> dict[str, object]:
        return {
            "seq": self.seq,
            "agent": self.agent,
            "action": self.action,
            "status": self.status,
            "capability": self.capability,
            "tool": self.tool,
            "detail": self.detail,
            "duration_ms": self.duration_ms,
        }


@dataclass
class RunRecorder:
    """Accumulates steps for one logical operation."""

    steps: list[Step] = field(default_factory=list)
    _clock: object = field(default=time.perf_counter, repr=False)

    def record(
        self,
        *,
        agent: Agent | str,
        action: str,
        status: str,
        capability: Capability | None = None,
        tool: str | None = None,
        detail: str | None = None,
        duration_ms: int | None = None,
    ) -> Step:
        step = Step(
            seq=len(self.steps) + 1,
            agent=agent.value if isinstance(agent, Agent) else agent,
            action=action,
            status=status,
            capability=capability.value if capability else None,
            tool=tool,
            detail=_trim(detail),
            duration_ms=duration_ms,
        )
        self.steps.append(step)
        return step

    def timed(self, **kwargs):
        """Context manager that records a step with its measured duration.

        The status is set from the outcome: `ok` when the block returns, and
        `failed` when it raises -- so a failure is recorded rather than leaving
        a gap the UI would render as if the step never started.
        """
        return _TimedStep(self, kwargs)

    def as_dicts(self) -> list[dict[str, object]]:
        return [s.as_dict() for s in self.steps]


class _TimedStep:
    def __init__(self, recorder: RunRecorder, kwargs: dict) -> None:
        self._recorder = recorder
        self._kwargs = kwargs
        self._start = 0.0
        # Both are settable from inside the block and both are read on exit.
        # `status` existing here is load-bearing: __exit__ reads it, so leaving
        # it undeclared turned every timed step into an AttributeError.
        self.detail: str | None = None
        self.status: str | None = None

    def __enter__(self) -> "_TimedStep":
        self._start = time.perf_counter()
        return self

    def __exit__(self, exc_type, exc, tb) -> bool:
        duration = int((time.perf_counter() - self._start) * 1000)
        kwargs = dict(self._kwargs)

        # Values set inside the block win: they describe the outcome, which is
        # always more informative than anything written in advance.
        if self.detail is not None:
            kwargs["detail"] = self.detail
        # `status` must be honoured too, not just `detail`. Reading only the
        # detail meant a step that explicitly reported "empty" -- an agent that
        # ran but produced nothing usable -- was still recorded as "ok", so the
        # trace asserted a success that had not happened.
        if self.status is not None:
            kwargs["status"] = self.status

        kwargs.setdefault("status", "ok")

        if exc_type is not None:
            # An exception overrides whatever the block managed to set.
            kwargs["status"] = "failed"
            kwargs["detail"] = _trim(kwargs.get("detail") or exc_type.__name__)

        self._recorder.record(duration_ms=duration, **kwargs)
        return False  # never swallow the exception


class _NullStep:
    """Stands in when nothing is recording, so agents need no branching."""

    detail: str | None = None
    status: str | None = None

    def __enter__(self) -> "_NullStep":
        return self

    def __exit__(self, *_: object) -> bool:
        return False


def optional_step(recorder: RunRecorder | None, **kwargs):
    """`recorder.timed(...)`, or a step that records nothing."""
    return recorder.timed(**kwargs) if recorder else _NullStep()


def _trim(text: str | None) -> str | None:
    if text is None:
        return None
    collapsed = " ".join(str(text).split())
    if len(collapsed) <= MAX_DETAIL_CHARS:
        return collapsed
    return collapsed[: MAX_DETAIL_CHARS - 1] + "…"
