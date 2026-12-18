"""HTTP surface for operations: the log analyser's report, recent log events,
live checks, and closing an improvement item."""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.concurrency import run_in_threadpool

from cvai.api.auth import require_service_token

router = APIRouter(prefix="/v1/ops", tags=["operations"], dependencies=[Depends(require_service_token)])


def _monitor(request: Request):
    return request.app.state.ops


@router.get("/report")
async def report(
    request: Request,
    hours: float = Query(24, gt=0, le=24 * 30),
    explain: bool = Query(False, description="Ask the model for a root-cause summary of the findings."),
) -> dict[str, Any]:
    """Run the log analyser once and return its report."""
    return await run_in_threadpool(_monitor(request).report, hours=hours, explain=explain)


@router.get("/events")
def events(
    request: Request,
    limit: int = Query(50, ge=1, le=500),
    level: str | None = Query(None, pattern="^(warning|error|critical)$"),
) -> list[dict[str, Any]]:
    """Recent warnings and errors, newest last. Personal data is masked."""
    return _monitor(request).events.list(limit=limit, level=level)


@router.get("/checks")
async def checks(request: Request) -> list[dict[str, Any]]:
    """Internet, Gemini keys, database: is each one reachable right now?"""
    found = await run_in_threadpool(_monitor(request).checks)
    return [c.as_dict() for c in found]


@router.post("/actions/{action_id}/resolve")
def resolve(action_id: str, request: Request) -> dict[str, str]:
    """Close an improvement item once its fix has passed the prompt gate."""
    if not _monitor(request).remediator.resolve(action_id):
        raise HTTPException(404, detail={"code": "not_found", "message": "No open action with that id."})
    return {"status": "resolved"}
