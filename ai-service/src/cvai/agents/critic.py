"""The Critic Agent: does every claim in a resume have a source?

Two passes. Code first, because the claims that matter most (a skill, an
employer, a number) can be checked exactly and a model could be talked out of
it. Then a model, for what code cannot see: "helped with" turned into "led".

Whatever is still unsupported after the last round is deleted by `strip`, so an
unsourced claim cannot reach the user even if the Writer never fixes it.
"""

from __future__ import annotations

import logging
import re
from collections.abc import Iterator
from dataclasses import dataclass, field

from cvai.capabilities import Agent
from cvai.contracts.writing import (
    CriticIssue,
    CriticReport,
    CriticReview,
    DraftResume,
    Fact,
    IssueSource,
)
from cvai.observability import RunRecorder, optional_step
from cvai.prompts import load_prompt
from cvai.provider.errors import AIError
from cvai.provider.gemini import AIProvider, UsageLedger
from cvai.scoring.skills import known_skills_in, mentions_skill, normalize_skill, states_skill

logger = logging.getLogger(__name__)

_NUMBER_RE = re.compile(r"\d+(?:[.,]\d+)*")


@dataclass(frozen=True)
class Claim:
    path: str
    text: str
    source_ids: list[str]
    #: Values that must appear in the sources word for word.
    exact: dict[str, str] = field(default_factory=dict)
    is_skill: bool = False


def _exact(entry, *names: str) -> dict[str, str]:
    return {name: value for name in names if (value := getattr(entry, name))}


def claims_in(draft: DraftResume) -> Iterator[Claim]:
    """Every checkable statement in the draft, with its path."""
    for name in ("headline", "summary"):
        line = getattr(draft, name)
        if line and line.text.strip():
            yield Claim(name, line.text, line.source_ids)

    def entry_claim(path: str, entry, *names: str) -> Claim:
        values = _exact(entry, *names)
        return Claim(path, " / ".join(values.values()), entry.source_ids, values)

    for i, role in enumerate(draft.experience):
        path = f"experience[{i}]"
        yield entry_claim(path, role, "title", "company", "start_date", "end_date")
        for j, line in enumerate(role.bullets):
            yield Claim(f"{path}.bullets[{j}]", line.text, line.source_ids)
    for i, school in enumerate(draft.education):
        yield entry_claim(
            f"education[{i}]",
            school,
            "institution",
            "degree",
            "field_of_study",
            "start_date",
            "end_date",
        )
    for i, project in enumerate(draft.projects):
        path = f"projects[{i}]"
        yield entry_claim(path, project, "name")
        for j, line in enumerate(project.bullets):
            yield Claim(f"{path}.bullets[{j}]", line.text, line.source_ids)
    for i, skill in enumerate(draft.skills):
        yield Claim(f"skills[{i}]", skill.name, skill.source_ids, is_skill=True)
    for name in ("certifications", "languages"):
        for i, line in enumerate(getattr(draft, name)):
            yield Claim(f"{name}[{i}]", line.text, line.source_ids)


def _numbers(text: str) -> set[str]:
    # 1,200,000 and 1.200.000 are the same number in different locales.
    return {re.sub(r"[.,]", "", n) for n in _NUMBER_RE.findall(text)}


def _contains(needle: str, haystack: str) -> bool:
    words = normalize_skill(needle)
    return not words or f" {words} " in f" {normalize_skill(haystack)} "


def _problem(claim: Claim, facts: dict[str, Fact], job_skills: list[str]) -> str | None:
    """Why code rejects this claim, or None."""
    if not claim.source_ids:
        return "No source was given."
    unknown = [s for s in claim.source_ids if s not in facts]
    if unknown:
        return f"Cites a source that does not exist: {', '.join(unknown)}."

    # A space around every value, so punctuation in "title: X; company: Y"
    # never glues two words together.
    sources = re.sub(r"[;:()]", " ", " \n ".join(facts[s].text for s in claim.source_ids))

    for name, value in claim.exact.items():
        if not _contains(re.sub(r"[;:()]", " ", value), sources):
            return f"The {name.replace('_', ' ')} is not in the sources."

    if claim.is_skill:
        return None if states_skill(claim.text, sources) else "The skill is not in the sources."

    invented = _numbers(claim.text) - _numbers(sources)
    if invented:
        return f"A number is not in the sources: {', '.join(sorted(invented))}."

    named = {s for s in job_skills if mentions_skill(s, claim.text)} | known_skills_in(claim.text)
    missing = sorted(s for s in named if not states_skill(s, sources))
    if missing:
        return f"A skill is not in the sources: {', '.join(missing)}."
    return None


def check(draft: DraftResume, facts: list[Fact], job_skills: list[str] | None = None) -> list[CriticIssue]:
    """The code pass. Deterministic."""
    by_id = {f.id: f for f in facts}
    return [
        CriticIssue(path=claim.path, text=claim.text, reason=reason)
        for claim in claims_in(draft)
        if (reason := _problem(claim, by_id, job_skills or []))
    ]


def strip(draft: DraftResume, issues: list[CriticIssue]) -> DraftResume:
    """The draft without the rejected claims. A rejected entry goes whole."""
    bad = {issue.path for issue in issues}

    def keep(name: str) -> list:
        return [item for i, item in enumerate(getattr(draft, name)) if f"{name}[{i}]" not in bad]

    def with_bullets(name: str) -> list:
        kept = []
        for i, entry in enumerate(getattr(draft, name)):
            path = f"{name}[{i}]"
            if path not in bad:
                bullets = [
                    b for j, b in enumerate(entry.bullets) if f"{path}.bullets[{j}]" not in bad
                ]
                kept.append(entry.model_copy(update={"bullets": bullets}))
        return kept

    return draft.model_copy(
        update={
            "headline": None if "headline" in bad else draft.headline,
            "summary": None if "summary" in bad else draft.summary,
            "experience": with_bullets("experience"),
            "projects": with_bullets("projects"),
            "education": keep("education"),
            "skills": keep("skills"),
            "certifications": keep("certifications"),
            "languages": keep("languages"),
        }
    )


class CriticAgent:
    def __init__(self, provider: AIProvider) -> None:
        self._provider = provider

    def review(
        self,
        draft: DraftResume,
        facts: list[Fact],
        *,
        job_skills: list[str] | None = None,
        ledger: UsageLedger | None = None,
        recorder: RunRecorder | None = None,
    ) -> CriticReport:
        with optional_step(recorder, agent=Agent.CRITIC, action="check_sources") as tracked:
            issues = check(draft, facts, job_skills)
            tracked.detail = f"{len(issues)} claim(s) without a source."

        # What code already rejected needs no second opinion.
        rejected = {issue.path for issue in issues}
        remaining = [c for c in claims_in(draft) if c.path not in rejected and not c.is_skill]
        model_reviewed = True

        if remaining:
            with optional_step(recorder, agent=Agent.CRITIC, action="review_meaning") as tracked:
                try:
                    found = self._review_meaning(remaining, facts, ledger)
                    issues += found
                    tracked.detail = f"{len(found)} overstated claim(s) in {len(remaining)}."
                except AIError as exc:
                    # The code pass stands on its own; the result says that the
                    # second one did not happen.
                    logger.warning("Model review unavailable: %s", exc.code)
                    model_reviewed = False
                    tracked.status = "failed"
                    tracked.detail = f"Only the code checks ran ({exc.code})."

        return CriticReport(approved=not issues, issues=issues, model_reviewed=model_reviewed)

    def _review_meaning(
        self, claims: list[Claim], facts: list[Fact], ledger: UsageLedger | None
    ) -> list[CriticIssue]:
        by_id = {f.id: f for f in facts}
        blocks = []
        for claim in claims:
            sources = "\n".join(f"    [{s}] {by_id[s].text}" for s in claim.source_ids)
            blocks.append(f"path: {claim.path}\nclaim: {claim.text}\nfacts:\n{sources}")

        review = self._provider.structured(
            system=load_prompt("critic", "review"),
            prompt="\n\n".join(blocks),
            schema=CriticReview,
            ledger=ledger,
            max_output_tokens=2048,
        )
        texts = {claim.path: claim.text for claim in claims}
        return [
            CriticIssue(
                path=item.path,
                text=texts[item.path],
                reason=item.reason or "The sources do not support this.",
                found_by=IssueSource.MODEL,
            )
            for item in review.unsupported
            if item.path in texts
        ]
