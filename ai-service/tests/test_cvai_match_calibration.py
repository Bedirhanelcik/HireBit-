"""match-v2: the posting's level and stem-based keywords."""

from __future__ import annotations

import pytest

from cvai.contracts.job import Seniority, StructuredJob
from cvai.scoring.match import MATCH_VERSION, ScorableResume, score_match


def resume(years: float) -> ScorableResume:
    return ScorableResume(
        skills=["Python", "Git"],
        work_text="Backend servisleri geliştirdim. API tasarımı yaptım.",
        full_text="x " * 300,
        experience_years=years,
        has_contact_method=True,
        has_experience_or_projects=True,
    )


def job(level: Seniority | None, years: float | None = None) -> StructuredJob:
    return StructuredJob(
        title="Backend Geliştirici",
        required_skills=["Python", "Git"],
        responsibilities=["Servis geliştirme", "API tasarımı"],
        min_years_experience=years,
        seniority=level,
    )


def experience(result) -> float:
    return next(f.raw_score for f in result.factors if f.key == "experience_years")


def test_version_is_bumped() -> None:
    assert MATCH_VERSION == "match-v3"


def test_an_experienced_candidate_fits_an_intern_post_less() -> None:
    assert score_match(resume(3), job(Seniority.INTERN)).score < score_match(resume(0.5), job(Seniority.INTERN)).score
    assert experience(score_match(resume(3), job(Seniority.INTERN))) == pytest.approx(0.4)


def test_the_right_level_beats_the_intern_post_for_three_years() -> None:
    assert score_match(resume(3), job(Seniority.MID)).score > score_match(resume(3), job(Seniority.INTERN)).score


@pytest.mark.parametrize("years", [6, 12, 25])
def test_senior_roles_have_no_ceiling(years: float) -> None:
    assert experience(score_match(resume(years), job(Seniority.SENIOR))) == 1.0


def test_overqualification_never_drops_below_the_floor() -> None:
    assert experience(score_match(resume(20), job(Seniority.INTERN))) == pytest.approx(0.2)


def test_no_level_and_no_years_leaves_the_factor_out() -> None:
    assert "experience_years" in score_match(resume(3), job(None)).not_stated


def test_keywords_match_turkish_word_forms() -> None:
    keywords = next(f for f in score_match(resume(3), job(Seniority.MID)).factors if f.key == "keywords")
    # "geliştirdim" ~ "Geliştirici"/"geliştirme", "tasarımı" ~ "tasarımı".
    assert keywords.raw_score == 1.0


def test_a_listed_language_meets_a_language_requirement() -> None:
    from cvai.resume.contracts import StructuredResume
    from cvai.scoring.match import ScorableResume

    scorable = ScorableResume.from_structured(StructuredResume(languages=["İngilizce (B2)"]))
    assert "İngilizce" in scorable.skills
