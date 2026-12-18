"""Normalised AI-provider errors.

The rest of the system reasons about these four classes and never about the
provider SDK's exception hierarchy. That matters for two reasons:

  * a provider's raw 429 body is a ~1200-character JSON blob naming quota
    metrics, project numbers and documentation links. It is unreadable to a
    user and leaks infrastructure detail, so it is logged and never forwarded.
  * swapping or adding a provider later should not ripple through the agents.
"""

from __future__ import annotations


class AIError(RuntimeError):
    """Base class. Carries a short, user-safe message and a stable code."""

    code = "ai_error"
    #: Whether the same call, unchanged, could plausibly succeed later.
    retryable = False

    def __init__(self, message: str, *, detail: str | None = None) -> None:
        super().__init__(message)
        self.message = message
        #: Operator-facing context. Logged; never returned over HTTP.
        self.detail = detail


class QuotaExhausted(AIError):
    """Every key is rate-limited or the provider refused on quota grounds.

    Explicitly NOT a system fault: the correct response is to wait, and the UI
    says so rather than showing a generic failure.
    """

    code = "quota_exhausted"
    retryable = True

    def __init__(self, message: str, *, retry_after_seconds: float | None = None, detail: str | None = None) -> None:
        super().__init__(message, detail=detail)
        self.retry_after_seconds = retry_after_seconds


class ProviderUnavailable(AIError):
    """A 5xx, a timeout, or a transport failure. Retrying is reasonable."""

    code = "provider_unavailable"
    retryable = True


class ModelOverloaded(ProviderUnavailable):
    """One model kept answering 5xx (e.g. 503 "high demand"). Another model may still work."""


class InvalidModelOutput(AIError):
    """The model answered, but not in the shape the caller requires.

    Distinct from `ProviderUnavailable` on purpose: the call succeeded, so
    retrying the identical prompt tends to fail the same way. The caller
    usually wants to fall back to a safe default rather than loop.
    """

    code = "invalid_model_output"
    retryable = False


class ProviderMisconfigured(AIError):
    """No usable key, or a key the provider rejected as invalid.

    Retrying cannot help; a human has to change configuration.
    """

    code = "provider_misconfigured"
    retryable = False
