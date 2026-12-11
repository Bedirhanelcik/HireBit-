"""AI service HTTP contract.

Every test runs against a fake provider: the suite makes no network calls and
needs no API key.
"""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from cvai.api.main import create_app
from tests.fixtures.team import TOOLS
from cvai.capabilities import ALL_CAPABILITIES
from tests.fixtures.team import TOOLS
from cvai.config import CvaiSettings
from tests.fixtures.team import TOOLS
from cvai.orchestrator.router import RoutingDecisionOut
from tests.fixtures.team import TOOLS
from cvai.provider.errors import QuotaExhausted
from tests.fixtures.team import TOOLS

TOKEN = "test-service-token"


class FakeProvider:
    """Stands in for AIProvider. Records calls and returns a scripted reply."""

    fast_model = "fake-fast"
    default_model = "fake"

    def __init__(self, reply=None, error: Exception | None = None) -> None:
        self._reply = reply
        self._error = error
        self.calls: list[dict] = []

        class _Pool:
            def stats(self):
                from cvai.provider.keypool import KeyPoolStats

                return KeyPoolStats(total_keys=2, available_keys=2, usage={})

        self._pool = _Pool()

    def structured(self, *, system, prompt, schema, ledger=None, model=None, max_output_tokens=None):
        self.calls.append({"system": system, "prompt": prompt, "model": model})
        if self._error:
            raise self._error
        if ledger:
            ledger.record(model=model or "fake", input_tokens=120, output_tokens=40)
        return self._reply


def build(provider=None, token: str | None = TOKEN) -> TestClient:
    settings = CvaiSettings(
        cvai_service_token=token,
        gemini_api_keys="",
        gemini_api_key=None,
        # Disable .env loading. Without this the suite picks up the developer's
        # real GEMINI_API_KEY and quietly constructs a live provider, so
        # "no provider configured" tests pass against a working one -- and a
        # careless edit could spend real quota from a unit test.
        _env_file=None,
    )
    # include_rag=False: the retrieval app has its own 467 tests and mounting
    # it here would make these assertions depend on its startup.
    app = create_app(settings=settings, provider=provider, include_rag=False, tools=TOOLS)
    return TestClient(app)


@pytest.fixture
def routing_reply() -> RoutingDecisionOut:
    return RoutingDecisionOut(
        intent="should_i_apply",
        selected_capabilities=[
            "resume_analysis",
            "job_analysis",
            "skill_matching",
            "career_recommendation",
        ],
        reason="Fit plus a judgement.",
    )


class TestHealth:
    def test_is_reachable_without_a_token(self) -> None:
        # A platform health check cannot be expected to hold a secret.
        response = build(FakeProvider()).get("/v1/health")
        assert response.status_code == 200
        assert response.json()["status"] == "ok"

    def test_reports_provider_state_without_leaking_keys(self) -> None:
        body = build(FakeProvider()).get("/v1/health").json()
        assert body["provider_configured"] is True
        assert body["key_count"] == 2
        assert body["available_keys"] == 2
        assert body["capability_count"] == len(ALL_CAPABILITIES)
        assert "key" not in str(body).lower().replace("key_count", "").replace("available_keys", "")

    def test_answers_even_with_no_provider(self) -> None:
        response = build(provider=None).get("/v1/health")
        assert response.status_code == 200
        assert response.json()["provider_configured"] is False


class TestAuthorisation:
    def test_route_requires_a_token(self) -> None:
        response = build(FakeProvider()).post("/v1/route", json={"question": "hi"})
        assert response.status_code == 401
        assert response.json()["detail"]["code"] == "unauthorized"

    def test_wrong_token_is_rejected(self) -> None:
        response = build(FakeProvider()).post(
            "/v1/route",
            json={"question": "hi"},
            headers={"Authorization": "Bearer wrong"},
        )
        assert response.status_code == 401

    def test_non_bearer_scheme_is_rejected(self) -> None:
        response = build(FakeProvider()).post(
            "/v1/route",
            json={"question": "hi"},
            headers={"Authorization": f"Basic {TOKEN}"},
        )
        assert response.status_code == 401

    def test_unconfigured_service_refuses_rather_than_running_open(self) -> None:
        # The worst possible default here would be an unauthenticated public
        # Gemini proxy, so an absent token must close the service.
        response = build(FakeProvider(), token=None).post(
            "/v1/route",
            json={"question": "hi"},
            headers={"Authorization": "Bearer anything"},
        )
        assert response.status_code == 503
        assert response.json()["detail"]["code"] == "service_unconfigured"

    def test_capabilities_endpoint_requires_a_token(self) -> None:
        assert build(FakeProvider()).get("/v1/capabilities").status_code == 401


class TestCapabilities:
    def test_lists_the_whole_registry(self) -> None:
        response = build(FakeProvider()).get(
            "/v1/capabilities", headers={"Authorization": f"Bearer {TOKEN}"}
        )
        assert response.status_code == 200
        body = response.json()
        assert len(body) == len(ALL_CAPABILITIES)
        assert {item["capability"] for item in body} == {c.value for c in ALL_CAPABILITIES}

    def test_exposes_dependencies_so_the_ui_cannot_invent_them(self) -> None:
        body = build(FakeProvider()).get(
            "/v1/capabilities", headers={"Authorization": f"Bearer {TOKEN}"}
        ).json()
        matching = next(i for i in body if i["capability"] == "skill_matching")
        assert set(matching["depends_on"]) == {"resume_analysis", "job_analysis"}
        assert set(matching["requires"]) == {"job", "resume"}


class TestRouting:
    def test_returns_a_validated_decision(self, routing_reply) -> None:
        client = build(FakeProvider(reply=routing_reply))
        response = client.post(
            "/v1/route",
            json={"question": "Should I apply to this job?", "context": ["resume", "job"]},
            headers={"Authorization": f"Bearer {TOKEN}"},
        )
        assert response.status_code == 200
        body = response.json()

        assert body["intent"] == "should_i_apply"
        assert body["selected_capabilities"] == [
            "resume_analysis",
            "job_analysis",
            "skill_matching",
            "career_recommendation",
        ]
        # Every capability is accounted for, one way or the other.
        assert set(body["selected_capabilities"]) | set(body["rejected_capabilities"]) == {
            c.value for c in ALL_CAPABILITIES
        }
        assert "resume_optimization" in body["rejected_capabilities"]

    def test_execution_plan_orders_matching_after_its_inputs(self, routing_reply) -> None:
        client = build(FakeProvider(reply=routing_reply))
        body = client.post(
            "/v1/route",
            json={"question": "Should I apply?", "context": ["resume", "job"]},
            headers={"Authorization": f"Bearer {TOKEN}"},
        ).json()

        flat = [c for stage in body["execution_plan"] for c in stage]
        assert flat.index("skill_matching") > flat.index("resume_analysis")
        assert flat.index("skill_matching") > flat.index("job_analysis")

    def test_context_the_request_lacks_blocks_a_capability(self, routing_reply) -> None:
        # Same model reply, but no job attached: matching cannot run and must
        # be refused with a stated reason rather than failing mid-run.
        client = build(FakeProvider(reply=routing_reply))
        body = client.post(
            "/v1/route",
            json={"question": "Should I apply?", "context": ["resume"]},
            headers={"Authorization": f"Bearer {TOKEN}"},
        ).json()

        assert "skill_matching" in body["rejected_capabilities"]
        assert "missing job" in body["rejection_reasons"]["skill_matching"]

    def test_unknown_context_names_degrade_instead_of_failing(self, routing_reply) -> None:
        client = build(FakeProvider(reply=routing_reply))
        response = client.post(
            "/v1/route",
            json={"question": "Should I apply?", "context": ["resume", "job", "teleportation"]},
            headers={"Authorization": f"Bearer {TOKEN}"},
        )
        assert response.status_code == 200

    def test_usage_is_reported(self, routing_reply) -> None:
        client = build(FakeProvider(reply=routing_reply))
        body = client.post(
            "/v1/route",
            json={"question": "Should I apply?", "context": ["resume", "job"]},
            headers={"Authorization": f"Bearer {TOKEN}"},
        ).json()

        assert body["usage"]["llm_call_count"] == 1
        assert body["usage"]["input_tokens"] == 120

    def test_routing_uses_the_fast_model(self, routing_reply) -> None:
        provider = FakeProvider(reply=routing_reply)
        build(provider).post(
            "/v1/route",
            json={"question": "Should I apply?", "context": ["resume", "job"]},
            headers={"Authorization": f"Bearer {TOKEN}"},
        )
        assert provider.calls[0]["model"] == "fake-fast"

    def test_quota_exhaustion_is_429_with_retry_after(self, routing_reply) -> None:
        provider = FakeProvider(error=QuotaExhausted("At the limit.", retry_after_seconds=42))
        response = build(provider).post(
            "/v1/route",
            json={"question": "Should I apply?"},
            headers={"Authorization": f"Bearer {TOKEN}"},
        )
        assert response.status_code == 429
        assert response.json()["detail"]["code"] == "quota_exhausted"
        assert response.headers["Retry-After"] == "42"

    def test_provider_detail_never_reaches_the_client(self, routing_reply) -> None:
        secret_detail = "quotaMetric: generativelanguage.googleapis.com/project-12345"
        provider = FakeProvider(error=QuotaExhausted("At the limit.", detail=secret_detail))
        response = build(provider).post(
            "/v1/route",
            json={"question": "Should I apply?"},
            headers={"Authorization": f"Bearer {TOKEN}"},
        )
        assert "project-12345" not in response.text
        assert "quotaMetric" not in response.text

    def test_empty_question_is_rejected(self) -> None:
        response = build(FakeProvider()).post(
            "/v1/route",
            json={"question": "   "},
            headers={"Authorization": f"Bearer {TOKEN}"},
        )
        # Pydantic's min_length runs before any model call.
        assert response.status_code in (400, 422)

    def test_no_provider_reports_unavailable(self) -> None:
        response = build(provider=None).post(
            "/v1/route",
            json={"question": "hi"},
            headers={"Authorization": f"Bearer {TOKEN}"},
        )
        assert response.status_code == 503
        assert response.json()["detail"]["code"] == "provider_unavailable"
