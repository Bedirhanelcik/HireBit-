"""The Interview Agent: helps someone without a resume find what belongs in one.

It proposes and asks; it never decides. A competency reaches the resume only
after the person confirms it, and its evidence has to be their own words.
"""

from __future__ import annotations

from cvai.capabilities import Agent, Capability
from cvai.contracts.interview import InterviewAnswer, InterviewResult, InterviewReview
from cvai.observability import RunRecorder, optional_step
from cvai.prompts import load_prompt
from cvai.provider.gemini import AIProvider, UsageLedger

MAX_QUESTIONS = 3


def _folded(text: str) -> str:
    return " ".join(text.casefold().split())


class InterviewAgent:
    def __init__(self, provider: AIProvider) -> None:
        self._provider = provider

    def review(
        self,
        answers: list[InterviewAnswer],
        *,
        language: str = "Turkish",
        ledger: UsageLedger | None = None,
        recorder: RunRecorder | None = None,
    ) -> InterviewResult:
        """Read the answers so far: propose competencies, ask what is next.

        One model call for both, since they read the same text and the free
        tier counts calls.
        """
        transcript = "\n\n".join(
            f"({a.kind.value}) Question: {a.question}\nAnswer: {a.answer}" for a in answers
        )

        with optional_step(
            recorder,
            agent=Agent.INTERVIEW,
            action="review_answers",
            capability=Capability.COMPETENCY_INTERVIEW,
        ) as tracked:
            review = self._provider.structured(
                system=load_prompt("interview", "review", language=language),
                prompt=f"Answers so far:\n\n{transcript}",
                schema=InterviewReview,
                ledger=ledger,
                max_output_tokens=1536,
            )

            said = [_folded(a.answer) for a in answers]
            proposals, seen = [], set()
            for item in review.proposed_competencies:
                quote = _folded(item.evidence)
                if item.competency in seen or not quote or not any(quote in text for text in said):
                    continue
                seen.add(item.competency)
                proposals.append(item)

            tracked.detail = (
                f"{len(proposals)} competency proposal(s) from {len(answers)} answer(s)."
            )

        return InterviewResult(
            proposed_competencies=proposals,
            next_questions=[] if review.complete else review.next_questions[:MAX_QUESTIONS],
            complete=review.complete,
        )
