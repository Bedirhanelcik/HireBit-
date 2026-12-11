"""ATS scoring.

The central claim under test is reconstructability: the number is the sum of
the stored factors, every time, for every input. If that ever stops holding,
the explanation shown to a user is decoration.
"""

from __future__ import annotations

import pytest

from intencareer_ai.resume.contracts import (
    ContactInfo,
    EducationEntry,
    ExperienceEntry,
    ProjectEntry,
    SkillMention,
    StructuredResume,
)
from intencareer_ai.scoring.ats import (
    FACTOR_WEIGHTS,
    SCORING_VERSION,
    score_resume,
    verify_score,
)


def strong_resume() -> StructuredResume:
    return StructuredResume(
        contact=ContactInfo(
            full_name="Alex Morgan",
            email="alex@example.com",
            phone="+90 555 000 0000",
            location="Istanbul",
        ),
        summary="Backend engineer focused on Postgres-heavy systems and API reliability.",
        experience=[
            ExperienceEntry(
                title="Senior Backend Engineer",
                company="Northwind",
                start_date="2022",
                end_date="Present",
                is_current=True,
                bullets=[
                    "Cut p99 checkout latency by 43% by replacing a synchronous call with a queue.",
                    "Migrated 1,200,000 records to Postgres with zero downtime over a weekend.",
                    "Reduced on-call pages by 60% after adding structured tracing to three services.",
                ],
            ),
            ExperienceEntry(
                title="Backend Engineer",
                company="Dataworks",
                start_date="2020",
                end_date="2022",
                bullets=[
                    "Built a REST API serving 40k requests per minute at peak load.",
                    "Introduced contract tests that caught 12 breaking changes before release.",
                ],
            ),
            ExperienceEntry(
                title="Junior Developer",
                company="Startup Co",
                start_date="2019",
                end_date="2020",
                bullets=["Shipped an internal dashboard used by 30 people every day."],
            ),
        ],
        education=[
            EducationEntry(
                institution="Example University",
                degree="BSc",
                field_of_study="Computer Engineering",
                start_date="2015",
                end_date="2019",
            )
        ],
        skills=[
            SkillMention(name="Python", evidence="Built a REST API serving 40k requests"),
            SkillMention(name="PostgreSQL", evidence="Migrated 1,200,000 records to Postgres"),
            SkillMention(name="Docker", evidence="containerised three services"),
            SkillMention(name="Kubernetes", evidence="ran workloads on EKS"),
            SkillMention(name="REST APIs", evidence="Built a REST API"),
            SkillMention(name="Redis", evidence="cached hot keys in Redis"),
            SkillMention(name="CI/CD", evidence="contract tests in the pipeline"),
            SkillMention(name="Observability", evidence="adding structured tracing"),
            SkillMention(name="Git", evidence="reviewed pull requests"),
            SkillMention(name="Testing", evidence="Introduced contract tests"),
        ],
    )


def weak_resume() -> StructuredResume:
    return StructuredResume(
        contact=ContactInfo(full_name="Sam Lee"),
        experience=[
            ExperienceEntry(
                title="Developer",
                company="Somewhere",
                bullets=[
                    "Responsible for working on the backend.",
                    "Helped with various tasks.",
                ],
            )
        ],
        skills=[SkillMention(name="Java")],
    )


class TestReconstructability:
    def test_score_equals_the_sum_of_its_factors(self) -> None:
        result = score_resume(strong_resume())
        assert verify_score(result.score, result.factors)

    def test_holds_for_a_weak_resume_too(self) -> None:
        result = score_resume(weak_resume())
        assert verify_score(result.score, result.factors)

    def test_holds_for_an_empty_resume(self) -> None:
        result = score_resume(StructuredResume())
        assert result.score == 0
        assert verify_score(result.score, result.factors)

    def test_holds_after_serialisation(self) -> None:
        # This is the shape that actually reaches the database, so the check
        # has to survive the round trip through dicts.
        result = score_resume(strong_resume())
        payload = result.as_dict()
        assert verify_score(payload["score"], payload["factors"])  # type: ignore[arg-type]

    def test_stamps_the_scoring_version(self) -> None:
        # Without this, an old row gets compared against a newer formula and
        # a before/after improvement becomes meaningless.
        assert score_resume(strong_resume()).scoring_version == SCORING_VERSION


class TestWeights:
    def test_weights_sum_to_one(self) -> None:
        assert sum(FACTOR_WEIGHTS.values()) == pytest.approx(1.0)

    def test_every_declared_weight_is_produced(self) -> None:
        result = score_resume(strong_resume())
        assert {f.key for f in result.factors} == set(FACTOR_WEIGHTS)

    def test_each_factor_uses_its_declared_weight(self) -> None:
        for factor in score_resume(strong_resume()).factors:
            assert factor.weight == pytest.approx(FACTOR_WEIGHTS[factor.key])

    def test_a_perfect_score_is_reachable_in_principle(self) -> None:
        # If no input could approach 100, the scale would be misleading.
        result = score_resume(strong_resume(), job_skills=["Python", "PostgreSQL", "Docker"])
        assert result.score >= 85


class TestDeterminism:
    def test_identical_input_gives_an_identical_score(self) -> None:
        # The property a before/after comparison depends on.
        first = score_resume(strong_resume())
        second = score_resume(strong_resume())
        assert first.score == second.score
        assert [f.weighted_points for f in first.factors] == [
            f.weighted_points for f in second.factors
        ]


class TestOrdering:
    def test_a_strong_resume_outscores_a_weak_one(self) -> None:
        assert score_resume(strong_resume()).score > score_resume(weak_resume()).score

    def test_adding_a_missing_section_raises_the_score(self) -> None:
        base = weak_resume()
        improved = base.model_copy(deep=True)
        improved.contact.email = "sam@example.com"
        improved.summary = "Backend developer with three years of Java experience."
        improved.education = [EducationEntry(institution="Uni", degree="BSc", end_date="2021")]

        assert score_resume(improved).score > score_resume(base).score

    def test_quantifying_a_bullet_raises_achievement_quality(self) -> None:
        base = weak_resume()
        improved = base.model_copy(deep=True)
        improved.experience[0].bullets = [
            "Cut build times by 35% by parallelising the test suite.",
            "Migrated 40k records without downtime.",
        ]

        before = next(f for f in score_resume(base).factors if f.key == "achievement_quality")
        after = next(f for f in score_resume(improved).factors if f.key == "achievement_quality")
        assert after.raw_score > before.raw_score


class TestFactorBehaviour:
    def test_duty_phrasing_is_penalised(self) -> None:
        duties = StructuredResume(
            experience=[
                ExperienceEntry(
                    bullets=[
                        "Responsible for the backend services.",
                        "Worked on various features.",
                        "Assisted with deployments.",
                    ]
                )
            ]
        )
        factor = next(f for f in score_resume(duties).factors if f.key == "achievement_quality")
        assert factor.raw_score == 0.0

    def test_skill_coverage_does_not_reward_stuffing(self) -> None:
        ten = StructuredResume(
            skills=[SkillMention(name=f"Skill{i}", evidence="used it") for i in range(10)],
            experience=[ExperienceEntry(bullets=["Did a thing with Skill1 and Skill2."])],
        )
        forty = ten.model_copy(deep=True)
        forty.skills = [SkillMention(name=f"Skill{i}", evidence="used it") for i in range(40)]

        ten_factor = next(f for f in score_resume(ten).factors if f.key == "skill_coverage")
        forty_factor = next(f for f in score_resume(forty).factors if f.key == "skill_coverage")
        # Four times the keywords must not be four times the credit.
        assert forty_factor.raw_score == ten_factor.raw_score

    def test_unsupported_skill_lists_are_capped(self) -> None:
        asserted = StructuredResume(
            skills=[SkillMention(name=f"Skill{i}") for i in range(12)],
        )
        factor = next(f for f in score_resume(asserted).factors if f.key == "skill_coverage")
        # Listed but never demonstrated: credible, but not full marks.
        assert factor.raw_score <= 0.85

    def test_overlong_bullets_cost_readability(self) -> None:
        wall = StructuredResume(
            experience=[ExperienceEntry(bullets=["word " * 120])],
        )
        factor = next(f for f in score_resume(wall).factors if f.key == "readability")
        assert factor.raw_score == 0.0
        assert "240" in factor.detail

    def test_undated_history_costs_structure_consistency(self) -> None:
        undated = StructuredResume(
            experience=[ExperienceEntry(title="Engineer", company="Somewhere")],
        )
        factor = next(f for f in score_resume(undated).factors if f.key == "structure_consistency")
        assert factor.raw_score == 0.0

    def test_keyword_alignment_against_a_job_measures_overlap(self) -> None:
        resume = strong_resume()
        factor = next(
            f
            for f in score_resume(resume, job_skills=["Python", "PostgreSQL", "Terraform", "Go"]).factors
            if f.key == "keyword_alignment"
        )
        # Two of four requirements are present.
        assert factor.raw_score == pytest.approx(0.5)
        assert "2 of 4" in factor.detail

    def test_keyword_alignment_without_a_job_says_what_it_measured(self) -> None:
        # Reporting an "alignment" figure against no role would be a number
        # about nothing; the detail has to be explicit instead.
        factor = next(
            f for f in score_resume(strong_resume()).factors if f.key == "keyword_alignment"
        )
        assert "No specific role given" in factor.detail

    def test_evidence_counts_as_corroboration(self) -> None:
        """A skill the extractor attached a phrase to is corroborated.

        Regression test. The first version of this factor looked only for the
        skill's literal name in the bullet text and ignored `evidence`
        entirely, which scored a fully-evidenced resume 0 of 10 and silently
        cost it twelve points.
        """
        factor = next(
            f for f in score_resume(strong_resume()).factors if f.key == "keyword_alignment"
        )
        assert factor.raw_score == 1.0
        assert "10 of 10" in factor.detail

    def test_corroboration_tolerates_near_forms_of_a_name(self) -> None:
        # No evidence fields, so this exercises the body-text path: the resume
        # says "Postgres" and "REST API" where the skills say "PostgreSQL" and
        # "REST APIs".
        resume = StructuredResume(
            skills=[SkillMention(name="REST APIs"), SkillMention(name="Kubernetes")],
            experience=[
                ExperienceEntry(
                    bullets=["Built a REST API and moved it onto Kubernetes over two sprints."]
                )
            ],
        )
        factor = next(f for f in score_resume(resume).factors if f.key == "keyword_alignment")
        assert factor.raw_score == 1.0

    def test_project_bullets_count_toward_achievements(self) -> None:
        # A candidate with no employment history but real projects must not be
        # scored as though they had written nothing.
        projects_only = StructuredResume(
            projects=[
                ProjectEntry(
                    name="Scheduler",
                    bullets=["Processed 50k jobs per day with a 99.9% success rate."],
                )
            ]
        )
        factor = next(
            f for f in score_resume(projects_only).factors if f.key == "achievement_quality"
        )
        assert factor.raw_score > 0


class TestBounds:
    def test_score_stays_within_zero_and_one_hundred(self) -> None:
        for resume in (StructuredResume(), weak_resume(), strong_resume()):
            result = score_resume(resume)
            assert 0 <= result.score <= 100

    def test_raw_scores_stay_within_zero_and_one(self) -> None:
        for resume in (StructuredResume(), weak_resume(), strong_resume()):
            for factor in score_resume(resume).factors:
                assert 0.0 <= factor.raw_score <= 1.0, factor.key

    def test_every_factor_explains_itself(self) -> None:
        # The detail string is rendered in the UI next to the number; an empty
        # one means a factor the user cannot interpret.
        for factor in score_resume(weak_resume()).factors:
            assert factor.detail.strip(), factor.key
            assert factor.label.strip(), factor.key
