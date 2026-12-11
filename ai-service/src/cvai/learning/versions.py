"""The `prompt_versions` table: which prompt version each agent uses."""

from __future__ import annotations

import json
import logging

from cvai.prompts import _ROOT, set_active

logger = logging.getLogger(__name__)


def load_active(dsn: str | None) -> dict[str, str]:
    """Read the active versions and switch to them. v1 where none is set."""
    if not dsn:
        return {}
    import psycopg

    try:
        with psycopg.connect(dsn, connect_timeout=5, prepare_threshold=None) as connection:
            rows = connection.execute(
                "select agent, version from public.prompt_versions where is_active"
            ).fetchall()
    except Exception as exc:  # noqa: BLE001 - v1 works without the table
        logger.warning("Prompt versions were not read: %s", type(exc).__name__)
        return {}
    versions = dict(rows)
    set_active(versions)
    return versions


def record(dsn: str, agent: str, version: str, metrics: dict, *, activate: bool) -> None:
    """Store a version's evaluation; make it the active one if it passed."""
    import psycopg

    content = (_ROOT / agent / f"{version}.md").read_text(encoding="utf-8")
    with psycopg.connect(dsn, connect_timeout=5, prepare_threshold=None) as connection:
        with connection.transaction():
            if activate:
                connection.execute(
                    "update public.prompt_versions set is_active = false where agent = %s", (agent,)
                )
            connection.execute(
                """insert into public.prompt_versions (agent, version, content, eval_metrics, is_active)
                   values (%s, %s, %s, %s::jsonb, %s)
                   on conflict (agent, version) do update set
                     content = excluded.content, eval_metrics = excluded.eval_metrics,
                     is_active = excluded.is_active""",
                (agent, version, content, json.dumps(metrics), activate),
            )
