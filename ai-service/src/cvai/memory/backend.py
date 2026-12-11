"""Where memory is kept: Postgres in the service, process memory in tests.

The LangGraph tables live in their own schema, `agent_memory`, which the
public API of Supabase does not expose. They hold conversations and are read
by this service only.
"""

from __future__ import annotations

from collections.abc import Callable, Sequence
from dataclasses import dataclass
from typing import Any

from langgraph.checkpoint.base import BaseCheckpointSaver
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.store.base import BaseStore
from langgraph.store.memory import InMemoryStore

SCHEMA = "agent_memory"

Embed = Callable[[Sequence[str]], list[list[float]]]


@dataclass
class MemoryBackend:
    checkpointer: BaseCheckpointSaver
    store: BaseStore
    closer: Callable[[], None] | None = None

    def close(self) -> None:
        if self.closer:
            self.closer()


def _index(embed: Embed | None, dims: int) -> dict[str, Any] | None:
    return {"dims": dims, "embed": embed, "fields": ["content"]} if embed else None


def in_process(embed: Embed | None = None, dims: int = 768) -> MemoryBackend:
    return MemoryBackend(InMemorySaver(), InMemoryStore(index=_index(embed, dims)))


def postgres(dsn: str, embed: Embed | None, dims: int = 768) -> MemoryBackend:
    from langgraph.checkpoint.postgres import PostgresSaver
    from langgraph.store.postgres import PostgresStore
    from psycopg.rows import dict_row
    from psycopg_pool import ConnectionPool

    pool = ConnectionPool(
        dsn,
        min_size=1,
        max_size=4,
        open=True,
        kwargs={
            "autocommit": True,
            "prepare_threshold": None,
            "row_factory": dict_row,
            # pgvector is installed in Supabase's `extensions` schema.
            "options": f"-c search_path={SCHEMA},extensions",
        },
    )
    checkpointer = PostgresSaver(pool)
    store = PostgresStore(pool, index=_index(embed, dims))
    checkpointer.setup()
    store.setup()
    return MemoryBackend(checkpointer, store, pool.close)


def embedder(encoder: Any) -> Embed:
    """Adapts `EmbeddingModel` to the function the store expects."""
    return lambda texts: encoder.encode_similarity(list(texts)).tolist()
