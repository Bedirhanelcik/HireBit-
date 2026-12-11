"""The Matching Agent: a structured resume against a structured job.

No language model decides anything here. Embeddings are used for one narrow
purpose, recognising that two skill names mean the same thing, and the score is
still computed when they are unavailable.
"""

from __future__ import annotations

import logging
from datetime import date
from typing import Protocol

import numpy as np

from cvai.capabilities import Agent, Capability
from cvai.contracts.job import StructuredJob
from cvai.observability import RunRecorder, optional_step
from cvai.resume.contracts import StructuredResume
from cvai.scoring.match import MatchScore, ScorableResume, score_match
from cvai.scoring.skills import Similarity, normalize_skill

logger = logging.getLogger(__name__)


class SimilarityEncoder(Protocol):
    """Returns one unit-length vector per text."""

    def encode_similarity(self, texts: list[str]) -> np.ndarray: ...


class EmbeddingSimilarity:
    """Cosine similarity with a cache.

    Skill names repeat constantly between requests, and the same name must give
    the same vector for a score to be reproducible.
    """

    def __init__(self, encoder: SimilarityEncoder) -> None:
        self._encoder = encoder
        self._vectors: dict[str, np.ndarray] = {}

    def matrix(self, left: list[str], right: list[str]) -> np.ndarray:
        keys = [normalize_skill(text) for text in (*left, *right)]
        new = sorted({key for key in keys if key not in self._vectors})
        if new:
            self._vectors.update(zip(new, self._encoder.encode_similarity(new)))
        vectors = np.asarray([self._vectors[key] for key in keys])
        return vectors[: len(left)] @ vectors[len(left) :].T


class MatchingAgent:
    def __init__(self, similarity: Similarity | None = None) -> None:
        self._similarity = similarity

    def match(
        self,
        resume: StructuredResume,
        job: StructuredJob,
        *,
        raw_text: str | None = None,
        as_of: date | None = None,
        recorder: RunRecorder | None = None,
    ) -> MatchScore:
        scorable = ScorableResume.from_structured(resume, raw_text=raw_text, as_of=as_of)

        with optional_step(
            recorder, agent=Agent.MATCHING, action="score_match", capability=Capability.SKILL_MATCHING
        ) as tracked:
            try:
                result = score_match(scorable, job, self._similarity)
            except Exception as exc:  # noqa: BLE001 - the embedding client's errors are not ours
                if self._similarity is None:
                    raise
                # A synonym missed is a small loss; no score at all is not.
                logger.warning("Skill similarity unavailable: %s", type(exc).__name__)
                result = score_match(scorable, job, None)

            tracked.detail = f"Computed {result.score}/100 from {len(result.factors)} factors." + (
                "" if result.similarity_used else " Related skills were not compared."
            )
        return result
