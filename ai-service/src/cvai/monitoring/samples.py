"""The anonymous facts the log analyser works from.

A `RunSample` is what one `/v1/run` did, reduced to numbers and labels: which
agents ran, how long each took, which error codes came back, and the quality
signals a run produces anyway (Critic rounds, removed claims, the writing
score before and after). No question, resume, posting or model output.

Samples come from two places with the same shape: the `ai_runs` /
`agent_steps` / `run_quality` tables when there is a database, and an
in-memory buffer of recent runs otherwise, so the analyser still works on a
laptop with no database and no network.
"""

from __future__ import annotations

import logging
import threading
from collections import deque
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class StepSample:
    agent: str
    action: str
    status: str
    duration_ms: int | None = None
    capability: str | None = None


@dataclass(frozen=True)
class RunSample:
    run_id: str
    created_at: datetime
    status: str  # succeeded | failed
    duration_ms: int | None
    error_codes: tuple[str, ...] = ()
    #: capability -> error code, for the agents that failed in this run.
    failed_agents: dict[str, str] = field(default_factory=dict)
    llm_calls: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    models: tuple[str, ...] = ()
    steps: tuple[StepSample, ...] = ()
    quality: dict[str, Any] = field(default_factory=dict)

    def as_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["created_at"] = self.created_at.isoformat()
        return data


#: Outcomes caused by what the user sent, not by the service: a scanned PDF,
#: a document that is not a resume. Reported, but not counted as errors.
INPUT_CODES = frozenset({
    "no_text_layer", "empty_document", "not_a_resume", "not_a_job_posting",
    "not_enough_information", "job_not_found", "no_jobs_found",
})


def system_codes(run: "RunSample") -> tuple[str, ...]:
    return tuple(code for code in run.error_codes if code not in INPUT_CODES)


def has_system_error(run: "RunSample") -> bool:
    return run.status == "failed" and not run.error_codes or bool(system_codes(run))


_QUALITY_KEYS = ("critic_rounds", "removed_claims", "writing_before", "writing_after", "router_fallback")


def quality_of(result: Any) -> dict[str, Any]:
    """Numbers only. Taken from what the Writer and the router already report."""
    quality: dict[str, Any] = {"router_fallback": bool(result.decision.get("used_fallback"))}
    for written in result.outputs.values():
        if isinstance(written, dict) and "rounds" in written and "removed" in written:
            quality["critic_rounds"] = int(written["rounds"])
            quality["removed_claims"] = len(written["removed"])
            for key in ("writing_before", "writing_after"):
                value = written.get(key)
                if isinstance(value, (int, float)):
                    quality[key] = float(value)
            break
    return quality


def sample_of(result: Any, duration_ms: int, *, now: datetime | None = None) -> RunSample:
    failed = {
        capability: outcome.get("code") or "unexpected"
        for capability, outcome in result.outcomes.items()
        if outcome.get("status") != "ok"
    }
    usage = result.usage or {}
    return RunSample(
        run_id=result.run_id,
        created_at=now or datetime.now(timezone.utc),
        status="failed" if result.status == "failed" else "succeeded",
        duration_ms=duration_ms,
        error_codes=tuple(failed.values()),
        failed_agents=failed,
        llm_calls=int(usage.get("llm_call_count") or 0),
        input_tokens=int(usage.get("input_tokens") or 0),
        output_tokens=int(usage.get("output_tokens") or 0),
        models=tuple(usage.get("models") or ()),
        steps=tuple(
            StepSample(
                agent=str(step["agent"]),
                action=str(step["action"]),
                status=str(step["status"]),
                duration_ms=step.get("duration_ms"),
                capability=step.get("capability"),
            )
            for step in result.steps
        ),
        quality=quality_of(result),
    )


class RecentRuns:
    """The last runs this process served. Used when there is no database."""

    def __init__(self, size: int = 1000) -> None:
        self._runs: deque[RunSample] = deque(maxlen=size)
        self._lock = threading.Lock()

    def add(self, sample: RunSample) -> None:
        with self._lock:
            self._runs.append(sample)

    def since(self, start: datetime) -> list[RunSample]:
        with self._lock:
            return [r for r in self._runs if r.created_at >= start]

    def __len__(self) -> int:
        return len(self._runs)


class SampledRunStore:
    """Wraps the real run store and keeps a sample of every run in memory."""

    def __init__(self, inner: Any, recent: RecentRuns) -> None:
        self.inner = inner
        self.recent = recent

    def save(self, result: Any, *, user_id: str | None, duration_ms: int) -> None:
        try:
            self.recent.add(sample_of(result, duration_ms))
        except Exception as exc:  # noqa: BLE001 - monitoring must not cost the user an answer
            logger.warning("Run %s was not sampled: %s", getattr(result, "run_id", "?"), type(exc).__name__)
        self.inner.save(result, user_id=user_id, duration_ms=duration_ms)


# --- database ----------------------------------------------------------------

_RUNS = """
select r.id::text, r.created_at, r.status::text, r.duration_ms, r.error_code,
       r.llm_call_count, coalesce(r.input_tokens, 0), coalesce(r.output_tokens, 0), r.model
from public.ai_runs r
where r.created_at >= %s and r.request_type = 'run'
order by r.created_at
"""

_STEPS = """
select s.ai_run_id::text, s.agent, s.action, s.status::text, s.duration_ms, s.capability::text
from public.agent_steps s
join public.ai_runs r on r.id = s.ai_run_id
where r.created_at >= %s and r.request_type = 'run'
order by s.ai_run_id, s.seq
"""

_QUALITY = """
select q.ai_run_id::text, q.quality, q.failed_agents
from public.run_quality q
join public.ai_runs r on r.id = q.ai_run_id
where r.created_at >= %s
"""


def load_from_database(dsn: str, hours: float, *, connect: Any | None = None) -> list[RunSample]:
    """Raises when the database cannot be read; the caller decides what that means."""
    if connect is None:
        import psycopg

        connect = psycopg.connect
    start = datetime.now(timezone.utc) - timedelta(hours=hours)
    with connect(dsn, connect_timeout=5, prepare_threshold=None) as connection:
        runs = connection.execute(_RUNS, (start,)).fetchall()
        steps = connection.execute(_STEPS, (start,)).fetchall()
        try:
            quality_rows = connection.execute(_QUALITY, (start,)).fetchall()
        except Exception:  # noqa: BLE001 - the table arrives with migration 0015
            connection.rollback()
            quality_rows = []

    steps_of: dict[str, list[StepSample]] = {}
    for run_id, agent, action, status, duration, capability in steps:
        steps_of.setdefault(run_id, []).append(StepSample(agent, action, status, duration, capability))
    quality_of_run = {run_id: (quality or {}, failed or {}) for run_id, quality, failed in quality_rows}

    samples = []
    for run_id, created, status, duration, error_code, calls, tokens_in, tokens_out, model in runs:
        quality, failed = quality_of_run.get(run_id, ({}, {}))
        codes = tuple(failed.values()) if failed else ((error_code,) if error_code else ())
        samples.append(
            RunSample(
                run_id=run_id,
                created_at=created if created.tzinfo else created.replace(tzinfo=timezone.utc),
                status="failed" if status == "failed" else "succeeded",
                duration_ms=duration,
                error_codes=codes,
                failed_agents=dict(failed),
                llm_calls=calls or 0,
                input_tokens=tokens_in,
                output_tokens=tokens_out,
                models=tuple(m.strip() for m in (model or "").split(",") if m.strip()),
                steps=tuple(steps_of.get(run_id, [])),
                quality=dict(quality),
            )
        )
    return samples
