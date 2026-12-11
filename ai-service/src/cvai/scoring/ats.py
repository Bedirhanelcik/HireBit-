"""ATS-oriented resume scoring.

The score is NOT produced by a language model. It is the weighted sum of seven
factors, each computed by a pure function of the structured resume, and the
factors are stored alongside it. `verify_score` recomputes the total from the
stored factors, so any row in `resume_analyses` can be checked against its own
breakdown at any time.

That property is the whole design. A model asked for "an ATS score" returns a
plausible number that cannot be reproduced, cannot be explained beyond
restating itself, and drifts between runs on identical input. A reader of this
product can instead be shown exactly which factor cost them what.

## Scope of the claim

This is an ATS-ORIENTED analysis: it measures properties that applicant
tracking systems and the humans reading their output are known to care about --
parseable structure, explicit skills, quantified achievements, consistent
dates. No commercial ATS has been tested against, and nothing here should be
described as compatibility with a named vendor.

## Weights

Seven factors summing to 1.0. The weighting is a judgement, documented per
factor, not a tuned result -- there is no labelled corpus here to tune against,
and inventing one would be worse than stating the reasoning.
"""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass

from cvai.resume.contracts import StructuredResume

#: Bump when weights or factor definitions change. Stored on every row so an
#: older analysis stays interpretable instead of being silently compared
#: against a different formula.
SCORING_VERSION = "ats-v1"


@dataclass(frozen=True)
class Factor:
    key: str
    label: str
    weight: float
    #: 0..1, how well this dimension scored.
    raw_score: float
    #: weight * raw_score * 100. Summing these and rounding gives the total.
    weighted_points: float
    #: One sentence the UI shows under the factor. States what was measured,
    #: never advice -- advice is the Career Agent's job.
    detail: str

    def as_dict(self) -> dict[str, object]:
        return asdict(self)


@dataclass(frozen=True)
class AtsScore:
    score: int
    scoring_version: str
    factors: list[Factor]

    def as_dict(self) -> dict[str, object]:
        return {
            "score": self.score,
            "scoring_version": self.scoring_version,
            "factors": [f.as_dict() for f in self.factors],
        }


# --- measurement helpers ----------------------------------------------------

#: A quantified achievement names a number: a count, a percentage, a currency
#: amount, a multiple, or a duration. This is the single most repeated piece of
#: resume advice in the field, and it is mechanically checkable.
_QUANTITY_RE = re.compile(
    r"""
    (?:
        \d+\s*%                         # 40%
      | [$€£₺]\s?\d                     # $40k
      | \b\d+(?:[.,]\d+)?\s?[kKmMbB]\b  # 40k, 1.2M
      | \b\d+\s*x\b                     # 3x
      | \b\d{1,3}(?:[.,]\d{3})+\b       # 1,200,000
      | \b\d+\s*(?:users?|customers?|requests?|hours?|days?|weeks?|months?|years?
                 |records?|tests?|services?|teams?|people|engineers?|clients?)\b
      | \b(?:reduced|increased|improved|cut|grew|saved|raised|lowered)\b[^.]{0,40}?\d
      # Turkish: the sign comes first, units take suffixes, the verb comes last.
      # A bare year ("2021 yılında") is a date and not a result.
      | %\s*\d
      | \byüzde\s+\d
      | \b(?!(?:19|20)\d{2}\b)\d+\s*(?:
            (?:kullanıcı|müşteri|istek|isteğ|saat|gün|hafta|yıl|kayıt|kayd|test|servis
               |ekip|ekib|kişi|mühendis|proje|sipariş)\w*
            | ay(?:da|lık)?\b )
      | \b(?!(?:19|20)\d{2}\b)\d+[^.]{0,40}?\b(?:azalt|art[ıt]|düşür|yükselt|kısalt|hızlandır)\w*
    )
    """,
    re.IGNORECASE | re.VERBOSE,
)

#: Openers that describe duties rather than outcomes. Their presence is not
#: fatal, but a resume made entirely of them has no achievements in it.
_WEAK_OPENERS = (
    "responsible for",
    "worked on",
    "helped with",
    "assisted with",
    "participated in",
    "involved in",
    "duties included",
    "tasked with",
)

_YEAR_RE = re.compile(r"\b(19|20)\d{2}\b")


def _clamp(value: float) -> float:
    return max(0.0, min(1.0, value))


def _normalize_term(term: str) -> str:
    """Fold a skill name to a comparable form.

    Exact substring matching is too literal to be useful here: it misses
    "PostgreSQL" against "Postgres", and "REST APIs" against "REST API". That
    is the same weakness the retrieval layer documents for BM25, and the fix is
    the same in spirit -- compare normalised tokens rather than raw strings.
    """
    folded = re.sub(r"[^a-z0-9]+", " ", term.lower()).strip()
    # Drop a trailing plural so "APIs" and "API" agree.
    return re.sub(r"\b(\w{3,})s\b", r"\1", folded)


def _is_corroborated(skill, body: str) -> bool:
    """Is this skill supported by something other than being listed?

    Two ways count, and the first is the direct one: `evidence` is the phrase
    the extractor drew the skill from, so a non-empty evidence field IS the
    corroboration. The earlier version ignored it and looked only for the
    skill's literal name in the bullets, which scored a well-evidenced resume
    at zero.
    """
    if skill.evidence and skill.evidence.strip():
        return True

    name = _normalize_term(skill.name)
    if not name:
        return False

    normalized_body = _normalize_term(body)
    # Match on word boundaries so "go" does not match "going".
    return re.search(rf"\b{re.escape(name)}\b", normalized_body) is not None


def _ratio_to_target(count: int, target: int) -> float:
    """Linear credit up to a target, then full marks.

    Used where more is better only up to a point: twelve listed skills is not
    twice as good as six, and rewarding it would push the score toward keyword
    stuffing.
    """
    if target <= 0:
        return 1.0
    return _clamp(count / target)


# --- factors ----------------------------------------------------------------


def _section_completeness(resume: StructuredResume) -> Factor:
    """Can an automated reader find the sections it looks for?

    Weighted highest alongside achievements because a missing section is the
    most common reason a resume parses badly: no contact block means no way to
    reach the candidate, and no skills section means keyword matching has
    nothing to work with.
    """
    checks = {
        "a name": bool(resume.contact.full_name),
        "a contact method": bool(resume.contact.email or resume.contact.phone),
        "a summary": bool(resume.summary and resume.summary.strip()),
        "work experience": bool(resume.experience),
        "education": bool(resume.education),
        "a skills section": bool(resume.skills),
    }
    present = sum(1 for ok in checks.values() if ok)
    missing = [name for name, ok in checks.items() if not ok]

    detail = (
        f"{present} of {len(checks)} expected sections found."
        if not missing
        else f"{present} of {len(checks)} expected sections found; missing {', '.join(missing)}."
    )

    return Factor(
        key="section_completeness",
        label="Section completeness",
        weight=0.18,
        raw_score=present / len(checks),
        weighted_points=0.18 * (present / len(checks)) * 100,
        detail=detail,
    )


def _achievement_quality(resume: StructuredResume) -> Factor:
    """What share of achievement lines name a measurable result?

    Full marks are deliberately NOT set at 100% of bullets: not every true
    statement about a job is quantifiable, and demanding it encourages invented
    numbers. The target is 60% of bullets quantified.
    """
    bullets = resume.all_bullets()
    if not bullets:
        return Factor(
            key="achievement_quality",
            label="Achievement quality",
            weight=0.18,
            raw_score=0.0,
            weighted_points=0.0,
            detail="No achievement lines found under any role.",
        )

    quantified = sum(1 for b in bullets if _QUANTITY_RE.search(b))
    weak = sum(1 for b in bullets if b.strip().lower().startswith(_WEAK_OPENERS))

    share = quantified / len(bullets)
    raw = _clamp(share / 0.60)

    # A resume whose lines are mostly duty descriptions loses a little even if
    # some carry numbers -- the two problems compound in practice.
    if weak / len(bullets) > 0.5:
        raw = _clamp(raw - 0.15)

    detail = (
        f"{quantified} of {len(bullets)} achievement lines name a measurable result"
        f"{f'; {weak} open with duty phrasing' if weak else ''}."
    )

    return Factor(
        key="achievement_quality",
        label="Achievement quality",
        weight=0.18,
        raw_score=raw,
        weighted_points=0.18 * raw * 100,
        detail=detail,
    )


def _skill_coverage(resume: StructuredResume) -> Factor:
    """Are there enough explicit, distinct skills to match against?

    Target is 10 distinct skills. Beyond that the curve flattens: a list of
    forty keywords is a worse document, not a better one, and rewarding length
    here would reward stuffing.
    """
    distinct = {s.name.strip().lower() for s in resume.skills if s.name and s.name.strip()}
    count = len(distinct)
    raw = _ratio_to_target(count, 10)

    with_evidence = sum(1 for s in resume.skills if s.evidence and s.evidence.strip())
    if count and with_evidence / max(1, len(resume.skills)) < 0.3:
        # Skills asserted in a list but never demonstrated in the body are
        # weaker evidence, so cap this factor short of full marks.
        raw = min(raw, 0.85)

    return Factor(
        key="skill_coverage",
        label="Skill coverage",
        weight=0.16,
        raw_score=raw,
        weighted_points=0.16 * raw * 100,
        detail=(
            f"{count} distinct skills listed"
            f"{f', {with_evidence} supported by a phrase in the body' if resume.skills else ''}."
        ),
    )


def _experience_depth(resume: StructuredResume) -> Factor:
    """How much relevant history is on the page?

    Measured by role count rather than years, because years parsed from free
    text are unreliable and overlapping roles double-count. Three roles is the
    target; an entry with no bullets contributes less, since an unexplained
    role tells a reader almost nothing.
    """
    roles = len(resume.experience)
    described = sum(1 for e in resume.experience if e.bullets)

    if roles == 0:
        return Factor(
            key="experience_depth",
            label="Experience depth",
            weight=0.14,
            raw_score=0.0,
            weighted_points=0.0,
            detail="No work experience entries found.",
        )

    raw = 0.7 * _ratio_to_target(roles, 3) + 0.3 * (described / roles)

    return Factor(
        key="experience_depth",
        label="Experience depth",
        weight=0.14,
        raw_score=_clamp(raw),
        weighted_points=0.14 * _clamp(raw) * 100,
        detail=f"{roles} role(s) listed, {described} with achievement lines.",
    )


def _readability(resume: StructuredResume) -> Factor:
    """Are the lines a readable length?

    Bullets between 40 and 240 characters score well. Below that they carry no
    information; above it they are paragraphs, which both parsers and skimming
    readers handle badly.
    """
    bullets = resume.all_bullets()
    if not bullets:
        return Factor(
            key="readability",
            label="Readability",
            weight=0.12,
            raw_score=0.0,
            weighted_points=0.0,
            detail="No lines to assess.",
        )

    in_range = sum(1 for b in bullets if 40 <= len(b.strip()) <= 240)
    too_long = sum(1 for b in bullets if len(b.strip()) > 240)
    raw = in_range / len(bullets)

    detail = f"{in_range} of {len(bullets)} lines are a comfortable length"
    detail += f"; {too_long} run past 240 characters." if too_long else "."

    return Factor(
        key="readability",
        label="Readability",
        weight=0.12,
        raw_score=raw,
        weighted_points=0.12 * raw * 100,
        detail=detail,
    )


def _keyword_alignment(resume: StructuredResume, job_skills: list[str] | None) -> Factor:
    """Overlap with the role's stated requirements.

    When no job is supplied this measures something weaker but still real --
    whether skills appear in the body text and not only in a list -- and the
    detail says so, rather than reporting an alignment figure against nothing.
    """
    if job_skills:
        # Normalised on both sides, for the same reason as corroboration above:
        # a requirement written "REST APIs" must match a resume saying
        # "REST API", or the gap list fills up with false misses.
        wanted = {_normalize_term(s) for s in job_skills if s and s.strip()}
        wanted.discard("")
        have = {_normalize_term(s.name) for s in resume.skills if s.name}
        if not wanted:
            raw, detail = 0.0, "The role lists no extractable requirements."
        else:
            hit = wanted & have
            raw = len(hit) / len(wanted)
            detail = f"{len(hit)} of {len(wanted)} role requirements appear in the resume."
    else:
        named = [s for s in resume.skills if s.name and s.name.strip()]
        if not named:
            raw, detail = 0.0, "No skills listed, so there is nothing to corroborate."
        else:
            body = " ".join(resume.all_bullets())
            grounded = sum(1 for s in named if _is_corroborated(s, body))
            raw = grounded / len(named)
            detail = (
                f"No specific role given, so this measures corroboration: "
                f"{grounded} of {len(named)} listed skills are backed by a phrase "
                f"in the resume body."
            )

    return Factor(
        key="keyword_alignment",
        label="Keyword alignment",
        weight=0.12,
        raw_score=_clamp(raw),
        weighted_points=0.12 * _clamp(raw) * 100,
        detail=detail,
    )


def _structure_consistency(resume: StructuredResume) -> Factor:
    """Are dates present and parseable on the history?

    An entry with no recognisable year is the classic parsing failure: the
    reader cannot order the history or tell how recent anything is.
    """
    entries = list(resume.experience) + list(resume.education)
    if not entries:
        return Factor(
            key="structure_consistency",
            label="Structure consistency",
            weight=0.10,
            raw_score=0.0,
            weighted_points=0.0,
            detail="No dated entries found.",
        )

    def has_year(entry) -> bool:
        joined = f"{getattr(entry, 'start_date', '') or ''} {getattr(entry, 'end_date', '') or ''}"
        if getattr(entry, "is_current", False) and _YEAR_RE.search(joined):
            return True
        return bool(_YEAR_RE.search(joined))

    dated = sum(1 for e in entries if has_year(e))
    raw = dated / len(entries)

    return Factor(
        key="structure_consistency",
        label="Structure consistency",
        weight=0.10,
        raw_score=raw,
        weighted_points=0.10 * raw * 100,
        detail=f"{dated} of {len(entries)} dated entries carry a recognisable year.",
    )


FACTOR_WEIGHTS: dict[str, float] = {
    "section_completeness": 0.18,
    "achievement_quality": 0.18,
    "skill_coverage": 0.16,
    "experience_depth": 0.14,
    "readability": 0.12,
    "keyword_alignment": 0.12,
    "structure_consistency": 0.10,
}


def score_resume(
    resume: StructuredResume,
    *,
    job_skills: list[str] | None = None,
) -> AtsScore:
    """Compute the ATS-oriented score and its breakdown.

    Deterministic: the same structured resume always produces the same number,
    which is what makes a before/after comparison meaningful.
    """
    factors = [
        _section_completeness(resume),
        _achievement_quality(resume),
        _skill_coverage(resume),
        _experience_depth(resume),
        _readability(resume),
        _keyword_alignment(resume, job_skills),
        _structure_consistency(resume),
    ]

    total = round(sum(f.weighted_points for f in factors))
    return AtsScore(score=max(0, min(100, total)), scoring_version=SCORING_VERSION, factors=factors)


def verify_score(score: int, factors: list[dict] | list[Factor]) -> bool:
    """Recompute the total from the stored factors.

    Called before every write, and asserted in the test suite. If this ever
    returns False, the stored number did not come from the stored breakdown --
    which would make the whole explanation a decoration, so it is treated as a
    hard failure rather than a warning.
    """
    points = []
    for factor in factors:
        value = factor["weighted_points"] if isinstance(factor, dict) else factor.weighted_points
        points.append(float(value))
    return round(sum(points)) == score
