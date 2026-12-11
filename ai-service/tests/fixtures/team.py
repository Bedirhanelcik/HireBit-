"""A scripted model and the people it reads about. All of it is invented."""

from __future__ import annotations

import threading
from collections import defaultdict
from typing import Any

from pathlib import Path

from cvai import jobs
from cvai.config import CvaiSettings
from cvai.contracts.advice import AdviceText
from cvai.contracts.job import EducationLevel, StructuredJob
from cvai.contracts.writing import (
    CriticReview,
    DraftEducation,
    DraftExperience,
    DraftResume,
    SourcedLine,
    SourcedSkill,
)
from cvai.esco import EscoClient
from cvai.mcp_client import McpTools
from cvai.mcp_server.server import create_server
from cvai.mcp_server.services import Services
from cvai.orchestrator.router import RoutingDecisionOut
from cvai.provider.keypool import KeyPoolStats
from cvai.resume.contracts import (
    ContactInfo,
    DocumentClassification,
    EducationEntry,
    ExperienceEntry,
    SkillMention,
    StructuredResume,
)

SEED = Path(__file__).resolve().parents[2] / "data" / "demo_jobs.json"


def offline_services(*, esco_answers: dict | None = None, rag=None, similarity=None) -> Services:
    """The real tools with nothing behind them that needs a network."""
    services = Services(CvaiSettings(_env_file=None))
    answers = esco_answers or {}
    services.esco = EscoClient(None, fetch=lambda text: answers.get(text, {}))
    services.similarity = similarity
    services.catalog = jobs.JobCatalog(lambda: jobs.from_file(SEED))
    if rag is not None:
        services._rag = rag
    return services


#: One in-process MCP connection for the tests that only need the tools to work.
TOOLS = McpTools(create_server(offline_services()))

NAME = "Deniz Kaya"
EMAIL = "deniz.kaya@example.com"


def resume() -> StructuredResume:
    """Facts: F1 role, F2 bullet, F3 bullet, F4 school, F5 Python, F6 PostgreSQL."""
    return StructuredResume(
        contact=ContactInfo(full_name=NAME, email=EMAIL),
        experience=[
            ExperienceEntry(
                title="Backend Engineer",
                company="Northwind",
                start_date="2021",
                end_date="2024",
                bullets=[
                    "Cut order latency by 43% with Python queues.",
                    "Helped with the PostgreSQL migration.",
                ],
            )
        ],
        education=[
            EducationEntry(institution="Example University", degree="BSc", start_date="2017")
        ],
        skills=[SkillMention(name="Python"), SkillMention(name="PostgreSQL")],
    )


def job() -> StructuredJob:
    return StructuredJob(
        title="Backend Developer",
        required_skills=["Python", "Kafka"],
        preferred_skills=["PostgreSQL"],
        min_years_experience=2,
        education_level=EducationLevel.BACHELOR,
    )


def honest_draft() -> DraftResume:
    return DraftResume(
        summary=SourcedLine(text="Python ile çalışan backend mühendisi.", source_ids=["F1", "F5"]),
        experience=[
            DraftExperience(
                title="Backend Engineer",
                company="Northwind",
                start_date="2021",
                end_date="2024",
                source_ids=["F1"],
                bullets=[
                    SourcedLine(
                        text="Python kuyruklarıyla gecikmeyi %43 azalttı.", source_ids=["F2"]
                    )
                ],
            )
        ],
        education=[
            DraftEducation(institution="Example University", degree="BSc", source_ids=["F4"])
        ],
        skills=[SourcedSkill(name="Python", source_ids=["F5"])],
        changes=["Python deneyimi en üste taşındı."],
    )


def inventive_draft() -> DraftResume:
    """The honest draft plus a skill from the posting the candidate lacks."""
    draft = honest_draft()
    draft.skills.append(SourcedSkill(name="Kafka", source_ids=["F5"]))
    draft.changes.append("Kafka becerisi eklendi.")
    return draft


class FakeModel:
    """Answers by requested schema. A list is consumed one call at a time, its
    last entry repeating; an exception in it is raised."""

    fast_model = "fake-fast"
    default_model = "fake"

    def __init__(self, **answers: Any) -> None:
        self._answers: dict[str, list[Any]] = {
            "DocumentClassification": [DocumentClassification(is_resume=True)],
            "StructuredResume": [resume()],
            "StructuredJob": [job()],
            "DraftResume": [honest_draft()],
            "CriticReview": [CriticReview()],
            "AdviceText": [AdviceText(summary="Başvurabilirsin.")],
        }
        for name, value in answers.items():
            self._answers[name] = list(value) if isinstance(value, list) else [value]
        self.calls: list[str] = []
        self.prompts: dict[str, list[str]] = defaultdict(list)
        self.media: list[Any] = []
        self._lock = threading.Lock()
        self._pool = self

    def stats(self) -> KeyPoolStats:
        return KeyPoolStats(total_keys=1, available_keys=1, usage={})

    def structured(
        self, *, system, prompt, schema, ledger=None, model=None, max_output_tokens=None, media=None
    ):
        name = schema.__name__
        with self._lock:
            self.calls.append(name)
            self.prompts[name].append(f"{system}\n{prompt}")
            if media is not None:
                self.media.append(media)
            if name not in self._answers:
                # The narrative and anything else a test does not care about.
                answer = schema()
            else:
                queue = self._answers[name]
                answer = queue.pop(0) if len(queue) > 1 else queue[0]
        if isinstance(answer, Exception):
            raise answer
        if ledger:
            ledger.record(model=model or "fake", input_tokens=100, output_tokens=50)
        return answer.model_copy(deep=True)


def routed(*capabilities: str) -> RoutingDecisionOut:
    return RoutingDecisionOut(
        intent="test", selected_capabilities=list(capabilities), reason="Because."
    )
