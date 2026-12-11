"""The CV.AI AI service application.

One deployable, two routers: the career-platform orchestration under `/v1`,
and the existing `cvai.knowledge` endpoints mounted unchanged so the retrieval service
keeps working exactly as it did.
"""

from __future__ import annotations

import logging
from typing import Any

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from fastapi.requests import Request

from cvai.agents.knowledge import KnowledgeAgent, McpSearch
from cvai.config import CvaiSettings, get_settings
from cvai.mcp_client import McpTools, Tools
from cvai.memory.backend import MemoryBackend, embedder, postgres
from cvai.orchestrator.graph import build_graph
from cvai.orchestrator.run_store import NullRunStore, PostgresRunStore, RunStore
from cvai.orchestrator.state import AgentTeam
from cvai.provider.errors import AIError
from cvai.provider.gemini import AIProvider
from cvai.provider.keypool import KeyPool

logger = logging.getLogger(__name__)


def build_provider(settings: CvaiSettings) -> AIProvider | None:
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
        rate_limit_cooldown=settings.cvai_rate_limit_cooldown_seconds,
        auth_failure_cooldown=settings.cvai_auth_failure_cooldown_seconds,
    )

    return AIProvider(
        pool,
        # Clients are built lazily, per key, on first use -- so importing this
        # module costs no network and no credential check.
        client_factory=lambda key: genai.Client(api_key=key),
        default_model=settings.cvai_model,
        fast_model=settings.cvai_fast_model,
        temperature=settings.cvai_temperature,
        max_output_tokens=settings.cvai_max_output_tokens,
        max_attempts=settings.cvai_max_attempts,
    )


def build_knowledge(tools: Tools) -> KnowledgeAgent | None:
    """The research loop, searching through the `rag_search` tool."""
    from cvai.knowledge.agent import ResearchAgent
    from cvai.knowledge.agent.config import AgentSettings
    from cvai.knowledge.agent.gemini import GeminiAgentLLM

    settings = AgentSettings()
    if not settings.gemini_api_key:
        return None
    llm = GeminiAgentLLM.from_env(settings)
    search = McpSearch(tools)
    return KnowledgeAgent(
        lambda language: ResearchAgent(
            llm=llm.for_language(language), search_tool=search, language=language
        )
    )


def build_memory(settings: CvaiSettings) -> MemoryBackend | None:
    """Conversations and memories in Postgres, when there is a database.

    A database that cannot be reached leaves the service working without
    memory rather than not starting.
    """
    if not settings.database_url:
        return None
    from cvai.knowledge.retrieval.embeddings import EmbeddingModel

    keys = settings.key_list
    embed = (
        embedder(
            EmbeddingModel(
                settings.embedding_model_name,
                api_key=keys[0],
                dimensions=settings.embedding_dimensions,
            )
        )
        if keys
        else None
    )
    try:
        return postgres(settings.database_url, embed, settings.embedding_dimensions)
    except Exception as exc:  # noqa: BLE001 - see the docstring
        logger.warning("Memory is off; the database was not reachable: %s", type(exc).__name__)
        return None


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
    settings: CvaiSettings | None = None,
    provider: Any | None = None,
    include_rag: bool = True,
    run_store: RunStore | None = None,
    tools: Tools | None = None,
    memory: MemoryBackend | None = None,
) -> FastAPI:
    """`provider`, `run_store`, `tools` and `memory` are injectable so tests make no API calls and
    need no database."""
    settings = settings or get_settings()

    app = FastAPI(
        title="CV.AI AI service",
        description="Capability routing, specialised agents and retrieval for the CV.AI platform.",
        version="0.1.0",
    )

    app.state.settings = settings
    app.state.service_token = settings.cvai_service_token
    app.state.provider = provider if provider is not None else build_provider(settings)

    register_error_handlers(app)

    from cvai.api.resume_routes import router as resume_router
    from cvai.api.routes import router as cvai_router
    from cvai.api.memory_routes import router as memory_router
    from cvai.api.run_routes import router as run_router

    app.include_router(cvai_router)
    app.include_router(resume_router)
    app.include_router(run_router)
    app.include_router(memory_router)

    if include_rag:
        # The existing retrieval service, mounted unchanged. Its own routes and
        # its INGEST_API_TOKEN rule are untouched by anything in cvai.
        from cvai.knowledge.api.main import create_app as create_rag_app

        app.mount("/rag", create_rag_app())

    # Starts no process yet; the first tool call does.
    tools = tools or McpTools()
    app.state.team = (
        AgentTeam.build(
            app.state.provider, tools, knowledge=build_knowledge(tools) if include_rag else None
        )
        if app.state.provider is not None
        else None
    )
    from cvai.learning.versions import load_active

    app.state.prompt_versions = load_active(settings.database_url)
    app.state.memory = memory if memory is not None else build_memory(settings)
    app.state.graph = (
        build_graph(app.state.memory.checkpointer, app.state.memory.store)
        if app.state.memory
        else build_graph()
    )
    if run_store is not None:
        app.state.run_store = run_store
    else:
        app.state.run_store = (
            PostgresRunStore(settings.database_url) if settings.database_url else NullRunStore()
        )

    return app


def __getattr__(name: str) -> Any:
    """Keeps `uvicorn cvai.api.main:app` working while letting the module be
    imported (by tests, by tooling) without building the whole application."""
    if name == "app":
        application = create_app()
        globals()["app"] = application
        return application
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
