"""POST /v1/run: one request, carried out by the whole team."""

from __future__ import annotations

import base64
import binascii
import time
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field, field_validator, model_validator

from cvai.agents.job import IMAGE_TYPES
from cvai.api.auth import require_service_token
from cvai.api.limits import require_ai_allowance
from cvai.capabilities import Capability
from cvai.contracts.interview import ConfirmedCompetency, InterviewAnswer
from cvai.contracts.job import StructuredJob
from cvai.orchestrator.graph import run
from cvai.orchestrator.state import UploadedFile
from cvai.provider.gemini import MediaPart
from cvai.resume.contracts import ContactInfo, StructuredResume
from cvai.resume.extraction import MAX_BYTES

router = APIRouter(prefix="/v1", tags=["run"])


class Document(BaseModel):
    """Text, or a file to read it from."""

    text: str | None = Field(default=None, max_length=200_000)
    filename: str | None = Field(default=None, max_length=400)
    content_base64: str | None = Field(default=None, max_length=(MAX_BYTES * 4) // 3 + 1024)

    @field_validator("text")
    @classmethod
    def _blank_is_absent(cls, value: str | None) -> str | None:
        return (value or "").strip() or None

    def _has_content(self) -> bool:
        return bool(self.text or (self.filename and self.content_base64))


class ResumeInput(Document):
    #: A resume parsed earlier. Saves the calls that would parse it again.
    structured: StructuredResume | None = None

    @model_validator(mode="after")
    def _not_empty(self) -> "ResumeInput":
        if not (self._has_content() or self.structured):
            raise ValueError("resume needs text, structured, or filename with content_base64")
        return self


class JobInput(Document):
    structured: StructuredJob | None = None
    #: One of the listings from a job search.
    job_id: str | None = Field(default=None, max_length=64)
    #: Set for a screenshot of the posting; `content_base64` is then the image.
    image_type: str | None = None

    @model_validator(mode="after")
    def _not_empty(self) -> "JobInput":
        if self.image_type is not None:
            if self.image_type not in IMAGE_TYPES:
                raise ValueError(f"image_type must be one of {', '.join(sorted(IMAGE_TYPES))}")
            if not self.content_base64:
                raise ValueError("image_type needs content_base64")
        elif not (self._has_content() or self.structured or self.job_id):
            raise ValueError("job needs job_id, text, structured, an image, or filename with content_base64")
        return self


class RunRequest(BaseModel):
    question: str = Field(min_length=1, max_length=4000)
    #: Taken by the web server from its verified session, never from the browser.
    user_id: str | None = Field(default=None, max_length=64)
    thread_id: str | None = Field(default=None, max_length=128)
    language: Literal["tr", "en"] = "tr"
    resume: ResumeInput | None = None
    job: JobInput | None = None
    interview_answers: list[InterviewAnswer] = Field(default_factory=list, max_length=40)
    confirmed_competencies: list[ConfirmedCompetency] = Field(default_factory=list, max_length=5)
    #: For a first resume, where there is no document to read these from.
    contact: ContactInfo | None = None
    #: For experiments: {"memory": false} or {"episodes": false} switches one off.
    flags: dict[Literal["memory", "episodes"], bool] = Field(default_factory=dict)
    #: Skips the router when the button pressed already says what is wanted.
    capabilities: list[Capability] | None = Field(default=None, min_length=1, max_length=12)

    @field_validator("question")
    @classmethod
    def _question_has_content(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("question must contain more than whitespace")
        return value.strip()


class Outcome(BaseModel):
    status: Literal["ok", "empty", "failed", "skipped"]
    code: str | None = None
    message: str | None = None


class RunResponse(BaseModel):
    run_id: str
    thread_id: str
    #: `partial` means some agents delivered and some did not; see `outcomes`.
    status: Literal["succeeded", "partial", "failed"]
    decision: dict[str, Any]
    executed_plan: list[list[str]]
    outputs: dict[str, Any]
    outcomes: dict[str, Outcome]
    steps: list[dict[str, Any]]
    usage: dict[str, Any]


def _bad_request(status: int, code: str, message: str) -> HTTPException:
    return HTTPException(status_code=status, detail={"code": code, "message": message})


def _decode(content: str) -> bytes:
    try:
        return base64.b64decode(content, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise _bad_request(
            400, "invalid_encoding", "The file payload was not valid base64."
        ) from exc


def _prepare(
    payload: RunRequest,
) -> tuple[dict[str, Any], dict[str, UploadedFile], MediaPart | None]:
    files = {
        kind: UploadedFile(document.filename, document.content_base64)
        for kind, document in (("resume", payload.resume), ("job", payload.job))
        if document and not document.text and document.filename and document.content_base64
    }
    inputs: dict[str, Any] = {
        "interview_answers": [a.model_dump(mode="json") for a in payload.interview_answers],
        "confirmed_competencies": [c.model_dump(mode="json") for c in payload.confirmed_competencies],
        "contact": payload.contact.model_dump() if payload.contact else None,
    }
    if payload.resume:
        given = payload.resume
        inputs["resume"] = {
            "text": given.text,
            "structured": given.structured.model_dump() if given.structured else None,
        }

    image = None
    if payload.job:
        given_job = payload.job
        if given_job.image_type and given_job.content_base64:
            files.pop("job", None)
            image = MediaPart(_decode(given_job.content_base64), given_job.image_type)
        inputs["job"] = {
            "text": given_job.text,
            "job_id": given_job.job_id,
            "structured": (
                given_job.structured.model_dump(mode="json") if given_job.structured else None
            ),
            "has_image": image is not None,
        }
    return inputs, files, image


def _flags(payload: RunRequest, request: Request) -> dict[str, bool]:
    """The caller's flags, plus economy mode when the log analyser turned it on."""
    flags: dict[str, bool] = dict(payload.flags)
    ops = getattr(request.app.state, "ops", None)
    if ops is not None and ops.economy_active():
        flags["economy"] = True
    return flags


@router.post("/run", response_model=RunResponse)
async def run_request(
    payload: RunRequest,
    request: Request,
    _: None = Depends(require_service_token),
    __: None = Depends(require_ai_allowance),
) -> RunResponse:
    """Plan the request, run the agents it needs, return what each produced.

    An agent failing is reported inside a 200, because the others' results are
    still worth showing. Only a request that cannot be planned is an error.
    """
    team = request.app.state.team
    if team is None:
        raise _bad_request(
            503, "provider_unavailable", "The AI service has no model provider configured."
        )

    started = time.perf_counter()
    inputs, files, image = await run_in_threadpool(_prepare, payload)
    result = await run_in_threadpool(
        run,
        payload.question,
        team=team,
        inputs=inputs,
        files=files,
        job_image=image,
        user_id=payload.user_id,
        thread_id=payload.thread_id,
        language=payload.language,
        capabilities=[c.value for c in payload.capabilities] if payload.capabilities else None,
        graph=request.app.state.graph,
        flags=_flags(payload, request),
    )
    duration = int((time.perf_counter() - started) * 1000)
    await run_in_threadpool(
        request.app.state.run_store.save, result, user_id=payload.user_id, duration_ms=duration
    )
    return RunResponse(**vars(result))
