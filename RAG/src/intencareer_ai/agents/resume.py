"""The Resume Agent.

Owns `resume_analysis` and `resume_optimization`. Its responsibility is
EXTRACTION and EXPLANATION, never measurement:

    classify   -> is this a resume at all?
    parse      -> prose into StructuredResume
    score      -> deterministic, from the structure (scoring/ats.py)
    explain    -> narrative grounded IN the computed factors

The ordering is the point. The model is shown the factors it must account for
and asked to explain them; it is never asked for a score. So the number on
screen is reproducible from the stored breakdown, and the prose beside it
cannot contradict the number because it was written from it.
"""

from __future__ import annotations

import logging

from pydantic import BaseModel, Field

from intencareer_ai.capabilities import Agent, Capability
from intencareer_ai.observability import RunRecorder
from intencareer_ai.provider.errors import InvalidModelOutput
from intencareer_ai.provider.gemini import AIProvider, UsageLedger
from intencareer_ai.resume.contracts import DocumentClassification, StructuredResume
from intencareer_ai.scoring.ats import AtsScore, score_resume

logger = logging.getLogger(__name__)

#: Resumes are short; this bounds what a pathological upload can cost. Taken
#: generously -- a dense two-page CV is well under 20k characters.
MAX_INPUT_CHARS = 60_000


class ResumeNarrative(BaseModel):
    """The explanation layer. Produced AFTER scoring, from the factors."""

    strengths: list[str] = Field(default_factory=list, max_length=6)
    weaknesses: list[str] = Field(default_factory=list, max_length=6)
    recommendations: list[str] = Field(default_factory=list, max_length=6)
    missing_keywords: list[str] = Field(default_factory=list, max_length=12)


_CLASSIFY_SYSTEM = """\
Decide whether the document is a professional resume or CV.

A resume does NOT need every possible section. Treat it as a resume when it \
describes ONE person's career: a name, some way to contact them, and at least \
one of work experience, education, projects or skills. Missing sections make a \
WEAK resume, not a non-resume -- do not reject on those grounds.

Return is_resume=false only when the document is plainly something else: \
lecture notes, an exam paper, homework, a book chapter, a research paper, an \
article, a presentation, meeting notes, a contract, an invoice, or unstructured \
text with no career content.

When rejecting, say what the document appears to be in one short sentence."""

_PARSE_SYSTEM = """\
Extract the resume into the given structure. You are transcribing, not judging.

Rules:
- Copy facts as the document states them. Do not infer, improve or invent.
- Leave a field null when the document does not state it. A null is correct and \
useful; a plausible guess is neither.
- Keep dates as written ("2021 - Present", "Mar 2019"). Do not normalise them.
- Put each achievement line under the role it belongs to, as its own bullet.
- For every skill, set `evidence` to the phrase in the document that shows it. \
If a skill is only named in a list with nothing supporting it, leave evidence \
null -- that distinction is measured later, so do not paper over it.
- Put terms you could not confidently place into unresolved_terms rather than \
dropping them."""

_NARRATIVE_SYSTEM = """\
You are explaining an already-computed resume assessment to its author.

You are given the resume's structure and the SCORED FACTORS, each with the \
measurement behind it. Write the explanation FROM those factors.

Rules:
- Never state or imply a different score, and never dispute a factor. The \
numbers are computed, not negotiable.
- Ground every weakness in a factor that actually scored low. If a factor \
scored well, it is not a weakness.
- Recommendations must be concrete and specific to this document: name the \
section or the line to change, not general resume advice.
- missing_keywords: skills or terms a reader would expect for this candidate's \
apparent direction and which are genuinely absent. Leave it empty rather than \
padding it.
- Be direct and brief. One sentence per item."""


def _format_factors(score: AtsScore) -> str:
    lines = [f"Overall score: {score.score}/100 (version {score.scoring_version})", "", "Factors:"]
    for factor in score.factors:
        lines.append(
            f"- {factor.label} [{factor.key}]: scored {factor.raw_score:.2f} of 1.00, "
            f"weight {factor.weight:.2f}, contributing {factor.weighted_points:.1f} points. "
            f"{factor.detail}"
        )
    return "\n".join(lines)


def _summarise_structure(resume: StructuredResume) -> str:
    """A compact view of the structure, for the narrative prompt.

    Deliberately not the raw resume text: the narrative step reasons about the
    measured shape of the document, and re-sending the whole document invites
    the model to form its own opinion of quality instead of explaining ours.
    """
    parts = [
        f"Name present: {bool(resume.contact.full_name)}",
        f"Contact method present: {bool(resume.contact.email or resume.contact.phone)}",
        f"Summary present: {bool(resume.summary)}",
        f"Roles: {len(resume.experience)}",
        f"Education entries: {len(resume.education)}",
        f"Projects: {len(resume.projects)}",
        f"Certifications: {len(resume.certifications)}",
        f"Skills listed: {', '.join(s.name for s in resume.skills[:30]) or '(none)'}",
    ]
    if resume.experience:
        parts.append("")
        parts.append("Roles and their achievement lines:")
        for entry in resume.experience[:6]:
            header = " / ".join(filter(None, [entry.title, entry.company, entry.start_date]))
            parts.append(f"- {header or 'untitled role'}")
            for bullet in entry.bullets[:6]:
                parts.append(f"    * {bullet}")
    if resume.unresolved_terms:
        parts.append("")
        parts.append(f"Unplaced terms: {', '.join(resume.unresolved_terms[:20])}")
    return "\n".join(parts)


class ResumeAgent:
    def __init__(self, provider: AIProvider) -> None:
        self._provider = provider

    def classify(
        self,
        text: str,
        *,
        ledger: UsageLedger | None = None,
        recorder: RunRecorder | None = None,
    ) -> DocumentClassification:
        """Is this a resume? Checked before anything else is spent on it.

        Without this step the system confidently scores lecture notes and hands
        back advice about a career history that is not in the document.
        """
        snippet = text[:MAX_INPUT_CHARS]
        step = (
            recorder.timed(agent=Agent.RESUME, action="classify_document", capability=Capability.RESUME_ANALYSIS)
            if recorder
            else _NullStep()
        )
        with step as tracked:
            result = self._provider.structured(
                system=_CLASSIFY_SYSTEM,
                prompt=f"Document:\n{snippet}",
                schema=DocumentClassification,
                ledger=ledger,
                model=self._provider.fast_model,
                max_output_tokens=256,
            )
            tracked.detail = (
                "Recognised as a resume."
                if result.is_resume
                else f"Not a resume: {result.detected_kind or 'unrecognised'}."
            )
        return result

    def parse(
        self,
        text: str,
        *,
        ledger: UsageLedger | None = None,
        recorder: RunRecorder | None = None,
    ) -> StructuredResume:
        snippet = text[:MAX_INPUT_CHARS]
        step = (
            recorder.timed(agent=Agent.RESUME, action="parse_resume", capability=Capability.RESUME_ANALYSIS)
            if recorder
            else _NullStep()
        )
        with step as tracked:
            result = self._provider.structured(
                system=_PARSE_SYSTEM,
                prompt=f"Resume:\n{snippet}",
                schema=StructuredResume,
                ledger=ledger,
                max_output_tokens=4096,
            )
            tracked.detail = (
                f"Extracted {len(result.experience)} role(s), "
                f"{len(result.skills)} skill(s), {len(result.education)} education entry(ies)."
            )
        return result

    def explain(
        self,
        resume: StructuredResume,
        score: AtsScore,
        *,
        ledger: UsageLedger | None = None,
        recorder: RunRecorder | None = None,
    ) -> ResumeNarrative:
        """Turn the computed factors into prose.

        A parse failure here is NOT fatal: the score and its factors already
        stand on their own, so an empty narrative degrades the page rather than
        losing the analysis. Returning a fabricated narrative would be worse
        than returning none.
        """
        step = (
            recorder.timed(agent=Agent.RESUME, action="explain_assessment", capability=Capability.RESUME_ANALYSIS)
            if recorder
            else _NullStep()
        )
        with step as tracked:
            try:
                result = self._provider.structured(
                    system=_NARRATIVE_SYSTEM,
                    prompt=(
                        f"{_format_factors(score)}\n\n"
                        f"Resume structure:\n{_summarise_structure(resume)}"
                    ),
                    schema=ResumeNarrative,
                    ledger=ledger,
                    max_output_tokens=1536,
                )
                tracked.detail = (
                    f"{len(result.strengths)} strength(s), {len(result.weaknesses)} weakness(es), "
                    f"{len(result.recommendations)} recommendation(s)."
                )
                return result
            except InvalidModelOutput as exc:
                logger.warning("Resume narrative could not be parsed: %s", exc.detail)
                tracked.status = "empty"
                tracked.detail = "The explanation could not be generated; the scored factors stand on their own."
                return ResumeNarrative()


class _NullStep:
    """Used when no recorder was supplied, so the agent needs no branching."""

    detail: str | None = None
    status: str | None = None

    def __enter__(self) -> "_NullStep":
        return self

    def __exit__(self, *_: object) -> bool:
        return False


def analyze_resume(
    text: str,
    *,
    provider: AIProvider,
    job_skills: list[str] | None = None,
    ledger: UsageLedger | None = None,
    recorder: RunRecorder | None = None,
) -> dict[str, object]:
    """Full resume analysis: classify, parse, score, explain.

    Returns a serialisable payload. Raises nothing for a non-resume -- that is
    a legitimate outcome and is reported in the payload so the caller can show
    the reason instead of an error.
    """
    agent = ResumeAgent(provider)

    classification = agent.classify(text, ledger=ledger, recorder=recorder)
    if not classification.is_resume:
        return {
            "is_resume": False,
            "reason": classification.reason,
            "detected_kind": classification.detected_kind,
        }

    structured = agent.parse(text, ledger=ledger, recorder=recorder)

    # Deterministic, no model involved. Recorded as a step anyway because the
    # trace should show where the number came from.
    step = (
        recorder.timed(agent=Agent.RESUME, action="score_ats")
        if recorder
        else _NullStep()
    )
    with step as tracked:
        score = score_resume(structured, job_skills=job_skills)
        tracked.detail = f"Computed {score.score}/100 from {len(score.factors)} weighted factors."

    narrative = agent.explain(structured, score, ledger=ledger, recorder=recorder)

    return {
        "is_resume": True,
        "structured": structured.model_dump(),
        "ats": score.as_dict(),
        "narrative": narrative.model_dump(),
    }
