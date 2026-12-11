"""The simulated job listings.

They live in the `jobs` table. Without a database the same listings are read
from `data/demo_jobs.json`, the file the table is seeded from, so the project
can be tried without an account anywhere.
"""

from __future__ import annotations

import json
import uuid
from collections.abc import Callable
from pathlib import Path
from typing import Any

from pydantic import BaseModel

from cvai.contracts.job import Seniority, StructuredJob
from cvai.scoring.skills import normalize_skill

SEED_PATH = Path("data/demo_jobs.json")

#: Gives a posting the same id in the file and in the database.
_ID_NAMESPACE = uuid.UUID("0a5f3c52-6f0e-4f0c-9a51-cf8f3d0c7a11")


class Company(BaseModel):
    slug: str
    name: str
    description: str
    industry: str
    employee_count: str
    founded_year: int
    location: str


class JobListing(BaseModel):
    id: str
    description: str
    seniority: str
    work_mode: str
    company: Company
    structured: StructuredJob


_SELECT = """
select j.id::text, j.description, j.seniority::text, j.work_mode::text, j.structured,
       c.slug, c.name, c.description, c.industry, c.employee_count, c.founded_year, c.location
from public.jobs j join public.companies c on c.id = j.company_id
where j.status = 'published' and j.is_demo
order by c.name, j.title
"""


def _seniority(value: str | None) -> Seniority | None:
    try:
        return Seniority(value) if value else None
    except ValueError:
        return None


def _with_seniority(job: StructuredJob, level: str | None) -> StructuredJob:
    """The catalogue knows each posting's level; the scorer reads it from the posting."""
    if job.seniority is not None:
        return job
    return job.model_copy(update={"seniority": _seniority(level)})


def from_database(dsn: str) -> list[JobListing]:
    import psycopg

    with psycopg.connect(dsn, connect_timeout=8, prepare_threshold=None) as connection:
        rows = connection.execute(_SELECT).fetchall()
    return [
        JobListing(
            id=row[0],
            description=row[1],
            seniority=row[2],
            work_mode=row[3],
            structured=_with_seniority(StructuredJob.model_validate(row[4]), row[2]),
            company=Company(**dict(zip(Company.model_fields, row[5:]))),
        )
        for row in rows
    ]


def from_file(path: Path = SEED_PATH) -> list[JobListing]:
    data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    companies = {c["slug"]: Company(**c) for c in data["companies"]}
    return [
        JobListing(
            id=str(uuid.uuid5(_ID_NAMESPACE, job["id"])),
            description=job["description"],
            seniority=job["seniority"],
            work_mode=job["work_mode"],
            company=companies[job["company"]],
            structured=StructuredJob(
                seniority=_seniority(job["seniority"]),
                company=companies[job["company"]].name,
                location=companies[job["company"]].location,
                summary=job["description"],
                employment_type="full_time",
                **job["structured"],
            ),
        )
        for job in data["jobs"]
    ]


def _stems(text: str) -> set[str]:
    # Turkish piles suffixes on the end ("yazılımcı", "yazılımda"), so the
    # start of a word is what two forms of it share.
    return {word[:5] for word in normalize_skill(text).split() if len(word) > 2}


def search(listings: list[JobListing], query: str) -> list[JobListing]:
    """Listings sharing words with the query, best first."""
    wanted = _stems(query)

    def overlap(item: JobListing) -> int:
        job = item.structured
        title = _stems(f"{job.title} {item.company.industry}")
        rest = _stems(" ".join([*job.required_skills, *job.preferred_skills, item.company.location]))
        return 3 * len(wanted & title) + len(wanted & rest)

    scored = [(overlap(item), item) for item in listings]
    return [item for score, item in sorted(scored, key=lambda s: -s[0]) if score]


class JobCatalog:
    """Loaded once: the listings only change when they are seeded again."""

    def __init__(self, load: Callable[[], list[JobListing]]) -> None:
        self._load = load
        self._listings: list[JobListing] | None = None

    def all(self) -> list[JobListing]:
        if self._listings is None:
            self._listings = self._load()
        return self._listings

    def get(self, job_id: str) -> JobListing | None:
        return next((item for item in self.all() if item.id == job_id), None)
