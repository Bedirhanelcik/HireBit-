"""The single place the CV.AI platform talks to Gemini.

Every agent calls `AIProvider.structured()` or `.text()`. No agent constructs a
client, picks a model, handles a 429, or parses JSON out of prose. That is the
whole point of the abstraction: the previous generation of this product had
three route handlers using two different SDKs with three different error
behaviours, and a model list hard-coded in one of them.

What this guarantees to callers:

  * **Structured output.** A Pydantic schema goes in; a validated instance
    comes out, or `InvalidModelOutput` is raised. Nothing downstream strips
    code fences and hopes `json.loads` works.
  * **Normalised errors.** Four classes (see `errors.py`), never the SDK's.
  * **Key rotation and cooldown.** A 429 parks that key and the call moves on
    to the next healthy one.
  * **Usage accounting.** Token counts and call counts accumulate on a
    `UsageLedger` the orchestrator attaches to the ai_run row.
"""

from __future__ import annotations

import logging
import random
import re
import threading
import time
from dataclasses import dataclass, field
from typing import Callable, TypeVar

from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel, ValidationError

from cvai.provider.errors import (
    InvalidModelOutput,
    ProviderMisconfigured,
    ProviderUnavailable,
    QuotaExhausted,
)
from cvai.provider.keypool import KeyPool, NoKeyAvailable

logger = logging.getLogger(__name__)

TModel = TypeVar("TModel", bound=BaseModel)

#: Attempts per call, across keys. Three is enough to ride out a transient 5xx
#: and to step past one rate-limited key without turning a user-facing request
#: into a minute-long wait.
DEFAULT_MAX_ATTEMPTS = 3
DEFAULT_BASE_BACKOFF_SECONDS = 1.5
DEFAULT_MAX_BACKOFF_SECONDS = 20.0

#: Gemini reports a suggested wait inside the 429 body rather than in a header.
_RETRY_AFTER_RE = re.compile(r"retryDelay['\"]?\s*:\s*['\"]?(\d+(?:\.\d+)?)s", re.IGNORECASE)


@dataclass(frozen=True)
class MediaPart:
    """An image or document sent alongside the prompt."""

    data: bytes
    mime_type: str


@dataclass
class UsageLedger:
    """Accumulates what one logical operation cost.

    Deliberately holds counts only: no prompts, no completions, no resume text.
    This object's contents end up in `ai_runs`, which the user can read.
    """

    call_count: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    retry_count: int = 0
    models_used: set[str] = field(default_factory=set)
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    def record(self, *, model: str, input_tokens: int, output_tokens: int) -> None:
        with self._lock:
            self.call_count += 1
            self.input_tokens += input_tokens
            self.output_tokens += output_tokens
            self.models_used.add(model)

    def record_retry(self) -> None:
        with self._lock:
            self.retry_count += 1

    def snapshot(self) -> dict[str, object]:
        with self._lock:
            return {
                "llm_call_count": self.call_count,
                "input_tokens": self.input_tokens,
                "output_tokens": self.output_tokens,
                "retry_count": self.retry_count,
                "models": sorted(self.models_used),
            }


class AIProvider:
    """Gemini access for the whole platform."""

    def __init__(
        self,
        key_pool: KeyPool,
        *,
        client_factory: Callable[[str], object],
        default_model: str = "gemini-2.5-flash",
        fast_model: str | None = None,
        temperature: float = 0.0,
        max_output_tokens: int = 2048,
        max_attempts: int = DEFAULT_MAX_ATTEMPTS,
        sleep: Callable[[float], None] = time.sleep,
    ) -> None:
        self._pool = key_pool
        self._client_factory = client_factory
        self._clients: dict[str, object] = {}
        self._clients_lock = threading.Lock()
        self.default_model = default_model
        # Routing and short classification steps do not need the strongest
        # model. Falls back to the default when unset so a deployment can
        # ignore the distinction entirely.
        self.fast_model = fast_model or default_model
        self._temperature = temperature
        self._max_output_tokens = max_output_tokens
        self._max_attempts = max(1, max_attempts)
        self._sleep = sleep

    def _client(self, key: str) -> object:
        """One client per key, reused. Constructing a client per request adds
        TLS setup to every call for no benefit."""
        with self._clients_lock:
            client = self._clients.get(key)
            if client is None:
                client = self._client_factory(key)
                self._clients[key] = client
            return client

    def structured(
        self,
        *,
        system: str,
        prompt: str,
        schema: type[TModel],
        ledger: UsageLedger | None = None,
        model: str | None = None,
        max_output_tokens: int | None = None,
        media: MediaPart | None = None,
    ) -> TModel:
        """Ask for a validated instance of `schema`.

        `response_schema` constrains generation at the provider, and the result
        is validated again here — the SDK's own parse can come back None when
        the model is truncated, and a silently-None result would otherwise
        become a confident default further up.
        """
        response = self._generate(
            system=system,
            prompt=prompt,
            schema=schema,
            ledger=ledger,
            model=model,
            max_output_tokens=max_output_tokens,
            media=media,
        )

        parsed = getattr(response, "parsed", None)
        if isinstance(parsed, schema):
            return parsed

        # Fall back to validating the raw text: a response can be well-formed
        # JSON that the SDK did not attach to `.parsed`.
        raw = (getattr(response, "text", "") or "").strip()
        if raw:
            try:
                return schema.model_validate_json(raw)
            except ValidationError as exc:
                raise InvalidModelOutput(
                    "The model returned a response that did not match the required structure.",
                    detail=f"{schema.__name__}: {exc}",
                ) from exc

        raise InvalidModelOutput(
            "The model returned an empty response.",
            detail=f"schema={schema.__name__}",
        )

    def text(
        self,
        *,
        system: str,
        prompt: str,
        ledger: UsageLedger | None = None,
        model: str | None = None,
        max_output_tokens: int | None = None,
    ) -> str:
        response = self._generate(
            system=system,
            prompt=prompt,
            schema=None,
            ledger=ledger,
            model=model,
            max_output_tokens=max_output_tokens,
        )
        return (getattr(response, "text", "") or "").strip()

    # -- internals ---------------------------------------------------------

    def _generate(
        self,
        *,
        system: str,
        prompt: str,
        schema: type[BaseModel] | None,
        ledger: UsageLedger | None,
        model: str | None,
        max_output_tokens: int | None,
        media: MediaPart | None = None,
    ):
        model_name = model or self.default_model
        contents: object = prompt
        if media is not None:
            contents = [
                types.Part.from_bytes(data=media.data, mime_type=media.mime_type),
                prompt,
            ]
        config = self._build_config(system, schema, max_output_tokens)

        last_error: Exception | None = None
        backoff = DEFAULT_BASE_BACKOFF_SECONDS

        for attempt in range(1, self._max_attempts + 1):
            try:
                key = self._pool.acquire()
            except NoKeyAvailable as exc:
                # Every key parked. Honest answer: wait.
                raise QuotaExhausted(
                    "The AI service is at its usage limit right now. Please try again shortly.",
                    retry_after_seconds=exc.retry_after_seconds,
                    detail=str(exc),
                ) from exc

            try:
                client = self._client(key)
                response = client.models.generate_content(  # type: ignore[attr-defined]
                    model=model_name, contents=contents, config=config
                )
            except genai_errors.APIError as exc:
                status = getattr(exc, "code", None)
                last_error = exc

                if status == 429:
                    retry_after = _parse_retry_after(str(exc))
                    self._pool.report_rate_limited(key, retry_after_seconds=retry_after)
                    logger.warning(
                        "Gemini rate limited (model=%s, attempt=%s/%s)",
                        model_name, attempt, self._max_attempts,
                    )
                    if ledger:
                        ledger.record_retry()
                    # Another key may be healthy, so do not sleep before
                    # trying one -- only back off if this was the last key.
                    if attempt < self._max_attempts:
                        continue
                    raise QuotaExhausted(
                        "The AI service is at its usage limit right now. Please try again shortly.",
                        retry_after_seconds=retry_after,
                        detail=_truncate(str(exc)),
                    ) from exc

                if status in (401, 403):
                    self._pool.report_auth_failure(key)
                    logger.error("Gemini rejected a key as unauthorised (model=%s)", model_name)
                    if attempt < self._max_attempts and len(self._pool) > 1:
                        continue
                    raise ProviderMisconfigured(
                        "The AI service is not configured correctly.",
                        detail=_truncate(str(exc)),
                    ) from exc

                if status is not None and status >= 500:
                    self._pool.report_failure(key)
                    if ledger:
                        ledger.record_retry()
                    if attempt < self._max_attempts:
                        self._sleep(_jittered(backoff))
                        backoff = min(backoff * 2, DEFAULT_MAX_BACKOFF_SECONDS)
                        continue
                    raise ProviderUnavailable(
                        "The AI service is temporarily unavailable. Trying again usually works.",
                        detail=_truncate(str(exc)),
                    ) from exc

                # 4xx that is not quota or auth: the request itself is wrong,
                # and repeating it verbatim will fail identically.
                self._pool.report_failure(key)
                raise ProviderUnavailable(
                    "The AI service rejected the request.",
                    detail=_truncate(str(exc)),
                ) from exc

            except Exception as exc:  # transport errors, timeouts, DNS
                last_error = exc
                self._pool.report_failure(key)
                if ledger:
                    ledger.record_retry()
                if attempt < self._max_attempts:
                    self._sleep(_jittered(backoff))
                    backoff = min(backoff * 2, DEFAULT_MAX_BACKOFF_SECONDS)
                    continue
                raise ProviderUnavailable(
                    "The AI service could not be reached.",
                    detail=_truncate(str(exc)),
                ) from exc

            self._pool.report_success(key)
            if ledger:
                usage = getattr(response, "usage_metadata", None)
                ledger.record(
                    model=model_name,
                    input_tokens=int(getattr(usage, "prompt_token_count", 0) or 0) if usage else 0,
                    output_tokens=int(getattr(usage, "candidates_token_count", 0) or 0) if usage else 0,
                )
            return response

        raise ProviderUnavailable(
            "The AI service could not be reached.",
            detail=_truncate(str(last_error)) if last_error else None,
        )

    def _build_config(
        self, system: str, schema: type[BaseModel] | None, max_output_tokens: int | None
    ):
        kwargs: dict[str, object] = {
            "system_instruction": system,
            "temperature": self._temperature,
            "max_output_tokens": max_output_tokens or self._max_output_tokens,
            # No tools are declared here -- the orchestrator does its own
            # routing -- and leaving automatic function calling on makes the
            # SDK emit a warning on every schema-constrained request.
            "automatic_function_calling": types.AutomaticFunctionCallingConfig(disable=True),
        }
        if schema is not None:
            kwargs["response_mime_type"] = "application/json"
            kwargs["response_schema"] = schema
        return types.GenerateContentConfig(**kwargs)


def _jittered(delay: float) -> float:
    """Full-jitter backoff: several agents failing at once must not retry in
    lockstep and reproduce the burst that caused the failure."""
    return random.uniform(0, delay)


def _parse_retry_after(message: str) -> float | None:
    match = _RETRY_AFTER_RE.search(message)
    if not match:
        return None
    try:
        return float(match.group(1))
    except ValueError:
        return None


def _truncate(text: str, limit: int = 400) -> str:
    text = " ".join(text.split())
    return text if len(text) <= limit else text[: limit - 1] + "…"
