"""The match score: reproducible, explainable, and blind to identity."""

from __future__ import annotations

from datetime import date

import numpy as np
import pytest
from pydantic import ValidationError

from cvai.contracts.job import EducationLevel, StructuredJob
from cvai.resume.contracts import ContactInfo, EducationEntry, ExperienceEntry
from cvai.scoring.match import (
    MATCH_WEIGHTS,
    MAX_STUFFING_PENALTY,
    ScorableResume,
    SkillStatus,
    education_level_of,
    match_skills,
    score_match,
    verify_match,
    years_of_experience,
)
from cvai.scoring.skills import canonical_skill, count_mentions, known_skills_in, normalize_skill
from tests.test_cvai_resume_api import realistic_structure

TODAY = date(2026, 12, 1)

JOB = StructuredJob(
    title="Backend Engineer",
    required_skills=["Python", "Postgres", "Kafka"],
    preferred_skills=["Kubernetes", "Go"],
    responsibilities=["Build REST services", "Reduce latency"],
    min_years_experience=3,
    education_level=EducationLevel.BACHELOR,
    education_fields=["Computer Engineering"],
)


class FixedSimilarity:
    def __init__(self, value: float) -> None:
        self.value = value
        self.calls: list[tuple[list[str], list[str]]] = []

    def matrix(self, left: list[str], right: list[str]) -> np.ndarray:
        self.calls.append((left, right))
        return np.full((len(left), len(right)), self.value)


def scorable(**changes) -> ScorableResume:
    resume = realistic_structure()
    for name, value in changes.items():
        setattr(resume, name, value)
    return ScorableResume.from_structured(resume, as_of=TODAY)


def status_of(result, skill: str) -> SkillStatus:
    return next(s.status for s in result.skills if s.skill == skill)


class TestSkillNames:
    def test_c_family_languages_stay_distinct(self) -> None:
        assert len({canonical_skill(s) for s in ("C", "C++", "C#")}) == 3

    @pytest.mark.parametrize(
        ("left", "right"),
        [
            ("PostgreSQL", "postgres"),
            ("REST APIs", "RESTful API"),
            ("Makine Öğrenmesi", "machine learning"),
            ("İletişim", "communication"),
            ("Node.js", "NodeJS"),
            ("K8s", "Kubernetes"),
        ],
    )
    def test_synonyms_agree(self, left: str, right: str) -> None:
        assert canonical_skill(left) == canonical_skill(right)

    def test_ordinary_words_are_not_skills(self) -> None:
        text = normalize_skill("Planned the go to market work and the rest of the launch")
        assert count_mentions("Go", text) == 0
        assert count_mentions("REST", text) == 0

    def test_java_is_not_found_inside_javascript(self) -> None:
        assert count_mentions("Java", normalize_skill("Wrote JavaScript daily")) == 0

    def test_catalogued_skills_are_spotted_in_prose(self) -> None:
        assert known_skills_in("Docker ve Postgres ile çalıştım") == {"docker", "postgresql"}


class TestScore:
    def test_weights_sum_to_one(self) -> None:
        assert sum(MATCH_WEIGHTS.values()) == pytest.approx(1.0)

    def test_same_input_same_score_and_it_reconstructs(self) -> None:
        first, second = score_match(scorable(), JOB), score_match(scorable(), JOB)
        assert first == second
        assert verify_match(first)
        assert 0 < first.score < 100

    def test_skill_statuses(self) -> None:
        result = score_match(scorable(), JOB)
        assert status_of(result, "Postgres") is SkillStatus.MATCHED
        assert status_of(result, "Kafka") is SkillStatus.MISSING

    def test_an_unstated_dimension_is_left_out_not_scored_zero(self) -> None:
        result = score_match(scorable(), StructuredJob(required_skills=["Python"]))
        assert "experience_years" in result.not_stated
        assert sum(f.weight for f in result.factors) == pytest.approx(1.0)
        assert result.score >= 95

    def test_a_skill_in_both_lists_counts_once_as_required(self) -> None:
        job = StructuredJob(required_skills=["Python"], preferred_skills=["python"])
        assert [(s.skill, s.required) for s in match_skills(scorable(), job)] == [("Python", True)]

    def test_related_skills_earn_partial_credit(self) -> None:
        similar = FixedSimilarity(0.95)
        result = score_match(scorable(), JOB, similar)
        assert status_of(result, "Kafka") is SkillStatus.PARTIAL
        assert result.score > score_match(scorable(), JOB).score
        # Only what the cheap steps could not settle is compared.
        assert similar.calls[0][0] == ["Kafka", "Go"]

    def test_the_similarity_of_unrelated_skills_is_not_a_match(self) -> None:
        # 0.894 is what the live model returns for Java and JavaScript.
        result = score_match(scorable(), JOB, FixedSimilarity(0.894))
        assert status_of(result, "Kafka") is SkillStatus.MISSING


class TestStuffing:
    def test_repeating_a_term_lowers_the_score(self) -> None:
        honest = scorable()
        stuffed = honest.model_copy(update={"full_text": honest.full_text + " Python" * 60})
        before, after = score_match(honest, JOB), score_match(stuffed, JOB)
        assert after.stuffed_terms == ["Python"]
        assert after.score < before.score
        assert verify_match(after)

    def test_the_penalty_is_capped(self) -> None:
        honest = scorable()
        text = honest.full_text + " python postgres kafka kubernetes docker redis" * 60
        result = score_match(honest.model_copy(update={"full_text": text}), JOB)
        assert len(result.stuffed_terms) > 3
        assert result.penalty == MAX_STUFFING_PENALTY


class TestIdentityBlindness:
    @pytest.mark.parametrize(
        "contact",
        [
            ContactInfo(full_name="Ayşe Yılmaz", email="a@example.com", location="Van"),
            ContactInfo(full_name="John Smith", email="j@example.com", location="London"),
            ContactInfo(full_name="Python Kafka", email="p@example.com"),
        ],
    )
    def test_the_score_ignores_who_it_is(self, contact: ContactInfo) -> None:
        assert score_match(scorable(contact=contact), JOB) == score_match(scorable(), JOB)

    def test_a_name_inside_the_text_is_removed(self) -> None:
        result = ScorableResume.from_structured(
            realistic_structure(),
            raw_text="DENIZ KAYA\ndeniz.kaya@example.com\nPython developer",
            as_of=TODAY,
        )
        assert "kaya" not in result.full_text.lower()
        assert "Python" in result.full_text

    @pytest.mark.parametrize("field", ["full_name", "age", "gender", "address", "graduation_year"])
    def test_personal_fields_cannot_even_be_passed(self, field: str) -> None:
        with pytest.raises(ValidationError):
            ScorableResume(**{field: "x"})


class TestHistory:
    def test_overlapping_roles_count_once(self) -> None:
        resume = realistic_structure()
        resume.experience = [
            ExperienceEntry(start_date="Ocak 2020", end_date="Ocak 2022"),
            ExperienceEntry(start_date="01/2021", end_date="01/2023"),
        ]
        assert years_of_experience(resume, as_of=TODAY) == 3.0

    def test_an_ongoing_role_runs_to_today(self) -> None:
        resume = realistic_structure()
        resume.experience = [ExperienceEntry(start_date="Dec 2024", end_date="Halen")]
        assert years_of_experience(resume, as_of=TODAY) == 2.0

    def test_undated_roles_add_nothing(self) -> None:
        resume = realistic_structure()
        resume.experience = [ExperienceEntry(title="Intern")]
        assert years_of_experience(resume, as_of=TODAY) == 0.0

    @pytest.mark.parametrize(
        ("degree", "level"),
        [
            ("Yüksek Lisans", EducationLevel.MASTER),
            ("Ön Lisans", EducationLevel.ASSOCIATE),
            ("Lisans", EducationLevel.BACHELOR),
            ("BSc", EducationLevel.BACHELOR),
            ("Ph.D.", EducationLevel.DOCTORATE),
            ("Certificate", None),
        ],
    )
    def test_degree_names(self, degree: str, level: EducationLevel | None) -> None:
        assert education_level_of(degree) is level

    def test_a_lower_degree_scores_below_a_matching_one(self) -> None:
        lower = [EducationEntry(degree="Associate", field_of_study="Computer Engineering")]
        assert score_match(scorable(education=lower), JOB).score < score_match(scorable(), JOB).score
