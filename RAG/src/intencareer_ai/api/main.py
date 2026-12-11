"""The IntenCareer AI service application.

One deployable, two routers: the career-platform orchestration under `/v1`,
and the existing `rag_tr` endpoints mounted unchanged so the retrieval service
keeps working exactly as it did.
"""

from __future__ import annotations

import logging
from typing import Any

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.requests import Request

from intencareer_ai.config import IntenCareerSettings, get_settings
from intencareer_ai.provider.errors import AIError
from intencareer_ai.provider.gemini import AIProvider
from intencareer_ai.provider.keypool import KeyPool

logger = logging.getLogger(__name__)


def build_provider(settings: IntenCareerSettings) -> AIProvider | None:
    """Construct the provider, or None when no key is configured.

    Returning None rather than raising keeps the service startable without a
    key: `/health` answers, and only the endpoints that actually need a model
    report that they are unavailable. A health check that requires a secret is
    a health check that cannot tell you the process is alive.
    """
    keys = settings.key_list
    if not keys:
        logger.warning("No Gemini API key configured; AI endpoints will report unavailable.")
        return None

    import time

    from google import genai

    pool = KeyPool(
        keys,
        clock=time.monotonic,
        rate_limit_cooldown=settings.intencareer_rate_limit_cooldown_seconds,
        auth_failure_cooldown=settings.intencareer_auth_failure_cooldown_seconds,
    )

    return AIProvider(
        pool,
        # Clients are built lazily, per key, on first use -- so importing this
        # module costs no network and no credential check.
        client_factory=lambda key: genai.Client(api_key=key),
        default_model=settings.intencareer_model,
        fast_model=settings.intencareer_fast_model,
        temperature=settings.intencareer_temperature,
        max_output_tokens=settings.intencareer_max_output_tokens,
        max_attempts=settings.intencareer_max_attempts,
    )


def register_error_handlers(app: FastAPI) -> None:
    """One error shape for the whole service: {"detail": {"code", "message"}}.

    The provider's own text is logged and never returned. A Gemini 429 body is
    ~1200 characters of quota metrics, project numbers and doc links: useless
    to a user and an unnecessary disclosure of infrastructure detail.
    """

    @app.exception_handler(AIError)
    async def _ai_error(request: Request, exc: AIError) -> JSONResponse:
        status = {
            "quota_exhausted": 429,
            "provider_unavailable": 502,
            "invalid_model_output": 502,
            "provider_misconfigured": 503,
        }.get(exc.code, 500)

        logger.warning("AI error (%s): %s", exc.code, exc.detail or exc.message)

        headers: dict[str, str] = {}
        retry_after = getattr(exc, "retry_after_seconds", None)
        if retry_after:
            # Lets the caller wait the right amount instead of guessing.
            headers["Retry-After"] = str(int(max(1, retry_after)))

        return JSONResponse(
            status_code=status,
            content={"detail": {"code": exc.code, "message": exc.message}},
            headers=headers,
        )


def create_app(
    *,
    settings: IntenCareerSettings | None = None,
    provider: Any | None = None,
    include_rag: bool = True,
) -> FastAPI:
    """`provider` is injectable so tests run with a fake and make no API calls."""
    settings = settings or get_settings()

    app = FastAPI(
        title="IntenCareer AI service",
        description="Capability routing, specialised agents and retrieval for the IntenCareer platform.",
        version="0.1.0",
    )

    app.state.settings = settings
    app.state.service_token = settings.intencareer_service_token
    app.state.provider = provider if provider is not None else build_provider(settings)

    register_error_handlers(app)

    from intencareer_ai.api.resume_routes import router as resume_router
    from intencareer_ai.api.routes import router as intencareer_router

    app.include_router(intencareer_router)
    app.include_router(resume_router)

    if include_rag:
        # The existing retrieval service, mounted unchanged. Its own routes and
        # its INGEST_API_TOKEN rule are untouched by anything in intencareer_ai.
        from rag_tr.api.main import create_app as create_rag_app

        app.mount("/rag", create_rag_app())

    return app


def __getattr__(name: str) -> Any:
    """Keeps `uvicorn intencareer_ai.api.main:app` working while letting the module be
    imported (by tests, by tooling) without building the whole application."""
    if name == "app":
        application = create_app()
        globals()["app"] = application
        return application
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
