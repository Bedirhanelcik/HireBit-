"""The executor and POST /v1/run, end to end with a scripted model."""

from __future__ import annotations

import base64
import threading
import uuid

import pytest
from fastapi.testclient import TestClient

from cvai.agents.knowledge import KnowledgeAgent
from cvai.api.main import create_app
from cvai.capabilities import Capability
from cvai.config import CvaiSettings
from cvai.contracts.interview import Competency, CompetencyProposal, InterviewReview
from cvai.contracts.job import StructuredJob
from cvai.contracts.writing import (
    CriticReview,
    DraftEducation,
    DraftResume,
    SourcedLine,
    UnsupportedClaim,
)
from cvai.knowledge.agent import AgentResult, AgentStatus
from cvai.orchestrator.graph import AgentTeam, run
from cvai.orchestrator.run_store import PostgresRunStore
from cvai.provider.errors import InvalidModelOutput, ProviderUnavailable, QuotaExhausted
from cvai.resume.contracts import DocumentClassification
from tests.fixtures.team import (
    EMAIL,
    NAME,
    TOOLS,
    FakeModel,
    honest_draft,
    inventive_draft,
    resume,
    routed,
)

TOKEN = "test-service-token"
RESUME_TEXT = f"{NAME}\n{EMAIL}\nBackend Engineer, Northwind. Python, PostgreSQL."
BOTH = {"resume": {"text": RESUME_TEXT}, "job": {"text": "Backend Developer: Python, Kafka"}}


def go(
    model: FakeModel,
    *capabilities: str,
    inputs: dict | None = None,
    user_id: str | None = None,
    **options,
):
    return run(
        "Soru",
        team=AgentTeam.build(model, TOOLS, **options),
        inputs=BOTH if inputs is None else inputs,
        capabilities=list(capabilities) or None,
        user_id=user_id,
    )


class RecordingStore:
    def __init__(self) -> None:
        self.saved = []

    def save(self, result, *, user_id, duration_ms) -> None:
        self.saved.append((result, user_id, duration_ms))


def client(model: FakeModel | None, store=None) -> TestClient:
    settings = CvaiSettings(cvai_service_token=TOKEN, gemini_api_keys="", _env_file=None)
    app = create_app(
        settings=settings,
        provider=model,
        include_rag=False,
        run_store=store or RecordingStore(),
        tools=TOOLS,
    )
    return TestClient(app)


def post(model: FakeModel, body: dict, store=None):
    return client(model, store).post(
        "/v1/run", json=body, headers={"Authorization": f"Bearer {TOKEN}"}
    )


# --- the three scenarios ------------------------------------------------------


class TestScenarios:
    def test_first_resume(self) -> None:
        """No resume yet: answers become a resume, with only what was confirmed."""
        draft = DraftResume(
            summary=SourcedLine(text="Ekip çalışmasına yatkın öğrenci.", source_ids=["F2"]),
            education=[DraftEducation(institution="Ege Üniversitesi", source_ids=["F1"])],
        )
        review = InterviewReview(
            proposed_competencies=[
                CompetencyProposal(competency=Competency.LEADERSHIP, evidence="kampı yönettim")
            ]
        )
        model = FakeModel(
            RoutingDecisionOut=routed("resume_creation", "competency_interview"),
            DraftResume=draft,
            InterviewReview=review,
        )
        response = post(
            model,
            {
                "question": "CV'mi hazırla",
                "interview_answers": [
                    {"question": "Nerede okuyorsun?", "answer": "Ege Üniversitesi, kampı yönettim"}
                ],
                "confirmed_competencies": [{"competency": "teamwork", "evidence": "ekip kurdum"}],
                "contact": {"full_name": NAME, "email": EMAIL},
            },
        )
        body = response.json()
        assert response.status_code == 200
        assert body["status"] == "succeeded"
        assert body["executed_plan"] == [["competency_interview"], ["resume_creation"]]

        written = body["outputs"]["resume_creation"]
        assert written["contact"]["full_name"] == NAME
        assert written["resume"]["education"][0]["institution"] == "Ege Üniversitesi"
        assert written["removed"] == []
        # Leadership was proposed in this run and never confirmed.
        facts = model.prompts["DraftResume"][0].split("Facts:")[1]
        assert "leadership" not in facts
        assert "teamwork" in facts

    def test_tailoring_to_a_posting(self) -> None:
        """The Writer adds a skill the candidate lacks; the Critic stops it."""
        model = FakeModel(
            RoutingDecisionOut=routed("resume_optimization"),
            DraftResume=[inventive_draft(), honest_draft()],
        )
        body = post(model, {"question": "Bu ilana göre uyarla", **BOTH}).json()

        assert body["status"] == "succeeded"
        assert body["executed_plan"] == [
            ["job_analysis", "resume_analysis"],
            ["skill_matching"],
            ["resume_optimization"],
        ]
        # What the router chose and what it took to run it are kept apart.
        assert body["decision"]["selected_capabilities"] == ["resume_optimization"]

        written = body["outputs"]["resume_optimization"]
        assert written["rounds"] == 2
        assert [s["name"] for s in written["resume"]["skills"]] == ["Python"]
        assert written["missing_skills"] == ["Kafka"]
        assert written["contact"]["email"] == EMAIL

    def test_ats_match(self) -> None:
        model = FakeModel(RoutingDecisionOut=routed("skill_matching", "career_recommendation"))
        store = RecordingStore()
        body = post(model, {"question": "Başvurmalı mıyım?", **BOTH}, store).json()

        assert body["status"] == "succeeded"
        assert body["executed_plan"][-1] == ["career_recommendation"]
        match = body["outputs"]["skill_matching"]
        assert 0 < match["score"] <= 100
        assert {s["skill"]: s["status"] for s in match["skills"]} == {
            "Python": "matched",
            "Kafka": "missing",
            "PostgreSQL": "matched",
        }
        assert body["outputs"]["career_recommendation"]["verdict"]
        assert [s["seq"] for s in body["steps"]] == list(range(1, len(body["steps"]) + 1))
        assert len(store.saved) == 1


# --- the Writer/Critic loop ---------------------------------------------------


class TestWriterLoop:
    def test_a_stubborn_invention_is_removed_after_two_rounds(self) -> None:
        model = FakeModel(DraftResume=inventive_draft())
        written = go(model, "resume_optimization").outputs["resume_optimization"]
        assert model.calls.count("DraftResume") == 2
        assert [s["name"] for s in written["resume"]["skills"]] == ["Python"]
        assert [r["text"] for r in written["removed"]] == ["Kafka"]
        assert not any("Kafka" in change for change in written["resume"]["changes"])

    def test_the_second_round_is_told_what_was_rejected(self) -> None:
        model = FakeModel(DraftResume=[inventive_draft(), honest_draft()])
        go(model, "resume_optimization")
        assert "Rejected claims:\n- skills[1]: Kafka" in model.prompts["DraftResume"][1]

    def test_an_approved_draft_needs_one_round(self) -> None:
        model = FakeModel()
        written = go(model, "resume_optimization").outputs["resume_optimization"]
        assert written["rounds"] == 1
        assert model.calls.count("CriticReview") == 1

    def test_an_overstatement_is_removed_too(self) -> None:
        found = CriticReview(unsupported=[UnsupportedClaim(path="summary", reason="Too strong.")])
        model = FakeModel(CriticReview=found)
        written = go(model, "resume_optimization").outputs["resume_optimization"]
        assert written["resume"]["summary"] is None

    def test_a_failed_revision_keeps_the_checked_first_draft(self) -> None:
        model = FakeModel(DraftResume=[inventive_draft(), QuotaExhausted("wait")])
        result = go(model, "resume_optimization")
        written = result.outputs["resume_optimization"]
        assert result.status == "succeeded"
        assert [s["name"] for s in written["resume"]["skills"]] == ["Python"]

    def test_improving_without_a_posting(self) -> None:
        model = FakeModel()
        result = go(model, "resume_optimization", inputs={"resume": BOTH["resume"]})
        assert result.executed_plan == [["resume_analysis"], ["resume_optimization"]]
        assert result.status == "succeeded"

    def test_nothing_to_write_from(self) -> None:
        answer = {"question": "Ne yaparsın?", "answer": "Yardım ederim", "kind": "scenario"}
        result = go(FakeModel(), "resume_creation", inputs={"interview_answers": [answer]})
        assert result.outcomes["resume_creation"]["code"] == "not_enough_information"


# --- failure handling ---------------------------------------------------------


class TestFailures:
    def test_an_unusable_answer_is_retried_once(self) -> None:
        model = FakeModel(StructuredJob=[InvalidModelOutput("bad"), StructuredJob(title="X")])
        result = go(model, "job_analysis")
        assert result.status == "succeeded"
        assert [s["action"] for s in result.steps] == ["plan", "parse_job", "retry", "parse_job"]

    def test_a_lasting_failure_skips_only_what_depends_on_it(self) -> None:
        model = FakeModel(StructuredJob=ProviderUnavailable("down"))
        result = go(model, "resume_analysis", "skill_matching", "career_recommendation")
        assert model.calls.count("StructuredJob") == 2
        assert {name: o["status"] for name, o in result.outcomes.items()} == {
            "resume_analysis": "ok",
            "job_analysis": "failed",
            "skill_matching": "skipped",
            "career_recommendation": "skipped",
        }
        assert result.status == "partial"
        assert "resume_analysis" in result.outputs

    def test_an_exhausted_quota_is_not_asked_again(self) -> None:
        model = FakeModel(StructuredJob=QuotaExhausted("wait"))
        result = go(model, "job_analysis")
        assert model.calls.count("StructuredJob") == 1
        assert result.status == "failed"
        assert result.outcomes["job_analysis"]["code"] == "quota_exhausted"

    def test_a_document_that_is_not_a_resume(self) -> None:
        other = DocumentClassification(is_resume=False, reason="Ders notu.")
        result = go(FakeModel(DocumentClassification=other), "skill_matching")
        assert result.outcomes["resume_analysis"] == {
            "status": "empty",
            "code": "not_a_resume",
            "message": "Ders notu.",
        }
        assert result.outcomes["skill_matching"]["status"] == "skipped"

    def test_an_unexpected_error_does_not_leak_its_text(self, caplog) -> None:
        model = FakeModel(StructuredJob=RuntimeError(f"cannot read {NAME}"))
        result = go(model, "job_analysis")
        assert result.outcomes["job_analysis"]["code"] == "unexpected"
        assert NAME not in str(result.outcomes) + str(result.steps) + caplog.text

    def test_a_failed_search_is_not_repeated(self) -> None:
        questions = []

        class Research:
            def run(self, question):
                questions.append(question)
                return AgentResult("Arama çalışmadı", AgentStatus.TOOL_FAILURE)

        result = go(FakeModel(), "rag_search", knowledge=KnowledgeAgent(lambda _: Research()))
        assert result.outcomes["rag_search"]["code"] == "retrieval_failed"
        assert len(questions) == 1


# --- job search over MCP --------------------------------------------------------


class TestJobSearch:
    def test_with_a_resume_every_posting_is_ranked(self) -> None:
        result = go(FakeModel(), "job_search", inputs={"resume": BOTH["resume"]})
        found = result.outputs["job_search"]
        scores = [item["match"]["score"] for item in found["jobs"]]
        assert result.executed_plan == [["resume_analysis"], ["job_search"]]
        assert found["ranked"] and len(scores) == 30
        assert scores == sorted(scores, reverse=True)
        assert found["jobs"][0]["structured"]["title"] == "Backend Geliştirici"
        assert {s["tool"] for s in result.steps} >= {"list_jobs", "score_match"}

    def test_without_one_the_words_decide(self) -> None:
        result = run("lojistik", team=AgentTeam.build(FakeModel(), TOOLS), capabilities=["job_search"])
        titles = [j["structured"]["title"] for j in result.outputs["job_search"]["jobs"]]
        assert titles and all("Lojistik" in j["company"]["industry"] for j in result.outputs["job_search"]["jobs"])
        assert not result.outputs["job_search"]["ranked"]

    def test_a_listed_posting_needs_no_parsing(self) -> None:
        listed = run("x", team=AgentTeam.build(FakeModel(), TOOLS), capabilities=["job_search"])
        job_id = listed.outputs["job_search"]["jobs"][0]["id"]
        model = FakeModel()
        result = go(model, "skill_matching", inputs={"resume": BOTH["resume"], "job": {"job_id": job_id}})
        assert result.status == "succeeded"
        assert "StructuredJob" not in model.calls

    def test_an_uploaded_posting_is_read_by_the_tool(self) -> None:
        body = {
            "question": "Bu ilan ne istiyor?",
            "job": {"filename": "ilan.txt", "content_base64": base64.b64encode(" ".join(["Python ve Kafka bilen backend geliştirici"] * 5).encode()).decode()},
            "capabilities": ["job_analysis"],
        }
        response = post(FakeModel(), body).json()
        assert response["status"] == "succeeded"
        assert [s["tool"] for s in response["steps"]][1] == "parse_job"

    def test_an_unreadable_upload_is_reported_not_crashed(self) -> None:
        body = {
            "question": "x",
            "resume": {"filename": "cv.exe", "content_base64": "eA=="},
            "capabilities": ["resume_analysis"],
        }
        response = post(FakeModel(), body).json()
        assert response["outcomes"]["resume_analysis"]["status"] == "empty"


# --- planning -----------------------------------------------------------------


class TestPlanning:
    def test_a_stage_really_runs_in_parallel(self) -> None:
        """Each call waits for the other; run one after another, this times out."""
        meeting = threading.Barrier(2, timeout=10)

        class Meeting(FakeModel):
            def structured(self, **kwargs):
                if kwargs["schema"].__name__ in ("DocumentClassification", "StructuredJob"):
                    meeting.wait()
                return super().structured(**kwargs)

        assert go(Meeting(), "skill_matching").status == "succeeded"

    def test_capabilities_without_data_are_refused_with_a_reason(self) -> None:
        model = FakeModel(RoutingDecisionOut=routed("document_search"))
        result = go(model, inputs={}, user_id=str(uuid.uuid4()))
        assert result.executed_plan == []
        assert result.decision["rejection_reasons"]["document_search"] == "Not available yet"
        assert "document_search:" not in model.prompts["RoutingDecisionOut"][0]

    def test_a_greeting_runs_nothing(self) -> None:
        result = go(FakeModel(RoutingDecisionOut=routed()), inputs={})
        assert result.status == "succeeded"
        assert result.outputs == {}

    def test_naming_the_capability_saves_the_routing_call(self) -> None:
        model = FakeModel()
        go(model, "job_analysis")
        assert model.calls == ["StructuredJob"]

    def test_a_saved_resume_is_not_parsed_again(self) -> None:
        model = FakeModel()
        saved = {"resume": {"structured": resume().model_dump()}, "job": BOTH["job"]}
        assert go(model, "skill_matching", inputs=saved).status == "succeeded"
        assert model.calls == ["StructuredJob"]

    def test_the_explanation_is_written_only_when_asked_for(self) -> None:
        as_dependency, on_request = FakeModel(), FakeModel()
        go(as_dependency, "skill_matching")
        go(on_request, "resume_analysis")
        assert "ResumeNarrative" not in as_dependency.calls
        assert "ResumeNarrative" in on_request.calls


# --- the endpoint and the record ----------------------------------------------


class TestEndpoint:
    def test_requires_a_token(self) -> None:
        assert client(FakeModel()).post("/v1/run", json={"question": "x"}).status_code == 401

    def test_reports_a_missing_provider(self) -> None:
        response = client(None).post(
            "/v1/run", json={"question": "x"}, headers={"Authorization": f"Bearer {TOKEN}"}
        )
        assert response.status_code == 503

    def test_a_screenshot_reaches_the_job_agent(self) -> None:
        model = FakeModel()
        image = base64.b64encode(b"pixels").decode()
        body = {
            "question": "Bu ilan ne istiyor?",
            "job": {"image_type": "image/png", "content_base64": image},
            "capabilities": ["job_analysis"],
        }
        assert post(model, body).json()["status"] == "succeeded"
        assert model.media[0].data == b"pixels"

    @pytest.mark.parametrize(
        "extra",
        [
            {"resume": {}},
            {"job": {"image_type": "image/svg+xml", "content_base64": "eA=="}},
            {"capabilities": ["world_domination"]},
            {"question": "   "},
        ],
    )
    def test_bad_input_is_refused(self, extra: dict) -> None:
        assert post(FakeModel(), {"question": "x", **extra}).status_code == 422

    def test_the_thread_is_kept_or_created(self) -> None:
        body = {"question": "x", "capabilities": ["job_analysis"], "job": BOTH["job"]}
        assert post(FakeModel(), {**body, "thread_id": "t-1"}).json()["thread_id"] == "t-1"
        assert post(FakeModel(), body).json()["thread_id"]


class FakeConnection:
    def __init__(self) -> None:
        self.rows: list = []

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return False

    def cursor(self):
        return self

    def execute(self, sql, row):
        assert sql.count("%s") == len(row)
        self.rows.append(row)

    def executemany(self, sql, rows):
        for row in rows:
            self.execute(sql, row)


class TestRunRecord:
    def test_nothing_personal_is_stored(self) -> None:
        model = FakeModel(
            RoutingDecisionOut=routed("resume_optimization"), DraftResume=inventive_draft()
        )
        connection = FakeConnection()
        result = go(model)
        PostgresRunStore("dsn", connect=lambda *a, **k: connection).save(
            result, user_id="not-a-uuid", duration_ms=5
        )
        stored = str(connection.rows)
        # The run, its steps, and its quality numbers for the log analyser.
        assert len(connection.rows) == 1 + len(result.steps) + 1
        assert connection.rows[-1][2].obj == {}
        for private in (NAME, "Deniz", EMAIL, "Northwind", "Soru", "Because", "not-a-uuid"):
            assert private not in stored

    def test_a_database_failure_does_not_reach_the_user(self, caplog) -> None:
        def refuse(*_, **__):
            raise ConnectionError(f"password for {EMAIL}")

        PostgresRunStore("dsn", connect=refuse).save(
            go(FakeModel(), "job_analysis"), user_id=None, duration_ms=1
        )
        assert "ConnectionError" in caplog.text
        assert EMAIL not in caplog.text

    def test_every_capability_has_a_node(self) -> None:
        from cvai.capabilities import REGISTRY
        from cvai.orchestrator.graph import _NODE_OF

        assert {REGISTRY[c].agent for c in Capability} <= set(_NODE_OF)
