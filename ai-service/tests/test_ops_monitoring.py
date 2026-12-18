"""Operations: the breaker, the log, the log analyser and the remedies."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from google.genai import errors as genai_errors
from pydantic import BaseModel

from cvai.api.main import create_app
from cvai.config import CvaiSettings
from cvai.monitoring.analyzer import LogAnalyzerAgent, OpsExplanation, compute_quality, compute_stats, diagnose
from cvai.monitoring.events import RecentEvents, scrub
from cvai.monitoring.probes import Check
from cvai.monitoring.remediation import Remediator
from cvai.monitoring.samples import RunSample, StepSample
from cvai.provider.breaker import ProviderBreaker
from cvai.provider.errors import ProviderUnavailable
from cvai.provider.gemini import AIProvider
from cvai.provider.keypool import KeyPool
from tests.fixtures.team import TOOLS, FakeModel

TOKEN = "test-service-token"
NOW = datetime(2026, 12, 18, 12, 0, tzinfo=timezone.utc)
OK_CHECKS = [Check("internet", "ok", "x"), Check("gemini", "ok", "x"), Check("database", "ok", "x")]


def sample(
    minutes_ago: float = 30,
    *,
    codes: dict[str, str] | None = None,
    duration: int = 2000,
    steps: tuple[StepSample, ...] = (),
    quality: dict | None = None,
) -> RunSample:
    codes = codes or {}
    return RunSample(
        run_id=f"r{minutes_ago}",
        created_at=NOW - timedelta(minutes=minutes_ago),
        status="succeeded",
        duration_ms=duration,
        error_codes=tuple(codes.values()),
        failed_agents=codes,
        llm_calls=3,
        steps=steps,
        quality=quality or {},
    )


def findings_of(runs, checks=OK_CHECKS, **kwargs) -> dict[str, dict]:
    stats = compute_stats(runs, now=NOW, window_hours=24)
    found = diagnose(stats, compute_quality(runs), checks, **kwargs)
    return {f.id: f.as_dict() for f in found}


# --- breaker ------------------------------------------------------------------


class Clock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


class TestBreaker:
    def test_a_model_failing_three_times_goes_last_and_comes_back(self) -> None:
        clock = Clock()
        breaker = ProviderBreaker(clock=clock, pause_seconds=60)
        for _ in range(3):
            breaker.record_failure("main", "quota_exhausted")
        assert breaker.order(["main", "lite"]) == ["lite", "main"]
        clock.now = 61
        assert breaker.order(["main", "lite"]) == ["main", "lite"]

    def test_a_success_clears_the_pause(self) -> None:
        breaker = ProviderBreaker(clock=Clock())
        for _ in range(3):
            breaker.record_failure("main", "provider_unavailable")
        breaker.record_success("main")
        assert breaker.order(["main", "lite"]) == ["main", "lite"]

    def test_all_paused_keeps_the_original_order(self) -> None:
        breaker = ProviderBreaker(clock=Clock(), failure_threshold=1)
        breaker.record_failure("main", "x")
        breaker.record_failure("lite", "x")
        assert breaker.order(["main", "lite"]) == ["main", "lite"]


class Answer(BaseModel):
    ok: bool


class Response:
    text = '{"ok": true}'
    parsed = None
    usage_metadata = None


class Models:
    def __init__(self, *, spent=(), offline=False) -> None:
        self.spent, self.offline, self.calls = set(spent), offline, []

    def generate_content(self, *, model, contents, config):
        self.calls.append(model)
        if self.offline:
            raise ConnectionError("no route to host")
        if model in self.spent:
            raise genai_errors.ClientError(429, {"error": {"code": 429, "message": "q", "status": "RESOURCE_EXHAUSTED"}})
        return Response()


def make_provider(models: Models, sleeps: list[float] | None = None) -> AIProvider:
    class Client:
        def __init__(self) -> None:
            self.models = models

    return AIProvider(
        KeyPool(["fake-key-value"], clock=lambda: 0.0),
        client_factory=lambda key: Client(),
        default_model="main",
        fallback_models=("lite",),
        max_attempts=3,
        sleep=(sleeps.append if sleeps is not None else (lambda s: None)),
        breaker=ProviderBreaker(clock=Clock()),
    )


class TestProviderLearns:
    def test_a_spent_model_is_skipped_after_three_failures(self) -> None:
        models = Models(spent={"main"})
        provider = make_provider(models)
        for _ in range(3):
            provider.structured(system="s", prompt="p", schema=Answer)
        assert models.calls == ["main", "lite"] * 3
        models.calls.clear()
        provider.structured(system="s", prompt="p", schema=Answer)
        # Straight to the model that works: no failed attempt first.
        assert models.calls == ["lite"]

    def test_without_network_calls_fail_fast(self) -> None:
        models = Models(offline=True)
        sleeps: list[float] = []
        provider = make_provider(models, sleeps)
        with pytest.raises(ProviderUnavailable):
            provider.structured(system="s", prompt="p", schema=Answer)
        tried = len(models.calls)
        assert provider.breaker.offline()
        with pytest.raises(ProviderUnavailable) as caught:
            provider.structured(system="s", prompt="p", schema=Answer)
        assert len(models.calls) == tried  # no further attempt, no waiting
        assert "offline" in (caught.value.detail or "")


# --- log ----------------------------------------------------------------------


class TestLog:
    def test_personal_data_and_keys_are_masked(self) -> None:
        text = scrub("ali.veli@example.com 0532 123 45 67 AIzaSyA1234567890abcdefghijk")
        assert "example.com" not in text and "123 45" not in text and "AIza" not in text

    def test_the_buffer_keeps_warnings_and_errors_only(self) -> None:
        buffer = RecentEvents(size=3)
        log = logging.getLogger("cvai.test_ops")
        log.addHandler(buffer)
        try:
            log.info("fine")
            log.warning("first")
            log.error("second for a@b.co")
        finally:
            log.removeHandler(buffer)
        events = buffer.list()
        assert [e["message"] for e in events] == ["first", "second for [email]"]
        assert buffer.list(level="error")[0]["level"] == "error"


# --- the analyser -------------------------------------------------------------


class TestDiagnosis:
    def test_a_healthy_window_has_no_problem(self) -> None:
        report = LogAnalyzerAgent().analyze(
            [sample(i) for i in range(10)], checks=OK_CHECKS, window_hours=24, source="memory", now=NOW
        )
        assert report["state"] == "healthy"
        assert report["summary"]["source"] == "rules"
        assert "sağlıklı" in report["summary"]["text"]

    def test_quota_errors_turn_on_economy_mode(self) -> None:
        runs = [sample(i, codes={"job_analysis": "quota_exhausted"}) for i in range(4)] + [sample(50 + i) for i in range(6)]
        found = findings_of(runs)
        assert found["quota"]["remedy"] == "economy_mode"
        assert found["error_rate"]["severity"] == "critical"

    def test_no_internet_is_told_apart_from_gemini_being_down(self) -> None:
        runs = [sample(i, codes={"job_analysis": "provider_unavailable"}) for i in range(3)]
        offline = [Check("internet", "down", "DNS çözümlenemedi"), *OK_CHECKS[1:]]
        assert "offline" in findings_of(runs, offline)
        assert "provider_down" not in findings_of(runs, offline)
        assert "provider_down" in findings_of(runs, OK_CHECKS)

    def test_repeated_invalid_output_opens_a_prompt_review_for_that_agent(self) -> None:
        runs = [sample(i, codes={"resume_analysis": "invalid_model_output"}) for i in range(2)]
        finding = findings_of(runs)["invalid_output:resume_analysis"]
        assert finding["remedy"] == "prompt_review"
        assert finding["target"] == "resume_analysis"

    def test_a_slow_agent_is_named(self) -> None:
        slow = (StepSample("writer", "revise_resume", "ok", 25_000),)
        found = findings_of([sample(i, steps=slow) for i in range(3)])
        assert "slow_agent:writer" in found

    def test_quality_problems_are_found_even_when_nothing_failed(self) -> None:
        invented = {"critic_rounds": 2, "removed_claims": 2, "writing_before": 60.0, "writing_after": 55.0}
        found = findings_of([sample(i, quality=invented) for i in range(4)])
        assert {"writer_invents", "writing_regression"} <= set(found)

    def test_what_the_user_sent_is_not_a_system_error(self) -> None:
        runs = [sample(i, codes={"resume_analysis": "no_text_layer"}) for i in range(5)]
        stats = compute_stats(runs, now=NOW, window_hours=24)
        assert stats["error_rate"] == 0.0
        assert stats["input_issues"][0]["count"] == 5
        assert "error_rate" not in findings_of(runs)

    def test_a_recurring_error_in_the_log_is_reported(self) -> None:
        events = [{"ts": "t", "level": "error", "logger": "x", "message": f"Pool broke after {i} s"} for i in range(3)]
        assert any(k.startswith("recurring_log") for k in findings_of([sample()], events=events))

    def test_the_model_only_explains_and_its_failure_is_harmless(self) -> None:
        runs = [sample(i, codes={"job_analysis": "quota_exhausted"}) for i in range(3)]
        explained = OpsExplanation(summary="Kota doldu.", root_cause="Ücretsiz katman.", priorities=["Bekle"])
        report = LogAnalyzerAgent(FakeModel(OpsExplanation=explained)).analyze(
            runs, checks=OK_CHECKS, window_hours=24, source="memory", explain=True, now=NOW
        )
        assert report["summary"] == {"text": "Kota doldu.", "root_cause": "Ücretsiz katman.",
                                     "priorities": ["Bekle"], "source": "ai"}
        # A real provider carries a breaker; its live state must not reach the prompt.
        model = FakeModel(OpsExplanation=explained)
        model.breaker = ProviderBreaker()
        with_breaker = LogAnalyzerAgent(model).analyze(
            runs, checks=OK_CHECKS, window_hours=24, source="memory", explain=True, now=NOW,
            breaker=model.breaker.snapshot(),
        )
        assert with_breaker["summary"]["source"] == "ai"
        broken = LogAnalyzerAgent(FakeModel(OpsExplanation=ProviderUnavailable("down"))).analyze(
            runs, checks=OK_CHECKS, window_hours=24, source="memory", explain=True, now=NOW
        )
        assert broken["summary"]["source"] == "rules"


class TestRemedies:
    def test_economy_mode_starts_once_and_ends_by_itself(self) -> None:
        remediator = Remediator()
        finding = {"id": "quota", "remedy": "economy_mode", "target": None}
        assert len(remediator.apply([finding], now=NOW)) == 1
        assert remediator.apply([finding], now=NOW) == []
        assert remediator.economy_active(NOW + timedelta(minutes=5))
        assert not remediator.economy_active(NOW + timedelta(minutes=16))

    def test_an_action_is_judged_by_the_runs_after_it(self) -> None:
        remediator = Remediator()
        remediator.apply([{"id": "quota", "remedy": "economy_mode"}], now=NOW - timedelta(minutes=10))
        before = [sample(20 + i, codes={"x": "quota_exhausted"}) for i in range(3)]
        after = [sample(i) for i in range(1, 5)]
        remediator.verify(before + after, now=NOW)
        verification = remediator.as_dicts()[0]["verification"]
        assert verification["error_rate_before"] == 1.0
        assert verification["error_rate_after"] == 0.0
        assert verification["verdict"] == "effective"


# --- the API ------------------------------------------------------------------


def app_client(model=None) -> TestClient:
    settings = CvaiSettings(
        cvai_service_token=TOKEN, gemini_api_keys="", cvai_ops_network_checks=False,
        cvai_ops_interval_seconds=0, _env_file=None,
    )
    return TestClient(create_app(settings=settings, provider=model or FakeModel(), include_rag=False, tools=TOOLS))


AUTH = {"Authorization": f"Bearer {TOKEN}"}


class TestApi:
    def test_the_report_needs_the_service_token(self) -> None:
        assert app_client().get("/v1/ops/report").status_code in (401, 403)

    def test_a_run_shows_up_in_the_report_without_personal_data(self) -> None:
        client = app_client()
        response = client.post("/v1/run", json={"question": "Kişisel soru Ayşe", "capabilities": ["job_analysis"],
                                                "job": {"text": "Python geliştirici aranıyor. " * 5}}, headers=AUTH)
        assert response.status_code == 200
        assert response.headers["X-Request-ID"]
        report = client.get("/v1/ops/report", headers=AUTH).json()
        assert report["source"] == "memory"
        assert report["stats"]["runs"] == 1
        assert "Ayşe" not in str(report)
        assert {c["name"] for c in report["checks"]} >= {"gemini", "database"}

    def test_economy_mode_reaches_the_graph(self) -> None:
        client = app_client()
        client.app.state.ops.remediator.apply([{"id": "quota", "remedy": "economy_mode"}])
        from cvai.api.run_routes import RunRequest, _flags

        class Req:
            app = client.app

        assert _flags(RunRequest(question="x"), Req())["economy"] is True

    def test_events_and_resolving_an_item(self) -> None:
        client = app_client()
        logging.getLogger("cvai.test_ops").warning("Something odd")
        assert any(e["message"] == "Something odd" for e in client.get("/v1/ops/events", headers=AUTH).json())
        action = client.app.state.ops.remediator.apply(
            [{"id": "invalid_output:router", "remedy": "prompt_review", "target": "router"}]
        )[0]
        assert client.post(f"/v1/ops/actions/{action.id}/resolve", headers=AUTH).json() == {"status": "resolved"}
        assert client.post(f"/v1/ops/actions/{action.id}/resolve", headers=AUTH).status_code == 404
