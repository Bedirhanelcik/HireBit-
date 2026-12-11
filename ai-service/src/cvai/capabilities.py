"""The capability registry.

The capabilities and the agents that own them. This module is the single source of
truth for what the orchestrator may choose from, what each one needs in order
to run, and which agent executes it.

Two properties matter and are enforced rather than hoped for:

  * **Preconditions.** A capability that needs a resume cannot be selected when
    the request carries no resume. Without this the router happily picks
    `skill_matching` for a signed-out visitor and the run fails halfway with
    nothing useful to show. Filtering first means the refusal is explicit and
    appears in `rejected_capabilities` with a reason.
  * **Dependencies.** `skill_matching` consumes the structured output of
    `resume_analysis` and `job_analysis`, so it must run in a later stage. The
    execution plan is validated against this graph, which is what stops the
    model from proposing an order that cannot execute.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum


class Capability(str, Enum):
    """Mirrors the `public.ai_capability` enum in the database exactly.

    `tests/test_capabilities.py` asserts that correspondence, so a value added
    here without a migration (or the reverse) fails the suite rather than
    failing an insert at runtime.
    """

    RESUME_ANALYSIS = "resume_analysis"
    JOB_ANALYSIS = "job_analysis"
    SKILL_MATCHING = "skill_matching"
    RAG_SEARCH = "rag_search"
    DOCUMENT_SEARCH = "document_search"
    JOB_SEARCH = "job_search"
    COMPANY_ANALYSIS = "company_analysis"
    CAREER_RECOMMENDATION = "career_recommendation"
    APPLICATION_ANALYSIS = "application_analysis"
    RESUME_OPTIMIZATION = "resume_optimization"
    COMPETENCY_INTERVIEW = "competency_interview"
    RESUME_CREATION = "resume_creation"


class Agent(str, Enum):
    ORCHESTRATOR = "orchestrator"
    RESUME = "resume"
    JOB = "job"
    MATCHING = "matching"
    CAREER = "career"
    KNOWLEDGE = "knowledge"
    INTERVIEW = "interview"
    WRITER = "writer"
    #: Reviews the Writer. Owns no capability, so it can never be routed to or
    #: routed around: it runs whenever the Writer does.
    CRITIC = "critic"
    #: Keeps long-term memory. Owns no capability either.
    MEMORY = "memory"


class Requirement(str, Enum):
    """A piece of context a capability cannot run without."""

    RESUME = "resume"
    JOB = "job"
    COMPANY = "company"
    APPLICATION = "application"
    #: Answers from the first-resume interview.
    INTERVIEW = "interview"
    #: A signed-in account. Guests reach most of the product, but anything
    #: reading saved jobs or application history needs a real user.
    ACCOUNT = "account"


@dataclass(frozen=True)
class CapabilitySpec:
    capability: Capability
    agent: Agent
    #: One line, written for the routing model. These descriptions are the
    #: entire basis on which it decides, so they are phrased as "choose this
    #: when..." rather than as implementation notes.
    description: str
    requires: frozenset[Requirement] = field(default_factory=frozenset)
    #: Capabilities whose output this one consumes.
    depends_on: frozenset[Capability] = field(default_factory=frozenset)
    #: Runs after these when they are selected, but does not need them. The
    #: executor adds a missing dependency; it never adds one of these.
    runs_after: frozenset[Capability] = field(default_factory=frozenset)


REGISTRY: dict[Capability, CapabilitySpec] = {
    Capability.RESUME_ANALYSIS: CapabilitySpec(
        capability=Capability.RESUME_ANALYSIS,
        agent=Agent.RESUME,
        description=(
            "Read the candidate's resume into structure: skills with the evidence behind them, "
            "experience, education, and an ATS-oriented quality assessment. Choose this whenever "
            "the answer depends on what the candidate has actually done."
        ),
        requires=frozenset({Requirement.RESUME}),
    ),
    Capability.JOB_ANALYSIS: CapabilitySpec(
        capability=Capability.JOB_ANALYSIS,
        agent=Agent.JOB,
        description=(
            "Read a specific job posting into structure: required and preferred skills, "
            "responsibilities, seniority and employment details. Choose this whenever the answer "
            "depends on what a particular role demands."
        ),
        requires=frozenset({Requirement.JOB}),
    ),
    Capability.SKILL_MATCHING: CapabilitySpec(
        capability=Capability.SKILL_MATCHING,
        agent=Agent.MATCHING,
        description=(
            "Compare a structured resume against a structured job and compute the match score "
            "from weighted factors, listing matched, partially matched and missing skills. "
            "Choose this for any question about fit, suitability, or a score."
        ),
        requires=frozenset({Requirement.RESUME, Requirement.JOB}),
        depends_on=frozenset({Capability.RESUME_ANALYSIS, Capability.JOB_ANALYSIS}),
    ),
    Capability.RAG_SEARCH: CapabilitySpec(
        capability=Capability.RAG_SEARCH,
        agent=Agent.KNOWLEDGE,
        description=(
            "Retrieve passages from the curated career knowledge base (resume writing, "
            "ATS behaviour, interviewing, job-search practice) and answer with citations. "
            "Choose this for general 'how do I...' or 'what is...' career questions."
        ),
    ),
    Capability.DOCUMENT_SEARCH: CapabilitySpec(
        capability=Capability.DOCUMENT_SEARCH,
        agent=Agent.KNOWLEDGE,
        description=(
            "Search documents this specific user uploaded, rather than the shared knowledge "
            "base. Choose this only when the question refers to the user's own files."
        ),
        requires=frozenset({Requirement.ACCOUNT}),
    ),
    Capability.JOB_SEARCH: CapabilitySpec(
        capability=Capability.JOB_SEARCH,
        agent=Agent.JOB,
        description=(
            "Find relevant open roles across the platform by keyword, skill, seniority or "
            "location. Choose this when the user wants roles discovered for them rather than "
            "an opinion about one role they already named."
        ),
        # With a resume at hand the roles are ranked by how well they fit it.
        depends_on=frozenset({Capability.RESUME_ANALYSIS}),
    ),
    Capability.COMPANY_ANALYSIS: CapabilitySpec(
        capability=Capability.COMPANY_ANALYSIS,
        agent=Agent.JOB,
        description=(
            "Summarise what is recorded about a company and its open roles. Choose this only "
            "when the user asks about the employer itself, not about a role's requirements."
        ),
        requires=frozenset({Requirement.COMPANY}),
    ),
    Capability.CAREER_RECOMMENDATION: CapabilitySpec(
        capability=Capability.CAREER_RECOMMENDATION,
        agent=Agent.CAREER,
        description=(
            "Turn the structured findings of other capabilities into advice: what to do next, "
            "what to learn, whether to apply. Choose this whenever the user wants a judgement "
            "or a recommendation rather than raw facts."
        ),
        # Advice on whether to apply is written from the match result, so it
        # must never share a stage with (or precede) the matching step.
        depends_on=frozenset({Capability.SKILL_MATCHING}),
    ),
    Capability.APPLICATION_ANALYSIS: CapabilitySpec(
        capability=Capability.APPLICATION_ANALYSIS,
        agent=Agent.CAREER,
        description=(
            "Review the user's application history and pipeline for patterns. Choose this when "
            "the question is about applications they have already sent."
        ),
        requires=frozenset({Requirement.ACCOUNT, Requirement.APPLICATION}),
    ),
    Capability.RESUME_OPTIMIZATION: CapabilitySpec(
        capability=Capability.RESUME_OPTIMIZATION,
        agent=Agent.WRITER,
        description=(
            "Rewrite or restructure the resume to be stronger, optionally targeted at one job. "
            "Choose this only when the user asks for the document to be changed -- not when "
            "they merely ask how good it is."
        ),
        requires=frozenset({Requirement.RESUME}),
        # The job and the match sharpen the rewrite when a job is attached.
        # Without one, the resume alone is enough.
        depends_on=frozenset(
            {Capability.RESUME_ANALYSIS, Capability.JOB_ANALYSIS, Capability.SKILL_MATCHING}
        ),
    ),
    Capability.COMPETENCY_INTERVIEW: CapabilitySpec(
        capability=Capability.COMPETENCY_INTERVIEW,
        agent=Agent.INTERVIEW,
        description=(
            "Continue the interview with someone who has no resume yet: propose competencies "
            "from their answers and ask the next questions. Choose this when the user is "
            "answering interview questions or wants help discovering what to put in a resume."
        ),
        requires=frozenset({Requirement.INTERVIEW}),
    ),
    Capability.RESUME_CREATION: CapabilitySpec(
        capability=Capability.RESUME_CREATION,
        agent=Agent.WRITER,
        description=(
            "Write a first resume from what the user told the interview. Choose this only when "
            "the user asks for the resume to be produced and has no existing one to improve."
        ),
        requires=frozenset({Requirement.INTERVIEW}),
        runs_after=frozenset({Capability.COMPETENCY_INTERVIEW}),
    ),
}

ALL_CAPABILITIES: tuple[Capability, ...] = tuple(Capability)


def spec(capability: Capability) -> CapabilitySpec:
    return REGISTRY[capability]


def available_capabilities(context: frozenset[Requirement]) -> list[Capability]:
    """Capabilities whose preconditions the current request satisfies."""
    return [c for c in ALL_CAPABILITIES if REGISTRY[c].requires <= context]


def unavailable_capabilities(context: frozenset[Requirement]) -> dict[Capability, list[Requirement]]:
    """Capabilities that cannot run, with what each one is missing.

    Used to populate `rejected_capabilities` with a truthful reason instead of
    silently dropping them.
    """
    result: dict[Capability, list[Requirement]] = {}
    for capability in ALL_CAPABILITIES:
        missing = sorted(REGISTRY[capability].requires - context, key=lambda r: r.value)
        if missing:
            result[capability] = missing
    return result


def upstream_of(capability: Capability) -> frozenset[Capability]:
    """Every capability that must finish before this one, directly or not."""
    found: set[Capability] = set()
    pending = list(REGISTRY[capability].depends_on | REGISTRY[capability].runs_after)
    while pending:
        current = pending.pop()
        if current not in found:
            found.add(current)
            pending.extend(REGISTRY[current].depends_on | REGISTRY[current].runs_after)
    return frozenset(found)


def with_dependencies(
    selected: set[Capability], context: frozenset[Requirement]
) -> set[Capability]:
    """The selection plus every dependency this request can actually run.

    The router reports what it chose; this is what executing that choice takes.
    Keeping the two apart means the trace can show both without pretending the
    model asked for a step it did not.
    """
    result = set(selected)
    pending = list(selected)
    while pending:
        for dependency in REGISTRY[pending.pop()].depends_on - result:
            if REGISTRY[dependency].requires <= context:
                result.add(dependency)
                pending.append(dependency)
    return result


def topological_stages(selected: set[Capability]) -> list[list[Capability]]:
    """Group the selected capabilities into dependency-respecting stages.

    Everything in one stage is independent of everything else in it, so a stage
    can execute concurrently. This is the plan the orchestrator would build on
    its own; the model's proposal is checked against it rather than trusted.

    Raises ValueError on a cycle. The registry has none, and a test asserts it,
    but a future edit could introduce one and silence is the wrong response.
    """
    remaining = set(selected)
    stages: list[list[Capability]] = []

    while remaining:
        # A capability is ready when none of its dependencies are still
        # waiting. Dependencies outside `selected` are treated as satisfied:
        # the router may legitimately pick skill_matching when a cached resume
        # analysis already exists and resume_analysis need not re-run. Indirect
        # dependencies count too, so skipping a middle step keeps the order.
        ready = sorted(
            (c for c in remaining if not (upstream_of(c) & remaining)),
            key=lambda c: c.value,
        )
        if not ready:
            raise ValueError(f"Cyclic capability dependencies among: {sorted(c.value for c in remaining)}")
        stages.append(ready)
        remaining -= set(ready)

    return stages
