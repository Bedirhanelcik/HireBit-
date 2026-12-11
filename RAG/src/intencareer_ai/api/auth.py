"""Service-to-service authentication.

Exactly one rule: every endpoint except `/health` requires
`Authorization: Bearer <INTENCAREER_SERVICE_TOKEN>`.

This service holds the Gemini keys and can reach the database. Only the Next.js
server may call it; a browser must never be able to, which is why the token is
server-side on both ends and the service URL is not a `NEXT_PUBLIC_` variable.

An unset token means the service refuses everything (503), not that it runs
open. An unconfigured deployment that answered requests would be a public,
unmetered Gemini proxy — the single worst default available here.
"""

from __future__ import annotations

import secrets

from fastapi import HTTPException, Request


def _error(code: str, message: str) -> dict[str, str]:
    return {"code": code, "message": message}


def require_service_token(request: Request) -> None:
    expected = getattr(request.app.state, "service_token", None)

    if not expected:
        raise HTTPException(
            status_code=503,
            detail=_error(
                "service_unconfigured",
                "The AI service has no INTENCAREER_SERVICE_TOKEN configured and is refusing requests.",
            ),
        )

    header = request.headers.get("authorization", "")
    scheme, _, supplied = header.partition(" ")

    # compare_digest on both the scheme check and the value keeps the failure
    # path constant-time with respect to the secret.
    if scheme.lower() != "bearer" or not secrets.compare_digest(supplied.strip(), expected):
        raise HTTPException(
            status_code=401,
            detail=_error("unauthorized", "Missing or invalid service token."),
        )
