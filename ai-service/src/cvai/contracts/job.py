"""What the Job Agent extracts a posting into."""

from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, Field


class EducationLevel(str, Enum):
    HIGH_SCHOOL = "high_school"
    ASSOCIATE = "associate"
    BACHELOR = "bachelor"
    MASTER = "master"
    DOCTORATE = "doctorate"

    @property
    def rank(self) -> int:
        return list(EducationLevel).index(self)


class Seniority(str, Enum):
    INTERN = "intern"
    JUNIOR = "junior"
    MID = "mid"
    SENIOR = "senior"
    LEAD = "lead"


class StructuredJob(BaseModel):
    """A posting as stated. A null field means the posting does not say."""

    #: False for anything that is not a vacancy, with the reason alongside.
    is_job_posting: bool = True
    rejection_reason: str = Field(default="", max_length=300)

    title: str | None = None
    company: str | None = None
    summary: str | None = None
    required_skills: list[str] = Field(default_factory=list)
    preferred_skills: list[str] = Field(default_factory=list)
    responsibilities: list[str] = Field(default_factory=list)
    min_years_experience: float | None = None
    #: The level the posting names ("Stajyer", "Kıdemli"). Null when unsaid.
    seniority: Seniority | None = None
    education_level: EducationLevel | None = None
    education_fields: list[str] = Field(default_factory=list)
    location: str | None = None
    employment_type: str | None = None
