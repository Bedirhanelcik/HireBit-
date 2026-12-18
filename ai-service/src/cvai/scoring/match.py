"""How well a resume fits one job.

Like `ats.py`, this is measurement and not opinion: no language model takes
part, and the total can be recomputed from the stored breakdown. The two scores
answer different questions. `ats.py` asks whether the document is well made;
this asks whether it fits a particular posting.

## What cannot influence the score

`ScorableResume` is the only input about the candidate. It has no field for a
name, age, gender, photo, address or graduation year, and the contact details
are removed from the free text it carries. A test scores the same resume under
different identities and expects the same number.

## Weights

Taken from the project plan. A dimension the posting says nothing about is left
out and the others are rescaled, because scoring it as zero would punish the
candidate for the employer's omission, and scoring it as full would inflate
every match. Calibration against labelled pairs is a later step.
"""

from __future__ import annotations

import math
import re
from collections.abc import Mapping
from dataclasses import asdict, dataclass, field, fields
from datetime import date
from enum import Enum
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from cvai.contracts.job import EducationLevel, Seniority, StructuredJob
from cvai.resume.contracts import StructuredResume
from cvai.scoring.ats import Factor
from cvai.scoring.skills import (
    SIMILARITY_THRESHOLD,
    Similarity,
    canonical_skill,
    count_mentions,
    normalize_skill,
)

#: v2: the experience factor reads the posting's level and also counts being
#: far above it; the keyword factor compares word stems, not whole words.
#: v3: languages and certificates count as skills (a candidate who lists
#: "İngilizce" under languages no longer misses an English requirement).
MATCH_VERSION = "match-v3"

MATCH_WEIGHTS: dict[str, float] = {
    "required_skills": 0.45,
    "preferred_skills": 0.15,
    "experience_years": 0.15,
    "education": 0.10,
    "keywords": 0.10,
    "format": 0.05,
}

#: A related skill is worth something, but not the skill itself.
SIMILAR_SKILL_CREDIT = 0.7

#: Keyword stuffing. A term may appear this often before it looks deliberate:
#: at least six times, or three per hundred words in a longer document.
_STUFFING_FLOOR = 6
_STUFFING_RATE = 0.03
_POINTS_PER_STUFFED_TERM = 5.0
MAX_STUFFING_PENALTY = 15.0


# --- input ------------------------------------------------------------------


class ScorableResume(BaseModel):
    """The part of a resume that may affect a match score."""

    model_config = ConfigDict(extra="forbid")

    skills: list[str] = Field(default_factory=list)
    #: Role titles, achievements and projects, without contact details.
    work_text: str = ""
    #: The whole document without contact details. Read only for length and
    #: repetition.
    full_text: str = ""
    experience_years: float = 0.0
    education_level: EducationLevel | None = None
    education_fields: list[str] = Field(default_factory=list)
    has_contact_method: bool = False
    has_experience_or_projects: bool = False

    @classmethod
    def from_structured(
        cls,
        resume: StructuredResume,
        *,
        raw_text: str | None = None,
        as_of: date | None = None,
    ) -> "ScorableResume":
        lines: list[str] = []
        for role in resume.experience:
            lines += [role.title or "", *role.bullets]
        for project in resume.projects:
            lines += [project.name or "", project.description or "", *project.bullets]
        work = _without_contact("\n".join(line for line in lines if line), resume)

        skills = [s.name.strip() for s in resume.skills if s.name and s.name.strip()]
        # Languages and certificates are skills a posting asks for too
        # ("İngilizce", "SMMM"); the level in brackets is not part of the name.
        skills += [
            name
            for value in [*resume.languages, *(c.name for c in resume.certifications)]
            if value and (name := re.sub(r"\s*[(\[].*$", "", value).strip())
        ]
        if raw_text:
            full = _without_contact(raw_text, resume)
        else:
            summary = _without_contact(resume.summary or "", resume)
            full = "\n".join([summary, work, ", ".join(skills)])

        levels = [lv for e in resume.education if (lv := education_level_of(e.degree))]
        return cls(
            skills=skills,
            work_text=work,
            full_text=full,
            experience_years=years_of_experience(resume, as_of=as_of),
            education_level=max(levels, key=lambda lv: lv.rank) if levels else None,
            education_fields=[e.field_of_study for e in resume.education if e.field_of_study],
            has_contact_method=bool(resume.contact.email or resume.contact.phone),
            has_experience_or_projects=bool(resume.experience or resume.projects),
        )


def _without_contact(text: str, resume: StructuredResume) -> str:
    contact = resume.contact
    parts = [
        value
        for value in (
            contact.full_name,
            contact.email,
            contact.phone,
            contact.location,
            contact.linkedin_url,
            contact.github_url,
            contact.website_url,
        )
        if value
    ]
    for part in sorted(parts, key=len, reverse=True):
        text = re.sub(rf"(?<!\w){re.escape(part)}(?!\w)", " ", text, flags=re.IGNORECASE)
    return text


_DEGREES: tuple[tuple[EducationLevel, str], ...] = (
    (EducationLevel.DOCTORATE, r"\b(phd|ph\.d|doctor\w*|doktora)\b"),
    (EducationLevel.MASTER, r"\b(master\w*|msc|m\.sc|mba|yuksek lisan\w*)\b"),
    (EducationLevel.ASSOCIATE, r"\b(associate\w*|on ?lisan\w*|myo)\b"),
    (EducationLevel.BACHELOR, r"\b(bachelor\w*|bsc|b\.sc|beng|undergraduate|lisan\w*)\b"),
    (EducationLevel.HIGH_SCHOOL, r"\b(high school|lise\w*)\b"),
)


def education_level_of(degree: str | None) -> EducationLevel | None:
    """Level named by a degree string, in Turkish or English.

    Order matters: "yüksek lisans" and "ön lisans" both contain "lisans".
    """
    text = normalize_skill(degree or "")
    for level, pattern in _DEGREES:
        if re.search(pattern, text):
            return level
    return None


_MONTH_NAMES = (
    "jan january oca ocak",
    "feb february sub subat",
    "mar march mart",
    "apr april nis nisan",
    "may mayis",
    "jun june haz haziran",
    "jul july tem temmuz",
    "aug august agu agustos",
    "sep sept september eyl eylul",
    "oct october eki ekim",
    "nov november kas kasim",
    "dec december ara aralik",
)
_MONTHS = {
    normalize_skill(name): number
    for number, names in enumerate(_MONTH_NAMES, start=1)
    for name in names.split()
}
_ONGOING = re.compile(r"\b(present|current|now|today|halen|devam\w*|gunumuz|bugun|suan)\b")


def _month_index(text: str | None) -> int | None:
    """Months since year zero, or None when no year is stated."""
    folded = normalize_skill(text or "")
    year = re.search(r"\b(19|20)\d{2}\b", folded)
    if not year:
        return None
    month = next((_MONTHS[w] for w in re.findall(r"[a-z]+", folded) if w in _MONTHS), None)
    if month is None:
        numeric = re.search(r"\b(0?[1-9]|1[0-2])[./](?:19|20)\d{2}\b", folded)
        month = int(numeric.group(1)) if numeric else 1
    return int(year.group(0)) * 12 + month - 1


def years_of_experience(resume: StructuredResume, *, as_of: date | None = None) -> float:
    """Time covered by the listed roles. Overlapping jobs count once."""
    today = as_of or date.today()
    now = today.year * 12 + today.month - 1

    spans: list[tuple[int, int]] = []
    for role in resume.experience:
        start = _month_index(role.start_date)
        if start is None:
            continue
        ongoing = role.is_current or bool(_ONGOING.search(normalize_skill(role.end_date or "")))
        end = now if ongoing else _month_index(role.end_date)
        if end is not None and end >= start:
            spans.append((start, min(end, now)))

    months, covered_to = 0, 0
    for start, end in sorted(spans):
        start = max(start, covered_to)
        if end > start:
            months += end - start
            covered_to = end
    return round(months / 12, 1)


# --- output -----------------------------------------------------------------


class SkillStatus(str, Enum):
    MATCHED = "matched"
    PARTIAL = "partial"
    MISSING = "missing"


_CREDIT = {
    SkillStatus.MATCHED: 1.0,
    SkillStatus.PARTIAL: SIMILAR_SKILL_CREDIT,
    SkillStatus.MISSING: 0.0,
}


@dataclass(frozen=True)
class SkillMatch:
    skill: str
    required: bool
    status: SkillStatus
    #: "listed", "mentioned", "esco" or "similar"; null when missing.
    matched_by: str | None = None
    #: The candidate's own wording, when it differs from the posting's.
    resume_term: str | None = None
    similarity: float | None = None


@dataclass(frozen=True)
class MatchScore:
    score: int
    scoring_version: str
    factors: list[Factor]
    skills: list[SkillMatch]
    #: Points taken off for repeating terms unnaturally often.
    penalty: float = 0.0
    stuffed_terms: list[str] = field(default_factory=list)
    #: Plan dimensions the posting did not mention, so they were left out.
    not_stated: list[str] = field(default_factory=list)
    #: False when synonyms could only be matched from the fixed list.
    similarity_used: bool = False
    #: False when the ESCO taxonomy was not consulted.
    esco_used: bool = False

    @classmethod
    def from_dict(cls, data: Mapping[str, Any]) -> "MatchScore":
        values = {f.name: data[f.name] for f in fields(cls)}
        values["factors"] = [Factor(**f) for f in data["factors"]]
        values["skills"] = [
            SkillMatch(**{**s, "status": SkillStatus(s["status"])}) for s in data["skills"]
        ]
        return cls(**values)

    def as_dict(self) -> dict[str, object]:
        data = asdict(self)
        for skill in data["skills"]:
            skill["status"] = skill["status"].value
        return data


# --- measurement ------------------------------------------------------------


def match_skills(
    resume: ScorableResume,
    job: StructuredJob,
    similarity: Similarity | None = None,
    concepts: Mapping[str, str] | None = None,
) -> list[SkillMatch]:
    """`concepts` maps a normalised skill name to its ESCO identifier. Two names
    with one identifier are the same skill."""
    concepts = concepts or {}
    wanted: list[tuple[str, bool]] = []
    seen: set[str] = set()
    # Required first, so a skill listed in both places counts as required.
    for names, required in ((job.required_skills, True), (job.preferred_skills, False)):
        for name in names:
            key = canonical_skill(name)
            if key and key not in seen:
                seen.add(key)
                wanted.append((name.strip(), required))

    listed = {canonical_skill(s) for s in resume.skills}
    prose = normalize_skill(resume.work_text)
    listed_concepts = {
        concept: s for s in resume.skills if (concept := concepts.get(normalize_skill(s)))
    }

    results: dict[str, SkillMatch] = {}
    unsettled: list[tuple[str, bool]] = []
    for name, required in wanted:
        if canonical_skill(name) in listed:
            results[name] = SkillMatch(name, required, SkillStatus.MATCHED, "listed")
        elif (concept := concepts.get(normalize_skill(name))) in listed_concepts:
            results[name] = SkillMatch(
                name, required, SkillStatus.MATCHED, "esco", listed_concepts[concept]
            )
        elif count_mentions(name, prose):
            results[name] = SkillMatch(name, required, SkillStatus.MATCHED, "mentioned")
        else:
            unsettled.append((name, required))
            results[name] = SkillMatch(name, required, SkillStatus.MISSING)

    if similarity is not None and unsettled and resume.skills:
        scores = similarity.matrix([name for name, _ in unsettled], resume.skills)
        for row, (name, required) in zip(scores, unsettled):
            best = int(row.argmax())
            value = float(row[best])
            if value >= SIMILARITY_THRESHOLD:
                results[name] = SkillMatch(
                    name,
                    required,
                    SkillStatus.PARTIAL,
                    "similar",
                    resume.skills[best],
                    round(value, 3),
                )

    return [results[name] for name, _ in wanted]


#: A measured dimension: 0..1 and one sentence. None means the posting does not
#: mention it.
Measure = tuple[float, str] | None


def _coverage(matches: list[SkillMatch], label: str) -> Measure:
    if not matches:
        return None
    full = sum(m.status is SkillStatus.MATCHED for m in matches)
    partial = sum(m.status is SkillStatus.PARTIAL for m in matches)
    detail = f"{full} of {len(matches)} {label} skills found"
    detail += f", {partial} related." if partial else "."
    return sum(_CREDIT[m.status] for m in matches) / len(matches), detail


#: Usual years of experience per level: (least, most). None means no ceiling.
LEVEL_YEARS: dict[Seniority, tuple[float, float | None]] = {
    Seniority.INTERN: (0, 1),
    Seniority.JUNIOR: (0, 2),
    Seniority.MID: (2, 6),
    Seniority.SENIOR: (5, None),
    Seniority.LEAD: (7, None),
}
#: Credit lost per year above a level's ceiling, and the least that remains.
#: An intern post is a poor match for someone with years of work behind them,
#: and recruiters screen such applications out, so a fit must show it.
OVER_RATE = 0.3
OVER_FLOOR = 0.2


def _experience(resume: ScorableResume, job: StructuredJob) -> Measure:
    least, most = LEVEL_YEARS.get(job.seniority, (0, None)) if job.seniority else (0, None)
    needed = job.min_years_experience if job.min_years_experience else least
    if not needed and most is None:
        return None
    years = resume.experience_years
    value = min(1.0, years / needed) if needed else 1.0
    detail = f"{years:g} years listed, {needed:g} asked for." if needed else f"{years:g} years listed."
    if most is not None and years > most:
        value *= max(OVER_FLOOR, 1 - OVER_RATE * (years - most))
        detail = f"{years:g} years listed; well above a {job.seniority.value} role."
    return value, detail


def _education(resume: ScorableResume, job: StructuredJob) -> Measure:
    #: (share of this dimension, 0..1, sentence)
    parts: list[tuple[float, float, str]] = []
    if job.education_level is not None:
        if resume.education_level is None:
            parts.append((0.7, 0.0, "No degree level stated."))
        else:
            gap = job.education_level.rank - resume.education_level.rank
            value = 1.0 if gap <= 0 else 0.5 if gap == 1 else 0.0
            parts.append((0.7, value, "Level met." if gap <= 0 else "Level below the request."))
    fields = [f for name in job.education_fields if (f := normalize_skill(name))]
    if fields:
        have = " | ".join(normalize_skill(f) for f in resume.education_fields)
        hit = any(f in have for f in fields)
        parts.append((0.3, float(hit), "Field matches." if hit else "Field differs."))
    if not parts:
        return None
    share = sum(weight for weight, _, _ in parts)
    value = sum(weight * value for weight, value, _ in parts) / share
    return value, " ".join(sentence for _, _, sentence in parts)


_STOPWORDS = set(
    "with from this that will your have their they about into them than then also such "
    "veya icin olan olarak gibi daha sonra kadar uzere tum bizim".split()
)


def _words(text: str) -> set[str]:
    return {
        word
        for word in re.findall(r"[a-z0-9+#.]+", normalize_skill(text))
        if len(word) > 3 and word not in _STOPWORDS
    }


def _stems(words: set[str]) -> set[str]:
    # Turkish adds suffixes ("geliştirme", "geliştirici", "geliştirdim"); the
    # first five letters are what the forms of a word share.
    return {word[:5] for word in words}


def _keywords(resume: ScorableResume, job: StructuredJob) -> Measure:
    """Overlap with how the posting describes the work itself, by word stem."""
    wanted = _stems(_words(" ".join([job.title or "", *job.responsibilities])))
    if not wanted:
        return None
    have = _stems(_words(f"{resume.work_text} {' '.join(resume.skills)}"))
    hits = len(wanted & have)
    # Nobody repeats a posting word for word; half of it is a full match.
    return min(1.0, hits / (len(wanted) * 0.5)), f"{hits} of {len(wanted)} role terms appear."


def _format(resume: ScorableResume) -> Measure:
    words = len(resume.full_text.split())
    checks = {
        "contact details": resume.has_contact_method,
        "experience or projects": resume.has_experience_or_projects,
        "education": resume.education_level is not None or bool(resume.education_fields),
        "skills": bool(resume.skills),
        "length": 150 <= words <= 1000,
    }
    failed = [name for name, ok in checks.items() if not ok]
    detail = f"Needs attention: {', '.join(failed)}." if failed else "All basics in place."
    return (len(checks) - len(failed)) / len(checks), detail


def _stuffed_terms(resume: ScorableResume, job: StructuredJob) -> list[str]:
    text = normalize_skill(resume.full_text)
    limit = max(_STUFFING_FLOOR, math.ceil(len(text.split()) * _STUFFING_RATE))
    names = {
        canonical_skill(name): name
        for name in (*job.required_skills, *job.preferred_skills, *resume.skills)
    }
    return sorted(name for key, name in names.items() if key and count_mentions(name, text) > limit)


_LABELS = {
    "required_skills": "Required skills",
    "preferred_skills": "Preferred skills",
    "experience_years": "Experience",
    "education": "Education",
    "keywords": "Role keywords",
    "format": "Format",
}


def score_match(
    resume: ScorableResume,
    job: StructuredJob,
    similarity: Similarity | None = None,
    concepts: Mapping[str, str] | None = None,
) -> MatchScore:
    """Score one resume against one job. Same input, same number."""
    skills = match_skills(resume, job, similarity, concepts)

    measured: dict[str, Measure] = {
        "required_skills": _coverage([s for s in skills if s.required], "required"),
        "preferred_skills": _coverage([s for s in skills if not s.required], "preferred"),
        "experience_years": _experience(resume, job),
        "education": _education(resume, job),
        "keywords": _keywords(resume, job),
        "format": _format(resume),
    }
    stated = {key: value for key, value in measured.items() if value is not None}
    total_weight = sum(MATCH_WEIGHTS[key] for key in stated)

    factors = []
    for key, (raw, detail) in stated.items():
        weight = MATCH_WEIGHTS[key] / total_weight
        factors.append(Factor(key, _LABELS[key], weight, raw, weight * raw * 100, detail))

    stuffed = _stuffed_terms(resume, job)
    penalty = min(MAX_STUFFING_PENALTY, _POINTS_PER_STUFFED_TERM * len(stuffed))

    return MatchScore(
        score=_total(factors, penalty),
        scoring_version=MATCH_VERSION,
        factors=factors,
        skills=skills,
        penalty=penalty,
        stuffed_terms=stuffed,
        not_stated=[key for key in MATCH_WEIGHTS if key not in stated],
        similarity_used=similarity is not None,
        esco_used=concepts is not None,
    )


def _total(factors: list[Factor], penalty: float) -> int:
    return max(0, min(100, round(sum(f.weighted_points for f in factors) - penalty)))


def verify_match(result: MatchScore) -> bool:
    """The total still follows from its own breakdown."""
    return _total(result.factors, result.penalty) == result.score
