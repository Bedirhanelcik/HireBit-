"""The Advisor Agent: what to do with a match result.

The verdict comes from the score, by code. The model explains it, so the advice
on screen can never disagree with the number above it.
"""

from __future__ import annotations

from cvai.capabilities import Agent, Capability
from cvai.contracts.advice import Advice, AdviceText, Verdict
from cvai.contracts.job import StructuredJob
from cvai.observability import RunRecorder, optional_step
from cvai.prompts import load_prompt
from cvai.provider.gemini import AIProvider, UsageLedger
from cvai.scoring.match import MatchScore, SkillStatus
from cvai.scoring.skills import canonical_skill

#: Below this the UI asks "are you sure?" before applying (plan, section 2.3).
LOW_SCORE = 50
GOOD_SCORE = 70


def verdict_for(score: int) -> Verdict:
    if score < LOW_SCORE:
        return Verdict.RECONSIDER
    return Verdict.APPLY if score >= GOOD_SCORE else Verdict.APPLY_AFTER_IMPROVING


def _describe(match: MatchScore, job: StructuredJob | None) -> str:
    def names(status: SkillStatus) -> str:
        return ", ".join(s.skill for s in match.skills if s.status is status) or "none"

    lines = [
        f"Role: {(job.title if job else None) or 'not stated'}",
        f"Match score: {match.score}/100",
        f"Verdict: {verdict_for(match.score).value}",
        "Factors:",
        *(f"- {f.label}: {f.raw_score:.0%}. {f.detail}" for f in match.factors),
        f"Matched skills: {names(SkillStatus.MATCHED)}",
        f"Related skills: {names(SkillStatus.PARTIAL)}",
        f"Missing skills: {names(SkillStatus.MISSING)}",
    ]
    if match.stuffed_terms:
        lines.append(f"Repeated too often, which cost points: {', '.join(match.stuffed_terms)}")
    return "\n".join(lines)


class AdvisorAgent:
    def __init__(self, provider: AIProvider) -> None:
        self._provider = provider

    def advise(
        self,
        question: str,
        *,
        match: MatchScore | None = None,
        job: StructuredJob | None = None,
        language: str = "Turkish",
        ledger: UsageLedger | None = None,
        recorder: RunRecorder | None = None,
    ) -> Advice:
        results = _describe(match, job) if match else "No match results are available."

        with optional_step(
            recorder,
            agent=Agent.CAREER,
            action="write_advice",
            capability=Capability.CAREER_RECOMMENDATION,
        ) as tracked:
            text = self._provider.structured(
                system=load_prompt("advisor", "advise", language=language),
                # Restated last: with Turkish posting data, a small model otherwise drifts into Turkish.
                prompt=f"{results}\n\nQuestion: {question}\n\nWrite every field in {language}.",
                schema=AdviceText,
                ledger=ledger,
                max_output_tokens=1536,
            )
            advice = Advice(**text.model_dump())
            if match is not None:
                advice.verdict = verdict_for(match.score)
                advice.low_score_warning = match.score < LOW_SCORE
                # Only gaps that were measured, whatever the model suggests.
                gaps = {
                    canonical_skill(s.skill): s.skill
                    for s in match.skills
                    if s.status is not SkillStatus.MATCHED
                }
                advice.skills_to_learn = [
                    gaps[key]
                    for name in text.skills_to_learn
                    if (key := canonical_skill(name)) in gaps
                ]
            tracked.detail = (
                f"Verdict {advice.verdict.value}." if advice.verdict else "General advice, no match."
            )
        return advice
