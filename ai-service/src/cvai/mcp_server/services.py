"""What the tools stand on. Each part is built on first use, so a server that
is only asked for job listings needs no Gemini key."""

from __future__ import annotations

import logging
import threading
from functools import cached_property
from pathlib import Path
from typing import Any

from cvai import jobs
from cvai.config import CvaiSettings
from cvai.contracts.job import StructuredJob
from cvai.esco import EscoClient
from cvai.knowledge.config import Settings as KnowledgeSettings
from cvai.knowledge.retrieval.embeddings import EmbeddingModel
from cvai.scoring.match import MatchScore, ScorableResume, score_match
from cvai.scoring.similarity import EmbeddingSimilarity
from cvai.scoring.skills import Similarity, canonical_skill, normalize_skill, skill_names

logger = logging.getLogger(__name__)

CACHE_DIR = Path("data/cache")


class Services:
    def __init__(self, settings: CvaiSettings | None = None) -> None:
        self._settings = settings or CvaiSettings()
        self._rag_lock = threading.Lock()
        self._rag: Any | None = None

    @property
    def rag(self) -> Any:
        with self._rag_lock:
            if self._rag is None:
                from cvai.knowledge.service import RAGService

                self._rag = RAGService(KnowledgeSettings())
            return self._rag

    @cached_property
    def esco(self) -> EscoClient:
        return EscoClient(CACHE_DIR / "esco.json")

    @cached_property
    def similarity(self) -> Similarity | None:
        keys = self._settings.key_list
        if not keys:
            return None
        encoder = EmbeddingModel(
            self._settings.embedding_model_name,
            api_key=keys[0],
            dimensions=self._settings.embedding_dimensions,
        )
        return EmbeddingSimilarity(encoder, CACHE_DIR / "skill_vectors.json")

    @cached_property
    def catalog(self) -> jobs.JobCatalog:
        dsn = self._settings.database_url
        return jobs.JobCatalog(lambda: jobs.from_database(dsn) if dsn else jobs.from_file())

    def vocabulary(self) -> list[str]:
        """Skill names worth recognising in a document: the synonym list and
        everything the postings ask for."""
        names = {canonical_skill(n): n for n in skill_names()}
        for item in self.catalog.all():
            job = item.structured
            names.update({canonical_skill(n): n for n in (*job.required_skills, *job.preferred_skills)})
        return sorted(names.values())

    def score(self, resume: ScorableResume, postings: list[StructuredJob]) -> list[MatchScore]:
        """Score against each posting. ESCO and the embeddings both make the
        result better and neither is needed for it, so an outage costs some
        synonyms and not the score."""
        names = set(resume.skills)
        for job in postings:
            names |= {*job.required_skills, *job.preferred_skills}

        concepts: dict[str, str] | None = None
        try:
            found = self.esco.lookup_many(sorted(names))
            concepts = {normalize_skill(n): s.uri for n, s in found.items() if s}
        except Exception as exc:  # noqa: BLE001 - see the docstring
            logger.warning("ESCO unavailable: %s", type(exc).__name__)

        similarity = self.similarity
        if similarity is not None and names:
            try:
                # All names at once, so the postings below cost no more calls.
                similarity.matrix(sorted(names), sorted(names)[:1])
            except Exception as exc:  # noqa: BLE001 - see the docstring
                logger.warning("Skill similarity unavailable: %s", type(exc).__name__)
                similarity = None

        return [score_match(resume, job, similarity, concepts=concepts) for job in postings]
