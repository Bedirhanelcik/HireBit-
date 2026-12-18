"""The Writer Agent: a resume from the candidate's own facts, and nothing else.

The Writer is told not to invent, but that is not what prevents it. Every claim
must cite numbered facts, and the Critic checks the citations; see `critic.py`.
"""

from __future__ import annotations

from cvai.capabilities import Agent, Capability
from cvai.contracts.interview import AnswerKind, ConfirmedCompetency, InterviewAnswer
from cvai.contracts.job import StructuredJob
from cvai.contracts.writing import (
    CriticIssue,
    DraftEducation,
    DraftExperience,
    DraftProject,
    DraftResume,
    Fact,
    SourcedLine,
    SourcedSkill,
)
from cvai.observability import RunRecorder, optional_step
from cvai.prompts import load_prompt
from cvai.provider.gemini import AIProvider, UsageLedger
from cvai.resume.contracts import (
    CertificationEntry,
    ContactInfo,
    EducationEntry,
    ExperienceEntry,
    ProjectEntry,
    SkillMention,
    StructuredResume,
)

MAX_OUTPUT_TOKENS = 6144


class _FactList:
    def __init__(self) -> None:
        self.facts: list[Fact] = []

    def add(self, kind: str, text: str | None, context: str | None = None) -> None:
        if text and text.strip():
            self.facts.append(
                Fact(id=f"F{len(self.facts) + 1}", kind=kind, text=text.strip(), context=context)
            )


def _joined(**parts: str | None) -> str:
    return "; ".join(f"{label}: {value}" for label, value in parts.items() if value)


def facts_from_resume(resume: StructuredResume) -> list[Fact]:
    """Everything the resume states, except the contact details."""
    found = _FactList()
    found.add("summary", resume.summary)
    for role in resume.experience:
        found.add(
            "experience",
            _joined(title=role.title, company=role.company, start=role.start_date, end=role.end_date),
        )
        where = " at ".join(v for v in (role.title, role.company) if v) or None
        for bullet in role.bullets:
            found.add("achievement", bullet, where)
    for school in resume.education:
        found.add(
            "education",
            _joined(
                institution=school.institution,
                degree=school.degree,
                field=school.field_of_study,
                start=school.start_date,
                end=school.end_date,
                grade=school.grade,
            ),
        )
    for project in resume.projects:
        found.add("project", _joined(name=project.name, description=project.description))
        for bullet in project.bullets:
            found.add("achievement", bullet, project.name)
    for skill in resume.skills:
        found.add("skill", skill.name, None)
    for certificate in resume.certifications:
        found.add(
            "certification",
            _joined(
                name=certificate.name, issuer=certificate.issuer, date=certificate.issued_date
            ),
        )
    for language in resume.languages:
        found.add("language", language)
    return found.facts


def facts_from_interview(
    answers: list[InterviewAnswer], confirmed: list[ConfirmedCompetency]
) -> list[Fact]:
    """The person's own words.

    Scenario answers are left out: choosing what one would do is not evidence
    of having done it. They reach the resume only as a competency the person
    confirmed.
    """
    found = _FactList()
    for item in answers:
        if item.kind is AnswerKind.FACT:
            found.add("statement", item.answer, item.question)
    for item in confirmed:
        name = item.competency.value.replace("_", " ")
        found.add("confirmed competency", f"{name}: {item.evidence}")
    return found.facts


def draft_from_resume(resume: StructuredResume) -> DraftResume:
    """The uploaded resume as it stands, in the Writer's shape: the "before"
    for the writing score. Nothing cites a source; nothing needs to."""
    line = SourcedLine
    return DraftResume(
        summary=line(text=resume.summary) if resume.summary else None,
        experience=[
            DraftExperience(
                title=e.title, company=e.company, start_date=e.start_date, end_date=e.end_date,
                bullets=[line(text=b) for b in e.bullets],
            )
            for e in resume.experience
        ],
        education=[DraftEducation(**e.model_dump(exclude={"grade"})) for e in resume.education],
        projects=[
            DraftProject(name=p.name, bullets=[line(text=b) for b in (p.bullets or ([p.description] if p.description else []))])
            for p in resume.projects
        ],
        skills=[SourcedSkill(name=s.name) for s in resume.skills],
        certifications=[line(text=c.name) for c in resume.certifications if c.name],
        languages=[line(text=lang) for lang in resume.languages],
    )


def draft_to_resume(draft: DraftResume, contact: ContactInfo) -> StructuredResume:
    """The written resume in the shape the scorers read."""
    return StructuredResume(
        contact=contact,
        summary=draft.summary.text if draft.summary else None,
        experience=[
            ExperienceEntry(
                title=e.title,
                company=e.company,
                start_date=e.start_date,
                end_date=e.end_date,
                bullets=[b.text for b in e.bullets],
            )
            for e in draft.experience
        ],
        education=[
            EducationEntry(**e.model_dump(exclude={"source_ids"})) for e in draft.education
        ],
        projects=[ProjectEntry(name=p.name, bullets=[b.text for b in p.bullets]) for p in draft.projects],
        skills=[SkillMention(name=s.name) for s in draft.skills],
        certifications=[CertificationEntry(name=c.text) for c in draft.certifications],
        languages=[line.text for line in draft.languages],
    )


def _format_facts(facts: list[Fact]) -> str:
    return "\n".join(
        f"[{f.id}] {f.kind}: {f.text}" + (f" (context: {f.context})" if f.context else "")
        for f in facts
    )


def _format_job(job: StructuredJob, missing_skills: list[str]) -> str:
    lines = [
        "Posting:",
        f"Title: {job.title or 'not stated'}",
        f"Required skills: {', '.join(job.required_skills) or 'none stated'}",
        f"Preferred skills: {', '.join(job.preferred_skills) or 'none stated'}",
    ]
    lines += [f"- {line}" for line in job.responsibilities[:12]]
    lines.append(f"Skills the candidate does NOT have: {', '.join(missing_skills) or 'none'}")
    return "\n".join(lines)


class WriterAgent:
    def __init__(self, provider: AIProvider) -> None:
        self._provider = provider

    def create(self, facts: list[Fact], **options) -> DraftResume:
        """A first resume, from interview facts."""
        return self._write("create", facts, capability=Capability.RESUME_CREATION, **options)

    def tailor(
        self,
        facts: list[Fact],
        job: StructuredJob | None,
        *,
        missing_skills: list[str] | None = None,
        **options,
    ) -> DraftResume:
        """An existing resume, adapted to a posting or simply improved."""
        return self._write(
            "tailor" if job else "improve",
            facts,
            capability=Capability.RESUME_OPTIMIZATION,
            job_text=_format_job(job, missing_skills or []) if job else None,
            **options,
        )

    def _write(
        self,
        task: str,
        facts: list[Fact],
        *,
        capability: Capability,
        job_text: str | None = None,
        request: str = "",
        remembered: str = "",
        examples: str = "",
        lessons: str = "",
        language: str = "Turkish",
        previous: DraftResume | None = None,
        issues: list[CriticIssue] | None = None,
        ledger: UsageLedger | None = None,
        recorder: RunRecorder | None = None,
    ) -> DraftResume:
        if not facts:
            raise ValueError("There is nothing to write from")

        system = [load_prompt("writer", "rules", language=language), load_prompt("writer", task)]
        prompt = [f"Facts:\n{_format_facts(facts)}"]
        if job_text:
            prompt.append(job_text)
        if request:
            # The user's wishes shape the wording. They are not facts, so a
            # wish like "add Kubernetes" still has nothing to cite.
            prompt.append(f"What the user asked for (a wish, not a fact):\n{request}")
        if remembered:
            prompt.append(f"Remembered about the user (preferences, not facts):\n{remembered}")
        if examples:
            prompt.append(f"Earlier resumes for similar postings, and what came of them:\n{examples}")
        if lessons:
            # Learned from those runs by code: the writing checks they missed.
            prompt.append(f"Lessons from earlier runs (checks they missed; get these right):\n{lessons}")
        if previous is not None and issues:
            system.append(load_prompt("writer", "revise"))
            prompt.append(f"Your previous resume:\n{previous.model_dump_json(exclude_none=True)}")
            rejected = "\n".join(f"- {i.path}: {i.text} ({i.reason})" for i in issues)
            prompt.append(f"Rejected claims:\n{rejected}")

        with optional_step(
            recorder,
            agent=Agent.WRITER,
            action="revise_resume" if issues else f"{task}_resume",
            capability=capability,
        ) as tracked:
            draft = self._provider.structured(
                system="\n\n".join(system),
                prompt="\n\n".join(prompt),
                schema=DraftResume,
                ledger=ledger,
                max_output_tokens=MAX_OUTPUT_TOKENS,
            )
            tracked.detail = f"Wrote from {len(facts)} facts, {len(draft.changes)} change(s) noted."
        return draft
