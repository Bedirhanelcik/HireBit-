"""Capability registry and routing validation.

The LLM call and the validation are separate functions precisely so the rules
can be tested without a model. Everything here is deterministic.
"""

import re
from pathlib import Path

from cvai.capabilities import (
    ALL_CAPABILITIES,
    REGISTRY,
    Capability,
    Requirement,
    available_capabilities,
    topological_stages,
    unavailable_capabilities,
)
from cvai.orchestrator.router import validate

def _find_migrations() -> Path | None:
    """Locate the web app's migrations, which live next to this service."""
    candidate = Path(__file__).resolve().parents[2] / "web" / "supabase" / "migrations"
    return candidate if candidate.is_dir() else None


MIGRATIONS = _find_migrations()


class TestRegistry:
    def test_matches_the_database_enum(self) -> None:
        """The Python enum and the `ai_capability` type must agree exactly.

        They are written in different files in different languages; without
        this check, adding one and forgetting the other fails at insert time in
        production rather than here.
        """
        assert MIGRATIONS is not None, (
            "Could not find the web app's supabase/migrations directory beside "
            "this repo. This check must not be skipped: it is the only thing "
            "keeping the Python Capability enum and the SQL ai_capability type "
            "in agreement."
        )
        sql = "\n".join(
            path.read_text(encoding="utf-8") for path in sorted(MIGRATIONS.glob("*.sql"))
        )
        match = re.search(r"create type public\.ai_capability as enum\s*\(([^)]*)\)", sql)
        assert match, "ai_capability enum not found in the migrations"
        in_sql = re.findall(r"'([^']+)'", match.group(1))
        # Later migrations extend the type one value at a time.
        in_sql += re.findall(
            r"alter type public\.ai_capability add value (?:if not exists )?'([^']+)'", sql
        )

        assert sorted(in_sql) == sorted(c.value for c in ALL_CAPABILITIES)

    def test_every_capability_has_a_spec(self) -> None:
        assert set(REGISTRY) == set(ALL_CAPABILITIES)

    def test_descriptions_are_written_for_the_router(self) -> None:
        # These strings are the entire basis for the routing decision, so an
        # empty or stub description is a silent quality failure.
        for capability, spec_ in REGISTRY.items():
            assert len(spec_.description) > 60, capability

    def test_dependency_graph_is_acyclic(self) -> None:
        # topological_stages raises on a cycle; asking for all of them proves the
        # registry as shipped is orderable.
        stages = topological_stages(set(ALL_CAPABILITIES))
        assert sum(len(s) for s in stages) == len(ALL_CAPABILITIES)

    def test_dependencies_reference_real_capabilities(self) -> None:
        for spec_ in REGISTRY.values():
            for dependency in spec_.depends_on:
                assert dependency in REGISTRY


class TestPreconditions:
    def test_a_bare_request_offers_only_context_free_capabilities(self) -> None:
        offered = available_capabilities(frozenset())
        # With no resume, no job and no account, only these can genuinely run.
        assert set(offered) == {
            Capability.RAG_SEARCH,
            Capability.JOB_SEARCH,
            Capability.CAREER_RECOMMENDATION,
        }

    def test_resume_and_job_unlock_matching(self) -> None:
        context = frozenset({Requirement.RESUME, Requirement.JOB})
        offered = set(available_capabilities(context))
        assert Capability.SKILL_MATCHING in offered
        assert Capability.RESUME_ANALYSIS in offered
        assert Capability.JOB_ANALYSIS in offered

    def test_unavailable_reports_what_is_missing(self) -> None:
        blocked = unavailable_capabilities(frozenset({Requirement.RESUME}))
        assert blocked[Capability.SKILL_MATCHING] == [Requirement.JOB]
        assert Capability.RESUME_ANALYSIS not in blocked


class TestStages:
    def test_matching_runs_after_its_inputs(self) -> None:
        stages = topological_stages(
            {Capability.SKILL_MATCHING, Capability.RESUME_ANALYSIS, Capability.JOB_ANALYSIS}
        )
        flat = [c for stage in stages for c in stage]
        assert flat.index(Capability.SKILL_MATCHING) > flat.index(Capability.RESUME_ANALYSIS)
        assert flat.index(Capability.SKILL_MATCHING) > flat.index(Capability.JOB_ANALYSIS)

    def test_independent_capabilities_share_a_stage(self) -> None:
        stages = topological_stages({Capability.RESUME_ANALYSIS, Capability.JOB_ANALYSIS})
        # Nothing orders these two, so they belong in one concurrent stage.
        assert len(stages) == 1
        assert len(stages[0]) == 2

    def test_dependencies_outside_the_selection_are_treated_as_satisfied(self) -> None:
        # Selecting matching alone is legitimate when a stored analysis already
        # exists; it must not deadlock waiting for capabilities nobody chose.
        stages = topological_stages({Capability.SKILL_MATCHING})
        assert stages == [[Capability.SKILL_MATCHING]]

    def test_recommendation_runs_after_the_match_it_explains(self) -> None:
        # "Should I apply?" selects these four. The advice is written from the
        # match result, so it belongs in the last stage, alone.
        stages = topological_stages(
            {
                Capability.RESUME_ANALYSIS,
                Capability.JOB_ANALYSIS,
                Capability.SKILL_MATCHING,
                Capability.CAREER_RECOMMENDATION,
            }
        )
        assert stages == [
            [Capability.JOB_ANALYSIS, Capability.RESUME_ANALYSIS],
            [Capability.SKILL_MATCHING],
            [Capability.CAREER_RECOMMENDATION],
        ]

    def test_ordering_holds_when_the_middle_capability_is_not_selected(self) -> None:
        # Without matching in the plan, advice still depends on the analysis
        # two steps upstream and must not run beside it.
        stages = topological_stages(
            {Capability.RESUME_ANALYSIS, Capability.CAREER_RECOMMENDATION}
        )
        assert stages == [
            [Capability.RESUME_ANALYSIS],
            [Capability.CAREER_RECOMMENDATION],
        ]

    def test_recommendation_alone_still_runs(self) -> None:
        assert topological_stages({Capability.CAREER_RECOMMENDATION}) == [
            [Capability.CAREER_RECOMMENDATION]
        ]

    def test_empty_selection_yields_no_stages(self) -> None:
        assert topological_stages(set()) == []


class TestValidate:
    FULL = frozenset({Requirement.RESUME, Requirement.JOB, Requirement.ACCOUNT})

    def test_selected_and_rejected_partition_every_capability(self) -> None:
        decision = validate(
            intent="should_i_apply",
            proposed=["resume_analysis", "job_analysis", "skill_matching", "career_recommendation"],
            reason="",
            context=self.FULL,
        )
        assert set(decision.selected) | set(decision.rejected) == set(ALL_CAPABILITIES)
        assert not (set(decision.selected) & set(decision.rejected))

    def test_the_should_i_apply_shape(self) -> None:
        decision = validate(
            intent="should_i_apply",
            proposed=["resume_analysis", "job_analysis", "skill_matching", "career_recommendation"],
            reason="Needs fit plus a judgement.",
            context=self.FULL,
        )
        assert decision.intent == "should_i_apply"
        assert Capability.RESUME_OPTIMIZATION in decision.rejected
        assert Capability.COMPANY_ANALYSIS in decision.rejected
        assert Capability.JOB_SEARCH in decision.rejected
        # Matching must land after both of its inputs.
        flat = [c for stage in decision.execution_plan for c in stage]
        assert flat.index(Capability.SKILL_MATCHING) > flat.index(Capability.RESUME_ANALYSIS)

    def test_unknown_capability_names_are_dropped(self) -> None:
        decision = validate(
            intent="x",
            proposed=["resume_analysis", "telepathy", "summon_recruiter"],
            reason="",
            context=self.FULL,
        )
        assert decision.selected == [Capability.RESUME_ANALYSIS]

    def test_capabilities_without_their_preconditions_are_refused_with_a_reason(self) -> None:
        # The model asked for matching on a request carrying no job.
        decision = validate(
            intent="how_good_is_my_resume",
            proposed=["resume_analysis", "skill_matching"],
            reason="",
            context=frozenset({Requirement.RESUME}),
        )
        assert decision.selected == [Capability.RESUME_ANALYSIS]
        assert Capability.SKILL_MATCHING in decision.rejected
        assert "missing job" in decision.rejection_reasons[Capability.SKILL_MATCHING]

    def test_duplicates_are_collapsed(self) -> None:
        decision = validate(
            intent="x",
            proposed=["rag_search", "rag_search"],
            reason="",
            context=frozenset(),
        )
        assert decision.selected == [Capability.RAG_SEARCH]

    def test_an_empty_selection_is_a_valid_decision(self) -> None:
        # "Hello" needs nothing. Running capabilities anyway would be exactly
        # the padding the routing prompt forbids.
        decision = validate(intent="greeting", proposed=[], reason="", context=self.FULL)
        assert decision.selected == []
        assert decision.execution_plan == []
        assert len(decision.rejected) == len(ALL_CAPABILITIES)

    def test_missing_dependencies_are_not_silently_added(self) -> None:
        # Selecting matching alone must stay as reported: auto-adding inputs
        # would make ai_runs claim a decision the router did not make.
        decision = validate(
            intent="match",
            proposed=["skill_matching"],
            reason="",
            context=self.FULL,
        )
        assert decision.selected == [Capability.SKILL_MATCHING]
        assert Capability.RESUME_ANALYSIS in decision.rejected

    def test_every_rejection_carries_a_reason(self) -> None:
        decision = validate(intent="x", proposed=["rag_search"], reason="", context=frozenset())
        for capability in decision.rejected:
            assert decision.rejection_reasons[capability]

    def test_intent_and_reason_are_bounded(self) -> None:
        decision = validate(
            intent="x" * 500,
            proposed=[],
            reason="y" * 5_000,
            context=frozenset(),
        )
        assert len(decision.intent) <= 60
        assert len(decision.reason) <= 400

    def test_blank_intent_falls_back_to_a_label(self) -> None:
        decision = validate(intent="   ", proposed=[], reason="", context=frozenset())
        assert decision.intent == "unspecified"

    def test_as_dict_is_serialisable_and_uses_plain_strings(self) -> None:
        decision = validate(
            intent="should_i_apply",
            proposed=["resume_analysis", "skill_matching"],
            reason="r",
            context=self.FULL,
        )
        payload = decision.as_dict()
        assert payload["selected_capabilities"] == ["resume_analysis", "skill_matching"]
        assert all(isinstance(stage, list) for stage in payload["execution_plan"])
        assert all(isinstance(c, str) for stage in payload["execution_plan"] for c in stage)
