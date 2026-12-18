"""The Writer/Critic hand-off.

The candidate's information is broken into numbered facts. Everything the
Writer produces names the facts it rests on, which is what lets the Critic
check claims with code instead of with another opinion.
"""

from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, Field

from cvai.resume.contracts import ContactInfo


class Fact(BaseModel):
    id: str
    kind: str
    #: What the candidate stated. The only text a claim may draw on.
    text: str
    #: The question it answered, or the role a bullet belongs to. Context for
    #: the Writer; never evidence, because the candidate did not say it.
    context: str | None = None


class SourcedLine(BaseModel):
    text: str
    source_ids: list[str] = Field(default_factory=list)


class SourcedSkill(BaseModel):
    name: str
    source_ids: list[str] = Field(default_factory=list)


class DraftExperience(BaseModel):
    title: str | None = None
    company: str | None = None
    start_date: str | None = None
    end_date: str | None = None
    source_ids: list[str] = Field(default_factory=list)
    bullets: list[SourcedLine] = Field(default_factory=list)


class DraftEducation(BaseModel):
    institution: str | None = None
    degree: str | None = None
    field_of_study: str | None = None
    start_date: str | None = None
    end_date: str | None = None
    source_ids: list[str] = Field(default_factory=list)


class DraftProject(BaseModel):
    name: str | None = None
    source_ids: list[str] = Field(default_factory=list)
    bullets: list[SourcedLine] = Field(default_factory=list)


class Strategy(str, Enum):
    """Kinds of edit. Labels rather than prose, so that an episode built from
    them can be shared between users without carrying anyone's details."""

    MATCHING_SKILLS_FIRST = "matching_skills_first"
    RELEVANT_ACHIEVEMENTS_FIRST = "relevant_achievements_first"
    POSTING_TERMS = "posting_terms"
    CONCRETE_RESULTS = "concrete_results"
    SHORTER_LINES = "shorter_lines"
    STRONGER_SUMMARY = "stronger_summary"
    PROJECTS_FORWARD = "projects_forward"
    EDUCATION_FORWARD = "education_forward"
    GROUPED_SKILLS = "grouped_skills"
    REMOVED_IRRELEVANT = "removed_irrelevant"


class DraftResume(BaseModel):
    """The Writer's output. Contact details are deliberately absent: they are
    added by code afterwards, so the model neither sees nor alters them."""

    headline: SourcedLine | None = None
    summary: SourcedLine | None = None
    experience: list[DraftExperience] = Field(default_factory=list)
    education: list[DraftEducation] = Field(default_factory=list)
    projects: list[DraftProject] = Field(default_factory=list)
    skills: list[SourcedSkill] = Field(default_factory=list)
    certifications: list[SourcedLine] = Field(default_factory=list)
    languages: list[SourcedLine] = Field(default_factory=list)
    #: One short line per edit, shown in the before/after list.
    changes: list[str] = Field(default_factory=list)
    strategies: list[Strategy] = Field(default_factory=list, max_length=6)


class IssueSource(str, Enum):
    CODE = "code"
    MODEL = "model"


class CriticIssue(BaseModel):
    #: Where the claim is, e.g. `experience[0].bullets[2]`.
    path: str
    text: str
    reason: str
    found_by: IssueSource = IssueSource.CODE


class CriticReport(BaseModel):
    approved: bool
    issues: list[CriticIssue] = Field(default_factory=list)
    #: False when only the code checks ran because the model was unavailable.
    model_reviewed: bool = True


class UnsupportedClaim(BaseModel):
    path: str
    reason: str = Field(default="", max_length=300)


class CriticReview(BaseModel):
    """What the reviewing model returns."""

    unsupported: list[UnsupportedClaim] = Field(default_factory=list)


class WrittenResume(BaseModel):
    """The finished document, after the Critic."""

    contact: ContactInfo = Field(default_factory=ContactInfo)
    resume: DraftResume
    #: Writer passes used, 1 or 2.
    rounds: int
    #: Claims removed because no source was found for them.
    removed: list[CriticIssue] = Field(default_factory=list)
    model_reviewed: bool = True
    #: Job skills the candidate did not mention. Shown, never written in.
    missing_skills: list[str] = Field(default_factory=list)
    #: Computed by code before and after, for the before/after view.
    quality_before: int | None = None
    quality_after: int | None = None
    #: The part the Writer controls (`cvai.scoring.writing`), before and after.
    writing_before: int | None = None
    writing_after: int | None = None
    writing_missed: list[str] = Field(default_factory=list)
    match_before: int | None = None
    match_after: int | None = None
