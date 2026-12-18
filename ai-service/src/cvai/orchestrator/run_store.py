"""Writes what a run did to `ai_runs` and `agent_steps`.

Only anonymous facts go in: which agent, which action, how long, how many
tokens. The question, the resume, the outputs and the router's written reason
stay out, because each of them can contain personal data.
"""

from __future__ import annotations

import logging
import re
import uuid
from collections.abc import Callable
from typing import Any, Protocol

from cvai.orchestrator.graph import RunResult

logger = logging.getLogger(__name__)


class RunStore(Protocol):
    def save(self, result: RunResult, *, user_id: str | None, duration_ms: int) -> None: ...


class NullRunStore:
    """Used when no database is configured."""

    def save(self, result: RunResult, *, user_id: str | None, duration_ms: int) -> None:
        return None


_INSERT_RUN = """
insert into public.ai_runs (
  id, user_id, request_type, intent, selected_capabilities, rejected_capabilities,
  model, status, error_code, duration_ms, retrieval_count,
  input_tokens, output_tokens, llm_call_count, finished_at
) values (
  %s, %s, %s, %s, %s::public.ai_capability[], %s::public.ai_capability[],
  %s, %s, %s, %s, %s, %s, %s, %s, now()
)
"""

_INSERT_STEP = """
insert into public.agent_steps (
  ai_run_id, seq, agent, capability, tool, action, status, detail, duration_ms
) values (%s, %s, %s, %s::public.ai_capability, %s, %s, %s::public.agent_step_status, %s, %s)
"""


_INSERT_QUALITY = """
insert into public.run_quality (ai_run_id, quality, failed_agents) values (%s, %s, %s)
"""


def _as_uuid(value: str | None) -> str | None:
    try:
        return str(uuid.UUID(value)) if value else None
    except ValueError:
        return None


class PostgresRunStore:
    """A failure here is logged and swallowed: the user already has an answer,
    and losing a log line is not a reason to take it away."""

    def __init__(self, dsn: str, *, connect: Callable[..., Any] | None = None) -> None:
        self._dsn = dsn
        if connect is None:
            import psycopg

            connect = psycopg.connect
        self._connect = connect

    def save(self, result: RunResult, *, user_id: str | None, duration_ms: int) -> None:
        try:
            # prepare_threshold=None: a pooled connection may not keep the
            # session a prepared statement lives in.
            with self._connect(self._dsn, connect_timeout=5, prepare_threshold=None) as connection:
                with connection.cursor() as cursor:
                    cursor.execute(_INSERT_RUN, self._run_row(result, user_id, duration_ms))
                    if result.steps:
                        cursor.executemany(_INSERT_STEP, self._step_rows(result))
        except Exception as exc:  # noqa: BLE001 - see the class docstring
            # The type only: a database error can quote the row.
            logger.warning("Run %s was not recorded: %s", result.run_id, type(exc).__name__)
            return
        self._save_quality(result)

    def _save_quality(self, result: RunResult) -> None:
        """Numbers for the log analyser, in their own transaction: a database
        without migration 0015 still records the run itself."""
        from psycopg.types.json import Jsonb

        from cvai.monitoring.samples import quality_of

        failed = {c: o.get("code") or "unexpected" for c, o in result.outcomes.items() if o["status"] != "ok"}
        try:
            with self._connect(self._dsn, connect_timeout=5, prepare_threshold=None) as connection:
                connection.execute(
                    _INSERT_QUALITY, (result.run_id, Jsonb(quality_of(result)), Jsonb(failed))
                )
        except Exception as exc:  # noqa: BLE001 - see the class docstring
            logger.warning("Quality of run %s was not recorded: %s", result.run_id, type(exc).__name__)

    @staticmethod
    def _run_row(result: RunResult, user_id: str | None, duration_ms: int) -> tuple:
        failed = [o["code"] for o in result.outcomes.values() if o["status"] != "ok"]
        usage = result.usage
        # The label comes from a model; keep it to the snake_case it should be.
        intent = re.sub(r"[^a-z_]", "", str(result.decision.get("intent", "")).lower())
        return (
            result.run_id,
            _as_uuid(user_id),
            "run",
            intent or None,
            result.decision["selected_capabilities"],
            result.decision["rejected_capabilities"],
            ", ".join(usage.get("models", [])) or None,
            "failed" if result.status == "failed" else "succeeded",
            failed[0] if failed else None,
            duration_ms,
            sum(step["tool"] == "rag_search" for step in result.steps),
            usage.get("input_tokens"),
            usage.get("output_tokens"),
            usage.get("llm_call_count", 0),
        )

    @staticmethod
    def _step_rows(result: RunResult) -> list[tuple]:
        return [
            (
                result.run_id,
                step["seq"],
                step["agent"],
                step["capability"],
                step["tool"],
                step["action"],
                step["status"],
                step["detail"],
                step["duration_ms"],
            )
            for step in result.steps
        ]
