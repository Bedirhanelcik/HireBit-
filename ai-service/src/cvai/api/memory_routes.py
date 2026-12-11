"""What the service remembers about a user, and the user's say over it.

GET and DELETE serve the "Hakkımda hatırlananlar" list. `user_id` is taken by
the web server from its verified session, as in /v1/run.
"""

from __future__ import annotations

import logging
import uuid
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from cvai.api.auth import require_service_token
from cvai.capabilities import Agent
from cvai.memory import episodes, semantic

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/v1", tags=["memory"])

UserId = Query(min_length=1, max_length=64)


def _memory(request: Request):
    backend = request.app.state.memory
    if backend is None:
        raise HTTPException(
            status_code=503,
            detail={"code": "memory_unavailable", "message": "Memory needs the database."},
        )
    return backend


def _profile(dsn: str | None, user_id: str) -> dict[str, Any] | None:
    try:
        uuid.UUID(user_id)
    except ValueError:
        return None
    if not dsn:
        return None
    import psycopg
    from psycopg.rows import dict_row

    try:
        with psycopg.connect(dsn, connect_timeout=5, prepare_threshold=None, row_factory=dict_row) as c:
            return c.execute(
                """select first_name, last_name, email, phone, city, consent_at, created_at
                   from public.profiles where id = %s and consent_at is not null""",
                (user_id,),
            ).fetchone()
    except Exception as exc:  # noqa: BLE001 - the memories are still worth showing
        logger.warning("Profile was not read: %s", type(exc).__name__)
        return None


class MemoryList(BaseModel):
    profile: dict[str, Any] | None
    memories: list[semantic.Memory]


@router.get("/memories", response_model=MemoryList)
async def list_memories(
    request: Request, user_id: str = UserId, _: None = Depends(require_service_token)
) -> MemoryList:
    backend = _memory(request)
    memories = await run_in_threadpool(semantic.load, backend.store, user_id)
    dsn = request.app.state.settings.database_url
    profile = await run_in_threadpool(_profile, dsn, user_id)
    return MemoryList(profile=profile, memories=sorted(memories, key=lambda m: m.updated_at, reverse=True))


@router.delete("/memories/{memory_id}", status_code=204)
async def delete_memory(
    memory_id: str, request: Request, user_id: str = UserId, _: None = Depends(require_service_token)
) -> None:
    if not await run_in_threadpool(semantic.delete, _memory(request).store, user_id, memory_id):
        raise HTTPException(status_code=404, detail={"code": "not_found", "message": "No such memory."})


@router.delete("/memories", status_code=204)
async def forget_everything(
    request: Request, user_id: str = UserId, _: None = Depends(require_service_token)
) -> None:
    await run_in_threadpool(semantic.forget_all, _memory(request).store, user_id)


@router.delete("/threads/{thread_id}", status_code=204)
async def delete_thread(
    thread_id: str, request: Request, _: None = Depends(require_service_token)
) -> None:
    """Forget a conversation, with any resume it carried."""
    await run_in_threadpool(_memory(request).checkpointer.delete_thread, thread_id)


class Feedback(BaseModel):
    user_id: str = Field(min_length=1, max_length=64)
    run_id: str = Field(min_length=1, max_length=64)
    target: Literal["resume", "advice", "answer"]
    rating: Literal[-1, 1]
    comment: str | None = Field(default=None, max_length=1000)


def _save_feedback(dsn: str | None, item: Feedback) -> None:
    try:
        user, run = uuid.UUID(item.user_id), uuid.UUID(item.run_id)
    except ValueError:
        return
    if not dsn:
        return
    import psycopg

    try:
        with psycopg.connect(dsn, connect_timeout=5, prepare_threshold=None) as c:
            c.execute(
                """insert into public.feedback (user_id, target_type, target_id, rating, comment)
                   values (%s, %s, %s, %s, %s)
                   on conflict (user_id, target_type, target_id)
                   do update set rating = excluded.rating, comment = excluded.comment""",
                (user, item.target, run, item.rating, item.comment),
            )
    except Exception as exc:  # noqa: BLE001 - the episode is still rated
        logger.warning("Feedback was not stored: %s", type(exc).__name__)


@router.post("/feedback", status_code=204)
async def feedback(item: Feedback, request: Request, _: None = Depends(require_service_token)) -> None:
    """A thumbs up or down. On a resume it also rates the Writer's episode,
    which changes how much that episode counts when similar work comes up."""
    if item.target == "resume" and request.app.state.memory is not None:
        store = request.app.state.memory.store
        await run_in_threadpool(episodes.rate, store, Agent.WRITER.value, item.run_id, item.rating)
    await run_in_threadpool(_save_feedback, request.app.state.settings.database_url, item)
