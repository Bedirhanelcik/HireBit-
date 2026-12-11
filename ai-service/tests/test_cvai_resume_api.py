"""Resume endpoints, over real documents.

The documents are real files and the scoring is the real scorer. The MODEL is
substituted, because a unit test must be deterministic and must not spend
quota -- but note what that substitution does and does not cover: it replaces
the extraction of structure from prose, and nothing else. The score is computed
by `scoring/ats.py` from whatever structure arrives, so a fake provider cannot
make the number agree with its factors; only correct code can.

The live path against the real model is exercised separately by
`scripts/resume_smoke.py`.
"""

from __future__ import annotations

import base64

import pytest
from fastapi.testclient import TestClient

from cvai.api.main import create_app
from tests.fixtures.team import TOOLS
from cvai.config import CvaiSettings
from tests.fixtures.team import TOOLS
from cvai.provider.errors import QuotaExhausted
from tests.fixtures.team import TOOLS
from cvai.resume.contracts import (
    ContactInfo,
    DocumentClassification,
    EducationEntry,
    ExperienceEntry,
    SkillMention,
    StructuredResume,
)
from tests.fixtures.team import TOOLS
from cvai.scoring.ats import verify_score
from tests.fixtures.documents import RESUME_LINES, make_docx, make_pdf
from tests.fixtures.team import TOOLS

TOKEN = "test-service-token"


def realistic_structure() -> StructuredResume:
    """The structure a correct parse of RESUME_LINES would produce.

    Written to match the fixture document, so the assertions below are about
    the pipeline rather than about invented content.
    """
    return StructuredResume(
        contact=ContactInfo(
            full_name="Deniz Kaya",
            email="deniz.kaya@example.com",
            phone="+90 555 010 2030",
            location="Istanbul, Turkiye",
        ),
        summary="Backend engineer with five years building Python services on Postgres.",
        experience=[
            ExperienceEntry(
                title="Senior Backend Engineer",
                company="Northwind Logistics",
                start_date="2022",
                end_date="Present",
                is_current=True,
                bullets=[
                    "Cut p99 order-dispatch latency by 43% by moving fan-out onto a queue.",
                    "Migrated 1,200,000 shipment records to Postgres with no downtime.",
                    "Reduced on-call pages by 60% after adding tracing to four services.",
                ],
            ),
            ExperienceEntry(
                title="Backend Engineer",
                company="Dataworks",
                start_date="2019",
                end_date="2022",
                bullets=[
                    "Built a REST API sustaining 40k requests per minute at peak.",
                    "Introduced contract tests that caught 12 breaking changes pre-release.",
                ],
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
            SkillMention(name="Python", evidence="building Python services"),
            SkillMention(name="FastAPI", evidence="Built a REST API"),
            SkillMention(name="PostgreSQL", evidence="Migrated 1,200,000 shipment records to Postgres"),
            SkillMention(name="Docker", evidence="containerised services"),
            SkillMention(name="Kubernetes", evidence="ran services on Kubernetes"),
            SkillMention(name="Redis", evidence="cached dispatch state in Redis"),
            SkillMention(name="Git", evidence="reviewed pull requests"),
            SkillMention(name="pytest", evidence="Introduced contract tests"),
        ],
    )


class ScriptedProvider:
    """Returns a scripted object per requested schema. Records every call."""

    fast_model = "fake-fast"
    default_model = "fake"

    def __init__(self, *, structure=None, is_resume=True, narrative=None, error=None):
        self._structure = structure if structure is not None else realistic_structure()
        self._is_resume = is_resume
        self._narrative = narrative
        self._error = error
        self.calls: list[str] = []

        class _Pool:
            def stats(self):
                from cvai.provider.keypool import KeyPoolStats

                return KeyPoolStats(total_keys=1, available_keys=1, usage={})

        self._pool = _Pool()

    def structured(self, *, system, prompt, schema, ledger=None, model=None, max_output_tokens=None):
        self.calls.append(schema.__name__)
        if self._error:
            raise self._error
        if ledger:
            ledger.record(model=model or "fake", input_tokens=100, output_tokens=50)

        if schema is DocumentClassification:
            return DocumentClassification(
                is_resume=self._is_resume,
                reason="" if self._is_resume else "This looks like lecture notes.",
                detected_kind=None if self._is_resume else "lecture_notes",
            )
        if schema is StructuredResume:
            return self._structure
        # ResumeNarrative
        if self._narrative is not None:
            return self._narrative
        return schema(
            strengths=["Quantified achievements throughout."],
            weaknesses=["No certifications listed."],
            recommendations=["Add a certifications section if you hold any."],
            missing_keywords=["Terraform"],
        )


def build(provider=None, token: str | None = TOKEN) -> TestClient:
    settings = CvaiSettings(
        cvai_service_token=token,
        gemini_api_keys="",
        gemini_api_key=None,
        _env_file=None,
    )
    app = create_app(settings=settings, provider=provider, include_rag=False, tools=TOOLS)
    return TestClient(app)


def auth() -> dict[str, str]:
    return {"Authorization": f"Bearer {TOKEN}"}


def b64(data: bytes) -> str:
    return base64.b64encode(data).decode()


class TestExtractEndpoint:
    def test_extracts_a_real_pdf(self) -> None:
        client = build(ScriptedProvider())
        response = client.post(
            "/v1/resume/extract",
            json={"filename": "resume.pdf", "content_base64": b64(make_pdf([RESUME_LINES]))},
            headers=auth(),
        )
        assert response.status_code == 200
        body = response.json()
        assert "DENIZ KAYA" in body["text"]
        assert body["page_count"] == 1
        assert body["word_count"] > 50

    def test_extracts_a_real_docx(self) -> None:
        client = build(ScriptedProvider())
        response = client.post(
            "/v1/resume/extract",
            json={"filename": "resume.docx", "content_base64": b64(make_docx(RESUME_LINES))},
            headers=auth(),
        )
        assert response.status_code == 200
        assert "Northwind Logistics" in response.json()["text"]

    def test_requires_a_service_token(self) -> None:
        response = build(ScriptedProvider()).post(
            "/v1/resume/extract",
            json={"filename": "r.pdf", "content_base64": b64(make_pdf([RESUME_LINES]))},
        )
        assert response.status_code == 401

    def test_reports_an_unusable_document_with_its_specific_reason(self) -> None:
        client = build(ScriptedProvider())
        response = client.post(
            "/v1/resume/extract",
            json={"filename": "scanned.pdf", "content_base64": b64(make_pdf([[]]))},
            headers=auth(),
        )
        assert response.status_code == 422
        # The code travels so the UI shows the specific sentence, not "failed".
        assert response.json()["detail"]["code"] == "no_text_layer"

    def test_rejects_invalid_base64(self) -> None:
        response = build(ScriptedProvider()).post(
            "/v1/resume/extract",
            json={"filename": "r.pdf", "content_base64": "not!valid!base64!"},
            headers=auth(),
        )
        assert response.status_code == 400
        assert response.json()["detail"]["code"] == "invalid_encoding"

    def test_refuses_an_oversized_payload_before_decoding_it(self) -> None:
        response = build(ScriptedProvider()).post(
            "/v1/resume/extract",
            json={"filename": "r.pdf", "content_base64": "A" * 20_000_000},
            headers=auth(),
        )
        assert response.status_code == 422

    def test_extraction_needs_no_model_provider(self) -> None:
        # Extraction is pure parsing. It must keep working when the AI provider
        # is unconfigured, so an upload is never blocked by a missing key.
        response = build(provider=None).post(
            "/v1/resume/extract",
            json={"filename": "resume.pdf", "content_base64": b64(make_pdf([RESUME_LINES]))},
            headers=auth(),
        )
        assert response.status_code == 200


class TestAnalyzeEndpoint:
    def test_full_pipeline_over_a_real_pdf(self) -> None:
        provider = ScriptedProvider()
        response = build(provider).post(
            "/v1/resume/analyze",
            json={"filename": "resume.pdf", "content_base64": b64(make_pdf([RESUME_LINES]))},
            headers=auth(),
        )
        assert response.status_code == 200
        body = response.json()

        assert body["is_resume"] is True
        assert body["structured"]["contact"]["full_name"] == "Deniz Kaya"
        assert body["extracted_text"] and "DENIZ KAYA" in body["extracted_text"]
        assert body["word_count"] > 50

        # Three model calls, in order: classify, parse, explain.
        assert provider.calls == ["DocumentClassification", "StructuredResume", "ResumeNarrative"]

    def test_the_returned_score_reconstructs_from_its_factors(self) -> None:
        # The property the whole design rests on, asserted at the API boundary
        # rather than only in the scorer's own tests.
        response = build(ScriptedProvider()).post(
            "/v1/resume/analyze",
            json={"text": "\n".join(RESUME_LINES)},
            headers=auth(),
        )
        ats = response.json()["ats"]
        assert verify_score(ats["score"], ats["factors"])
        assert ats["scoring_version"]
        assert len(ats["factors"]) == 7

    def test_every_factor_carries_a_human_readable_explanation(self) -> None:
        response = build(ScriptedProvider()).post(
            "/v1/resume/analyze", json={"text": "\n".join(RESUME_LINES)}, headers=auth()
        )
        for factor in response.json()["ats"]["factors"]:
            assert factor["label"].strip()
            assert factor["detail"].strip()
            assert 0.0 <= factor["raw_score"] <= 1.0

    def test_reports_a_non_resume_as_an_outcome_not_an_error(self) -> None:
        provider = ScriptedProvider(is_resume=False)
        response = build(provider).post(
            "/v1/resume/analyze",
            json={"text": "Chapter 4: the Krebs cycle. " + "Lecture content. " * 40},
            headers=auth(),
        )
        assert response.status_code == 200
        body = response.json()

        assert body["is_resume"] is False
        assert "lecture notes" in body["reason"].lower()
        assert body["ats"] is None
        assert body["structured"] is None
        # Nothing was spent beyond the classification itself.
        assert provider.calls == ["DocumentClassification"]

    def test_records_the_steps_that_actually_ran(self) -> None:
        response = build(ScriptedProvider()).post(
            "/v1/resume/analyze",
            json={"filename": "resume.pdf", "content_base64": b64(make_pdf([RESUME_LINES]))},
            headers=auth(),
        )
        steps = response.json()["steps"]
        actions = [s["action"] for s in steps]

        assert actions == [
            "extract_document",
            "classify_document",
            "parse_resume",
            "score_ats",
            "explain_assessment",
        ]
        # Sequence numbers are contiguous, so the UI cannot render a gap.
        assert [s["seq"] for s in steps] == [1, 2, 3, 4, 5]
        assert all(s["status"] == "ok" for s in steps)
        assert all(s["duration_ms"] is not None for s in steps)

    def test_a_non_resume_records_only_the_step_that_ran(self) -> None:
        # The trace must not imply work that never happened.
        response = build(ScriptedProvider(is_resume=False)).post(
            "/v1/resume/analyze", json={"text": "Not a resume. " * 40}, headers=auth()
        )
        assert [s["action"] for s in response.json()["steps"]] == ["classify_document"]

    def test_step_details_never_carry_resume_content(self) -> None:
        # agent_steps.detail is rendered in the UI and capped at 500 chars; it
        # must describe what happened, not what the document said.
        response = build(ScriptedProvider()).post(
            "/v1/resume/analyze",
            json={"filename": "resume.pdf", "content_base64": b64(make_pdf([RESUME_LINES]))},
            headers=auth(),
        )
        for step in response.json()["steps"]:
            detail = step["detail"] or ""
            assert "deniz.kaya@example.com" not in detail
            assert "+90 555" not in detail
            assert len(detail) <= 500

    def test_reports_usage(self) -> None:
        response = build(ScriptedProvider()).post(
            "/v1/resume/analyze", json={"text": "\n".join(RESUME_LINES)}, headers=auth()
        )
        usage = response.json()["usage"]
        assert usage["llm_call_count"] == 3
        assert usage["input_tokens"] == 300

    def test_job_skills_drive_the_keyword_alignment_factor(self) -> None:
        response = build(ScriptedProvider()).post(
            "/v1/resume/analyze",
            json={
                "text": "\n".join(RESUME_LINES),
                "job_skills": ["Python", "PostgreSQL", "Terraform", "Go"],
            },
            headers=auth(),
        )
        factor = next(
            f for f in response.json()["ats"]["factors"] if f["key"] == "keyword_alignment"
        )
        # Two of four requirements present in the parsed resume.
        assert factor["raw_score"] == pytest.approx(0.5)
        assert "2 of 4" in factor["detail"]

    def test_analysis_without_a_provider_reports_unavailable(self) -> None:
        response = build(provider=None).post(
            "/v1/resume/analyze", json={"text": "\n".join(RESUME_LINES)}, headers=auth()
        )
        assert response.status_code == 503
        assert response.json()["detail"]["code"] == "provider_unavailable"

    def test_quota_exhaustion_surfaces_as_429(self) -> None:
        provider = ScriptedProvider(error=QuotaExhausted("At the limit.", retry_after_seconds=30))
        response = build(provider).post(
            "/v1/resume/analyze", json={"text": "\n".join(RESUME_LINES)}, headers=auth()
        )
        assert response.status_code == 429
        assert response.headers["Retry-After"] == "30"

    def test_requires_text_or_a_file(self) -> None:
        response = build(ScriptedProvider()).post("/v1/resume/analyze", json={}, headers=auth())
        assert response.status_code == 400
        assert response.json()["detail"]["code"] == "invalid_request"

    def test_whitespace_only_text_is_treated_as_absent(self) -> None:
        response = build(ScriptedProvider()).post(
            "/v1/resume/analyze", json={"text": "    \n  "}, headers=auth()
        )
        assert response.status_code == 400

    def test_an_unusable_upload_fails_before_any_model_call(self) -> None:
        provider = ScriptedProvider()
        response = build(provider).post(
            "/v1/resume/analyze",
            json={"filename": "scanned.pdf", "content_base64": b64(make_pdf([[]]))},
            headers=auth(),
        )
        assert response.status_code == 422
        assert response.json()["detail"]["code"] == "no_text_layer"
        # No quota spent on a document that could not be read.
        assert provider.calls == []

    def test_requires_a_service_token(self) -> None:
        response = build(ScriptedProvider()).post(
            "/v1/resume/analyze", json={"text": "\n".join(RESUME_LINES)}
        )
        assert response.status_code == 401


class TestNarrativeGrounding:
    def test_a_failed_narrative_does_not_lose_the_analysis(self) -> None:
        """An unparseable explanation degrades the page, it does not fail it.

        The score and its factors stand on their own. Returning a fabricated
        narrative to fill the gap would be worse than returning none.
        """
        from cvai.provider.errors import InvalidModelOutput

        class NarrativeFails(ScriptedProvider):
            def structured(self, *, schema, **kwargs):
                if schema.__name__ == "ResumeNarrative":
                    raise InvalidModelOutput("bad shape")
                return super().structured(schema=schema, **kwargs)

        response = build(NarrativeFails()).post(
            "/v1/resume/analyze", json={"text": "\n".join(RESUME_LINES)}, headers=auth()
        )
        assert response.status_code == 200
        body = response.json()

        assert body["ats"] is not None
        assert verify_score(body["ats"]["score"], body["ats"]["factors"])
        assert body["narrative"]["strengths"] == []
        # And the trace says so, rather than implying the step succeeded.
        explain = next(s for s in body["steps"] if s["action"] == "explain_assessment")
        assert explain["status"] == "empty"
