"""Capability routing — the Main Agent's first and most consequential decision.

The model is asked which capabilities a request needs. Its answer is then
**validated and repaired** against the registry rather than executed on trust.
That distinction is the whole design:

  * a capability whose preconditions are unmet is removed, with a stated reason
    (a request with no resume cannot run `skill_matching`, whatever the model
    says);
  * a hallucinated capability name is dropped;
  * the execution plan is rebuilt from the dependency graph, so a plan that
    ran `skill_matching` before `job_analysis` cannot reach the executor;
  * `selected` and `rejected` together always cover all ten capabilities, so a
    rejection is a recorded decision rather than an absence.

The result is observable (it is written to `ai_runs`), testable (it is a pure
function of the model's reply plus the context), and evaluatable (the eval
suite asserts on `expect_selected` / `expect_not_selected`).
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field

from pydantic import BaseModel, Field

from intencareer_ai.capabilities import (
    ALL_CAPABILITIES,
    Capability,
    Requirement,
    available_capabilities,
    spec,
    topological_stages,
    unavailable_capabilities,
)
from intencareer_ai.provider.errors import InvalidModelOutput
from intencareer_ai.provider.gemini import AIProvider, UsageLedger

logger = logging.getLogger(__name__)


class RoutingDecisionOut(BaseModel):
    """What the model is asked to produce. Constrained by `response_schema`."""

    intent: str = Field(
        default="",
        max_length=60,
        description="A short snake_case label for what the user wants, e.g. should_i_apply.",
    )
    selected_capabilities: list[str] = Field(default_factory=list)
    reason: str = Field(default="", max_length=400)


@dataclass(frozen=True)
class RoutingDecision:
    """The validated, executable decision."""

    intent: str
    selected: list[Capability]
    rejected: list[Capability]
    reason: str
    execution_plan: list[list[Capability]]
    #: Why each rejected capability was refused. Separating "the model did not
    #: pick it" from "it could not run here" is what makes the trace honest.
    rejection_reasons: dict[Capability, str] = field(default_factory=dict)
    #: True when the model's reply was unusable and the fallback below applied.
    used_fallback: bool = False

    def as_dict(self) -> dict[str, object]:
        """Serialisable form, matching the shape the product API returns."""
        return {
            "intent": self.intent,
            "selected_capabilities": [c.value for c in self.selected],
            "rejected_capabilities": [c.value for c in self.rejected],
            "reason": self.reason,
            "execution_plan": [[c.value for c in stage] for stage in self.execution_plan],
            "rejection_reasons": {c.value: why for c, why in self.rejection_reasons.items()},
            "used_fallback": self.used_fallback,
        }


_SYSTEM = """\
You are the routing unit of a career-intelligence system. Given a user request \
and the capabilities currently available, decide which capabilities are needed \
to answer it well.

Select the smallest set that genuinely answers the request. Do not select a \
capability because it might be interesting, because it would make the system \
look thorough, or because it is usually useful. Every selected capability costs \
a model call and the user waits for it.

Rules:
- Select a capability only when its output changes the answer.
- Asking how good a resume is needs analysis, not optimisation. Asking to \
improve or rewrite it needs optimisation.
- A question about one named role needs job analysis; a request to find roles \
needs job search. These are rarely both correct.
- Recommendation capabilities turn other findings into advice; select one only \
when the user wants a judgement.
- Greetings, thanks, and questions about the product itself need no \
capabilities at all. Returning an empty list is a correct answer.

Give the intent as a short snake_case label and the reason in one sentence."""


def build_prompt(question: str, offered: list[Capability], context: frozenset[Requirement]) -> str:
    lines = ["Available capabilities:"]
    for capability in offered:
        lines.append(f"- {capability.value}: {spec(capability).description}")

    lines.append("")
    lines.append("Context available for this request:")
    if context:
        for requirement in sorted(context, key=lambda r: r.value):
            lines.append(f"- {requirement.value}")
    else:
        lines.append("- (none: no resume, job or account attached)")

    lines.append("")
    lines.append(f"User request: {question}")
    return "\n".join(lines)


def route(
    question: str,
    *,
    provider: AIProvider,
    context: frozenset[Requirement] = frozenset(),
    ledger: UsageLedger | None = None,
) -> RoutingDecision:
    """Decide which capabilities this request needs."""
    offered = available_capabilities(context)
    blocked = unavailable_capabilities(context)

    try:
        raw = provider.structured(
            system=_SYSTEM,
            prompt=build_prompt(question, offered, context),
            schema=RoutingDecisionOut,
            ledger=ledger,
            # Routing is a short classification; the fast model is the right
            # tool and keeps the user's first wait short.
            model=provider.fast_model,
            max_output_tokens=512,
        )
    except InvalidModelOutput as exc:
        logger.warning("Routing output could not be parsed: %s", exc.detail)
        return _fallback(question, context, blocked)

    return validate(
        intent=raw.intent,
        proposed=raw.selected_capabilities,
        reason=raw.reason,
        context=context,
    )


def validate(
    *,
    intent: str,
    proposed: list[str],
    reason: str,
    context: frozenset[Requirement],
) -> RoutingDecision:
    """Turn a proposed capability list into an executable decision.

    Pure: no model, no I/O. Every rule the router enforces is tested here
    directly, which is why the LLM call and the validation are separate.
    """
    blocked = unavailable_capabilities(context)
    rejection_reasons: dict[Capability, str] = {}

    selected: list[Capability] = []
    seen: set[Capability] = set()

    for name in proposed:
        try:
            capability = Capability(name.strip())
        except ValueError:
            # A name outside the registry. Dropped silently rather than
            # raising: a single hallucinated entry should not fail a request
            # whose other selections are fine.
            logger.info("Routing proposed an unknown capability: %r", name)
            continue

        if capability in seen:
            continue

        missing = blocked.get(capability)
        if missing:
            rejection_reasons[capability] = (
                "Not available for this request: missing "
                + ", ".join(r.value for r in missing)
            )
            continue

        seen.add(capability)
        selected.append(capability)

    # Dependencies the model omitted are NOT auto-added. If it picked
    # skill_matching without resume_analysis, that may be correct -- a stored
    # analysis can satisfy the input. The executor resolves a dependency from
    # cache or runs it; inventing selections here would misreport the decision.

    rejected: list[Capability] = []
    for capability in ALL_CAPABILITIES:
        if capability in seen:
            continue
        rejected.append(capability)
        rejection_reasons.setdefault(capability, "Not needed for this request")

    plan = topological_stages(set(selected))

    return RoutingDecision(
        intent=(intent or "").strip()[:60] or "unspecified",
        selected=selected,
        rejected=rejected,
        reason=(reason or "").strip()[:400],
        execution_plan=plan,
        rejection_reasons=rejection_reasons,
    )


def _fallback(
    question: str,
    context: frozenset[Requirement],
    blocked: dict[Capability, list[Requirement]],
) -> RoutingDecision:
    """Used when the routing model's reply cannot be parsed.

    Chooses knowledge retrieval and nothing else. The reasoning: answering from
    retrieved, cited sources is the safest thing to do when the system does not
    know what was asked -- it cannot fabricate a score, and a wrong-but-cited
    passage is visibly wrong. Guessing a richer plan would mean running
    expensive agents on a request nobody understood.
    """
    decision = validate(
        intent="unclassified",
        proposed=[Capability.RAG_SEARCH.value],
        reason="Routing could not be parsed; answering from cited sources only.",
        context=context,
    )
    return RoutingDecision(
        intent=decision.intent,
        selected=decision.selected,
        rejected=decision.rejected,
        reason=decision.reason,
        execution_plan=decision.execution_plan,
        rejection_reasons=decision.rejection_reasons,
        used_fallback=True,
    )
