"""The Matching Agent: a structured resume against structured jobs.

No language model decides anything here. The agent takes everything personal
out of the resume and asks the `score_match` tool, which computes the score
with ESCO and embeddings to recognise two names for one skill.
"""

from __future__ import annotations

from datetime import date

from cvai.capabilities import Agent, Capability
from cvai.contracts.job import StructuredJob
from cvai.mcp_client import Tools
from cvai.observability import RunRecorder, optional_step
from cvai.resume.contracts import StructuredResume
from cvai.scoring.match import MatchScore, ScorableResume


class MatchingAgent:
    def __init__(self, tools: Tools) -> None:
        self._tools = tools

    def match(
        self,
        resume: StructuredResume,
        job: StructuredJob,
        *,
        raw_text: str | None = None,
        as_of: date | None = None,
        recorder: RunRecorder | None = None,
    ) -> MatchScore:
        return self._score(
            resume, [job], raw_text, as_of, recorder, "score_match", Capability.SKILL_MATCHING
        )[0]

    def rank(
        self,
        resume: StructuredResume,
        jobs: list[StructuredJob],
        *,
        raw_text: str | None = None,
        as_of: date | None = None,
        recorder: RunRecorder | None = None,
    ) -> list[MatchScore]:
        """One score per job, in the order given."""
        return self._score(
            resume, jobs, raw_text, as_of, recorder, "rank_jobs", Capability.JOB_SEARCH
        )

    def _score(
        self,
        resume: StructuredResume,
        jobs: list[StructuredJob],
        raw_text: str | None,
        as_of: date | None,
        recorder: RunRecorder | None,
        action: str,
        capability: Capability,
    ) -> list[MatchScore]:
        scorable = ScorableResume.from_structured(resume, raw_text=raw_text, as_of=as_of)
        with optional_step(
            recorder, agent=Agent.MATCHING, action=action, capability=capability, tool="score_match"
        ) as tracked:
            answer = self._tools.call(
                "score_match",
                resume=scorable.model_dump(mode="json"),
                jobs=[job.model_dump(mode="json") for job in jobs],
            )
            scores = [MatchScore.from_dict(item) for item in answer["scores"]]
            best = max(scores, key=lambda s: s.score)
            tracked.detail = (
                f"Computed {best.score}/100 from {len(best.factors)} factors."
                if len(scores) == 1
                else f"Scored {len(scores)} jobs, best {best.score}/100."
            )
            if not best.similarity_used:
                tracked.detail += " Related skills were not compared."
        return scores
