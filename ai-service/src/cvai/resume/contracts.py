"""Structured resume representation.

This is what the Resume Agent extracts a document into, and what every later
stage reads. The division of labour matters:

  * the model's job is **extraction** -- turning prose into these fields;
  * the scorer's job is **measurement** -- turning these fields into numbers.

Keeping those apart is what makes the ATS score reconstructable. If the model
were asked for a score it would produce a plausible number nobody can check or
reproduce; asked for structure, its output can be inspected field by field and
the number derived from it deterministically.
"""

from __future__ import annotations

from pydantic import BaseModel, Field


class ContactInfo(BaseModel):
    full_name: str | None = None
    email: str | None = None
    phone: str | None = None
    location: str | None = None
    linkedin_url: str | None = None
    github_url: str | None = None
    website_url: str | None = None


class ExperienceEntry(BaseModel):
    title: str | None = None
    company: str | None = None
    location: str | None = None
    #: Kept as written. Normalising to dates in the extraction step loses
    #: "2021 - Present" and invents precision the document did not have; the
    #: scorer parses what it can and reports the rest as unparsed.
    start_date: str | None = None
    end_date: str | None = None
    is_current: bool = False
    bullets: list[str] = Field(default_factory=list)


class EducationEntry(BaseModel):
    institution: str | None = None
    degree: str | None = None
    field_of_study: str | None = None
    start_date: str | None = None
    end_date: str | None = None
    grade: str | None = None


class ProjectEntry(BaseModel):
    name: str | None = None
    description: str | None = None
    url: str | None = None
    bullets: list[str] = Field(default_factory=list)


class SkillMention(BaseModel):
    """A skill as the resume states it, before taxonomy resolution.

    `evidence` is the phrase it was drawn from. Carrying it means the match
    breakdown can attribute "matched: PostgreSQL" to a sentence in the document
    rather than asserting it.
    """

    name: str
    evidence: str | None = None
    #: Free text as written ("3 years", "advanced"); interpreted downstream.
    level_hint: str | None = None


class CertificationEntry(BaseModel):
    name: str | None = None
    issuer: str | None = None
    issued_date: str | None = None


class StructuredResume(BaseModel):
    """The whole extracted document."""

    contact: ContactInfo = Field(default_factory=ContactInfo)
    summary: str | None = None
    experience: list[ExperienceEntry] = Field(default_factory=list)
    education: list[EducationEntry] = Field(default_factory=list)
    projects: list[ProjectEntry] = Field(default_factory=list)
    skills: list[SkillMention] = Field(default_factory=list)
    certifications: list[CertificationEntry] = Field(default_factory=list)
    languages: list[str] = Field(default_factory=list)
    #: Terms the extractor saw but could not place. Surfaced rather than
    #: dropped, so the taxonomy grows by review instead of silently missing
    #: skills the resume genuinely claims.
    unresolved_terms: list[str] = Field(default_factory=list)

    def all_bullets(self) -> list[str]:
        """Every achievement line, from experience and projects alike.

        Several factors measure bullet quality and they must agree on what
        counts as a bullet, so the definition lives here once.
        """
        bullets: list[str] = []
        for entry in self.experience:
            bullets.extend(b for b in entry.bullets if b and b.strip())
        for project in self.projects:
            bullets.extend(b for b in project.bullets if b and b.strip())
        return bullets


class DocumentClassification(BaseModel):
    """Is this even a resume?

    Kept as its own step because the failure it prevents is ugly: lecture notes
    scored 61/100 with confident advice about their career history. The
    previous generation of this product got this part right and the prompt
    behind it is the one piece of it worth carrying forward.
    """

    is_resume: bool
    #: Why not, when it is not. Shown to the user verbatim.
    reason: str = Field(default="", max_length=300)
    #: What the document looks like instead ("lecture_notes", "article").
    detected_kind: str | None = None
