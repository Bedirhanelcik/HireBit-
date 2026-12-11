"""The Job Agent: a posting, as text or as a picture, into structure."""

from __future__ import annotations

from cvai.capabilities import Agent, Capability
from cvai.contracts.job import StructuredJob
from cvai.observability import RunRecorder, optional_step
from cvai.prompts import load_prompt
from cvai.provider.gemini import AIProvider, MediaPart, UsageLedger

#: Postings are short. This bounds what a pasted web page can cost.
MAX_INPUT_CHARS = 40_000

IMAGE_TYPES = {"image/png", "image/jpeg", "image/webp"}


class JobAgent:
    def __init__(self, provider: AIProvider) -> None:
        self._provider = provider

    def parse(
        self,
        text: str | None = None,
        *,
        image: MediaPart | None = None,
        ledger: UsageLedger | None = None,
        recorder: RunRecorder | None = None,
    ) -> StructuredJob:
        if not text and image is None:
            raise ValueError("A posting needs text or an image")

        prompt = (
            f"Posting:\n{text[:MAX_INPUT_CHARS]}" if text else "The posting is in the attached image."
        )
        # Passed only when there is one, so providers without image support
        # keep working for text.
        extra = {"media": image} if image is not None else {}

        with optional_step(
            recorder, agent=Agent.JOB, action="parse_job", capability=Capability.JOB_ANALYSIS
        ) as tracked:
            job = self._provider.structured(
                system=load_prompt("job", "parse"),
                prompt=prompt,
                schema=StructuredJob,
                ledger=ledger,
                max_output_tokens=3072,
                **extra,
            )
            if job.is_job_posting:
                tracked.detail = (
                    f"Found {len(job.required_skills)} required and "
                    f"{len(job.preferred_skills)} preferred skill(s)."
                )
            else:
                tracked.status = "empty"
                tracked.detail = "Not a job posting."
        return job
