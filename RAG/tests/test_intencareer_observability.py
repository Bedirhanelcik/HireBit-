"""Run recording.

These rows are what the UI renders as an "AI trace", and they are persisted to
`agent_steps`. The invariant under test is that a step says what actually
happened -- a recorder that reported success for work which failed or produced
nothing would turn the trace into exactly the decoration this project is built
to avoid.
"""

from __future__ import annotations

import pytest

from intencareer_ai.capabilities import Agent, Capability
from intencareer_ai.observability import MAX_DETAIL_CHARS, RunRecorder


def test_records_sequential_steps() -> None:
    recorder = RunRecorder()
    recorder.record(agent=Agent.RESUME, action="a", status="ok")
    recorder.record(agent=Agent.MATCHING, action="b", status="ok")

    assert [s.seq for s in recorder.steps] == [1, 2]
    assert [s.agent for s in recorder.steps] == ["resume", "matching"]


def test_enum_values_are_serialised_as_strings() -> None:
    recorder = RunRecorder()
    recorder.record(
        agent=Agent.KNOWLEDGE,
        action="search",
        status="ok",
        capability=Capability.RAG_SEARCH,
    )
    payload = recorder.as_dicts()[0]
    assert payload["agent"] == "knowledge"
    assert payload["capability"] == "rag_search"


def test_timed_step_measures_and_defaults_to_ok() -> None:
    recorder = RunRecorder()
    with recorder.timed(agent=Agent.RESUME, action="work") as step:
        step.detail = "did the work"

    recorded = recorder.steps[0]
    assert recorded.status == "ok"
    assert recorded.detail == "did the work"
    assert recorded.duration_ms is not None and recorded.duration_ms >= 0


def test_a_status_set_inside_the_block_is_honoured() -> None:
    """Regression test.

    The recorder originally read only `detail` from the block, so a step that
    explicitly reported "empty" -- an agent that ran but produced nothing
    usable -- was still written as "ok". The trace then asserted a success that
    had not happened, which is the one thing it must never do.
    """
    recorder = RunRecorder()
    with recorder.timed(agent=Agent.RESUME, action="explain") as step:
        step.status = "empty"
        step.detail = "nothing usable came back"

    assert recorder.steps[0].status == "empty"
    assert recorder.steps[0].detail == "nothing usable came back"


def test_an_exception_is_recorded_as_a_failure_and_re_raised() -> None:
    recorder = RunRecorder()

    with pytest.raises(ValueError):
        with recorder.timed(agent=Agent.JOB, action="parse"):
            raise ValueError("upstream exploded")

    recorded = recorder.steps[0]
    # Recorded, not swallowed: a gap in the trace would render as if the step
    # had never been attempted.
    assert recorded.status == "failed"
    assert "ValueError" in (recorded.detail or "")


def test_an_exception_overrides_a_status_set_in_the_block() -> None:
    recorder = RunRecorder()
    with pytest.raises(RuntimeError):
        with recorder.timed(agent=Agent.JOB, action="parse") as step:
            step.status = "ok"
            raise RuntimeError("boom")

    assert recorder.steps[0].status == "failed"


def test_detail_is_collapsed_and_capped() -> None:
    # agent_steps.detail is capped at 500 characters in the schema, so the cap
    # has to hold here or the insert fails at the end of a successful run.
    recorder = RunRecorder()
    recorder.record(agent="resume", action="x", status="ok", detail="word  \n\t " * 400)

    detail = recorder.steps[0].detail or ""
    assert len(detail) <= MAX_DETAIL_CHARS
    assert "\n" not in detail
    assert "\t" not in detail
    assert detail.endswith("…")


def test_detail_may_be_absent() -> None:
    recorder = RunRecorder()
    recorder.record(agent="resume", action="x", status="ok")
    assert recorder.steps[0].detail is None
