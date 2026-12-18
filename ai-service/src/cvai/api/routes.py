"""HTTP surface for the orchestration layer."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, field_validator

from cvai.api.auth import require_service_token
from cvai.api.limits import require_ai_allowance
from cvai.capabilities import ALL_CAPABILITIES, REGISTRY, Requirement
from cvai.orchestrator.router import route
from cvai.provider.gemini import UsageLedger

router = APIRouter(prefix="/v1", tags=["cvai"])


class HealthResponse(BaseModel):
    status: str
    provider_configured: bool
    key_count: int
    available_keys: int
    model: str
    capability_count: int


@router.get("/health", response_model=HealthResponse)
def health(request: Request) -> HealthResponse:
    """Liveness plus a usable picture of provider state.

    Deliberately unauthenticated and deliberately free of secrets: it reports
    how many keys exist and how many are currently usable, never the keys. A
    platform health check cannot be expected to hold a token.
    """
    provider = getattr(request.app.state, "provider", None)
    settings = request.app.state.settings

    key_count = 0
    available = 0
    if provider is not None:
        stats = provider._pool.stats()  # noqa: SLF001 - health is the pool's reporting surface
        key_count = stats.total_keys
        available = stats.available_keys

    return HealthResponse(
        status="ok",
        provider_configured=provider is not None,
        key_count=key_count,
        available_keys=available,
        model=settings.cvai_model,
        capability_count=len(ALL_CAPABILITIES),
    )


class CapabilityItem(BaseModel):
    capability: str
    agent: str
    description: str
    requires: list[str]
    depends_on: list[str]


@router.get("/capabilities", response_model=list[CapabilityItem])
def list_capabilities(_: None = Depends(require_service_token)) -> list[CapabilityItem]:
    """The registry, as the service actually holds it.

    The product UI renders its architecture explanation from this rather than
    from a hard-coded list, so the page cannot describe a capability the
    service does not have.
    """
    return [
        CapabilityItem(
            capability=c.value,
            agent=REGISTRY[c].agent.value,
            description=REGISTRY[c].description,
            requires=sorted(r.value for r in REGISTRY[c].requires),
            depends_on=sorted(d.value for d in REGISTRY[c].depends_on),
        )
        for c in ALL_CAPABILITIES
    ]


class RouteRequest(BaseModel):
    question: str = Field(min_length=1, max_length=4000)
    #: What the caller actually has. Supplied by the Next.js server from
    #: verified session state -- never taken from the browser, or a visitor
    #: could claim an account they do not have.
    context: list[str] = Field(default_factory=list)

    @field_validator("question")
    @classmethod
    def _question_has_content(cls, value: str) -> str:
        """Reject a whitespace-only question before it reaches the model.

        `min_length` counts characters, so "   " passes it. Routing a blank
        request wastes a model call and produces a decision about nothing.
        """
        stripped = value.strip()
        if not stripped:
            raise ValueError("question must contain more than whitespace")
        return stripped


class RouteResponse(BaseModel):
    intent: str
    selected_capabilities: list[str]
    rejected_capabilities: list[str]
    reason: str
    execution_plan: list[list[str]]
    rejection_reasons: dict[str, str]
    used_fallback: bool
    usage: dict


@router.post("/route", response_model=RouteResponse)
async def route_request(
    payload: RouteRequest,
    request: Request,
    _: None = Depends(require_service_token),
    __: None = Depends(require_ai_allowance),
) -> RouteResponse:
    """Decide which capabilities a request needs, without executing them.

    Exposed on its own because the decision is worth seeing in isolation: the
    product shows it, and the evaluation suite asserts on it.
    """
    provider = getattr(request.app.state, "provider", None)
    if provider is None:
        raise HTTPException(
            status_code=503,
            detail={
                "code": "provider_unavailable",
                "message": "The AI service has no model provider configured.",
            },
        )

    context: set[Requirement] = set()
    for raw in payload.context:
        try:
            context.add(Requirement(raw.strip()))
        except ValueError:
            # Unknown context names are ignored rather than rejected: a newer
            # web build naming a requirement this service does not know should
            # degrade to fewer available capabilities, not to a 422.
            continue

    ledger = UsageLedger()

    # The provider call is synchronous and blocking; the same threadpool
    # pattern the cvai.knowledge endpoints already use keeps the event loop free.
    decision = await run_in_threadpool(
        route,
        payload.question,
        provider=provider,
        context=frozenset(context),
        ledger=ledger,
    )

    data = decision.as_dict()
    return RouteResponse(**data, usage=ledger.snapshot())  # type: ignore[arg-type]
