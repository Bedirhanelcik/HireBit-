"""Resume endpoints.

One request does extraction, classification, parsing, scoring and explanation,
and returns everything the caller needs to persist. Splitting them across
several HTTP calls would mean the extracted text crossing the wire twice and
the Next.js server holding partial state between them.
"""

from __future__ import annotations

import base64
import logging

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, field_validator

from cvai.agents.resume import analyze_resume
from cvai.api.auth import require_service_token
from cvai.api.limits import require_ai_allowance
from cvai.observability import RunRecorder
from cvai.provider.gemini import UsageLedger
from cvai.resume.extraction import MAX_BYTES, ExtractionError, extract_document

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/v1/resume", tags=["resume"])


def _require_provider(request: Request):
    provider = getattr(request.app.state, "provider", None)
    if provider is None:
        raise HTTPException(
            status_code=503,
            detail={
                "code": "provider_unavailable",
                "message": "The AI service has no model provider configured.",
            },
        )
    return provider


class ExtractRequest(BaseModel):
    filename: str = Field(min_length=1, max_length=400)
    #: Base64 is used rather than multipart because this is a server-to-server
    #: hop with one small file; multipart would add a parser for no benefit.
    content_base64: str = Field(min_length=1)

    @field_validator("content_base64")
    @classmethod
    def _within_size_limit(cls, value: str) -> str:
        # Base64 inflates by about 4/3. Checking before decoding means an
        # oversized payload is refused without allocating it.
        if len(value) > (MAX_BYTES * 4) // 3 + 1024:
            raise ValueError("content exceeds the maximum upload size")
        return value


class ExtractResponse(BaseModel):
    text: str
    page_count: int
    word_count: int


@router.post("/extract", response_model=ExtractResponse)
async def extract(
    payload: ExtractRequest,
    request: Request,
    _: None = Depends(require_service_token),
) -> ExtractResponse:
    """Document bytes to text. No model involved, so no key is needed."""
    try:
        data = base64.b64decode(payload.content_base64, validate=True)
    except Exception as exc:
        raise HTTPException(
            status_code=400,
            detail={"code": "invalid_encoding", "message": "The file payload was not valid base64."},
        ) from exc

    try:
        result = await run_in_threadpool(extract_document, data, payload.filename)
    except ExtractionError as exc:
        # 422: the request was well formed, the document was not usable. The
        # code travels so the UI can show the specific sentence rather than a
        # generic failure.
        raise HTTPException(
            status_code=422, detail={"code": exc.code, "message": exc.message}
        ) from exc

    return ExtractResponse(**result.as_dict())  # type: ignore[arg-type]


class AnalyzeRequest(BaseModel):
    #: Either supply text directly, or a file to extract first.
    text: str | None = Field(default=None, max_length=200_000)
    filename: str | None = Field(default=None, max_length=400)
    content_base64: str | None = None
    #: When analysing against a specific role, its required skills. Drives the
    #: keyword_alignment factor; omitted, that factor measures corroboration.
    job_skills: list[str] = Field(default_factory=list, max_length=100)

    @field_validator("text")
    @classmethod
    def _text_has_content(cls, value: str | None) -> str | None:
        if value is None:
            return None
        return value.strip() or None


class AnalyzeResponse(BaseModel):
    is_resume: bool
    reason: str | None = None
    detected_kind: str | None = None
    extracted_text: str | None = None
    page_count: int | None = None
    word_count: int | None = None
    structured: dict | None = None
    ats: dict | None = None
    narrative: dict | None = None
    steps: list[dict]
    usage: dict


@router.post("/analyze", response_model=AnalyzeResponse)
async def analyze(
    payload: AnalyzeRequest,
    request: Request,
    _: None = Depends(require_service_token),
    __: None = Depends(require_ai_allowance),
) -> AnalyzeResponse:
    """Extract (if needed), classify, parse, score and explain.

    A document that is not a resume returns 200 with `is_resume: false` and a
    reason. That is an outcome, not an error: the caller shows the reason, and
    nothing was spent on parsing or scoring.
    """
    provider = _require_provider(request)
    recorder = RunRecorder()
    ledger = UsageLedger()

    text = payload.text
    page_count: int | None = None
    word_count: int | None = None

    if not text:
        if not payload.content_base64 or not payload.filename:
            raise HTTPException(
                status_code=400,
                detail={
                    "code": "invalid_request",
                    "message": "Provide either text, or filename together with content_base64.",
                },
            )
        try:
            data = base64.b64decode(payload.content_base64, validate=True)
        except Exception as exc:
            raise HTTPException(
                status_code=400,
                detail={"code": "invalid_encoding", "message": "The file payload was not valid base64."},
            ) from exc

        with recorder.timed(agent="resume", action="extract_document") as tracked:
            try:
                extracted = await run_in_threadpool(extract_document, data, payload.filename)
            except ExtractionError as exc:
                tracked.detail = exc.code
                raise HTTPException(
                    status_code=422, detail={"code": exc.code, "message": exc.message}
                ) from exc
            tracked.detail = (
                f"Read {extracted.word_count} words from {extracted.page_count} page(s)."
            )

        text = extracted.text
        page_count = extracted.page_count
        word_count = extracted.word_count

    result = await run_in_threadpool(
        analyze_resume,
        text,
        provider=provider,
        job_skills=payload.job_skills or None,
        ledger=ledger,
        recorder=recorder,
    )

    return AnalyzeResponse(
        is_resume=bool(result.get("is_resume")),
        reason=result.get("reason"),
        detected_kind=result.get("detected_kind"),
        # Returned so the caller can persist it as the version's text without a
        # second extraction pass.
        extracted_text=text if result.get("is_resume") else None,
        page_count=page_count,
        word_count=word_count or (len(text.split()) if text else None),
        structured=result.get("structured"),
        ats=result.get("ats"),
        narrative=result.get("narrative"),
        steps=recorder.as_dicts(),
        usage=ledger.snapshot(),
    )
