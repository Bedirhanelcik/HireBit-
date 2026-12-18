"""What the provider learns from its own failures while it runs.

Two remedies, both applied automatically and both temporary:

* A model that keeps failing (quota spent, Gemini returning 5xx) is paused, so
  the next calls go straight to the fallback model instead of paying for a
  failed attempt first. The pause ends by itself, and one success clears it.
* When every call fails at the transport level (DNS, refused connection, no
  route) the service is treated as offline for a short while: calls fail at
  once with a clear reason instead of retrying with backoff into a network
  that is not there.

Every change of state is logged, so the log analyser can report what was done
and whether it helped.
"""

from __future__ import annotations

import logging
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass

logger = logging.getLogger(__name__)

#: Consecutive failures that pause a model.
MODEL_FAILURE_THRESHOLD = 3
MODEL_PAUSE_SECONDS = 300.0
#: Consecutive transport failures, across all models, that mean "offline".
OFFLINE_THRESHOLD = 3
OFFLINE_SECONDS = 30.0


@dataclass
class _ModelState:
    failures: int = 0
    paused_until: float = 0.0
    last_reason: str | None = None
    pauses: int = 0


class ProviderBreaker:
    def __init__(
        self,
        *,
        clock: Callable[[], float] = time.monotonic,
        failure_threshold: int = MODEL_FAILURE_THRESHOLD,
        pause_seconds: float = MODEL_PAUSE_SECONDS,
        offline_threshold: int = OFFLINE_THRESHOLD,
        offline_seconds: float = OFFLINE_SECONDS,
    ) -> None:
        self._clock = clock
        self._threshold = failure_threshold
        self._pause = pause_seconds
        self._offline_threshold = offline_threshold
        self._offline_seconds = offline_seconds
        self._models: dict[str, _ModelState] = {}
        self._transport_failures = 0
        self._offline_until = 0.0
        self._offline_events = 0
        self._lock = threading.Lock()

    # -- models ------------------------------------------------------------

    def order(self, models: list[str]) -> list[str]:
        """Healthy models first, in their configured order; paused ones last.

        Never empty: when every model is paused the original order stands,
        because refusing to try at all would turn a pause into an outage.
        """
        now = self._clock()
        with self._lock:
            healthy = [m for m in models if self._state(m).paused_until <= now]
            paused = [m for m in models if m not in healthy]
        return healthy + paused if healthy else list(models)

    def record_success(self, model: str) -> None:
        with self._lock:
            state = self._state(model)
            if state.paused_until or state.failures:
                if state.paused_until:
                    logger.info("Model %s answered again; its pause is lifted", model)
                state.failures = 0
                state.paused_until = 0.0
            self._transport_failures = 0
            self._offline_until = 0.0

    def record_failure(self, model: str, reason: str) -> None:
        """`reason` is an error code, never a provider message."""
        now = self._clock()
        with self._lock:
            state = self._state(model)
            state.failures += 1
            state.last_reason = reason
            if state.failures >= self._threshold and state.paused_until <= now:
                state.paused_until = now + self._pause
                state.pauses += 1
                logger.warning(
                    "Model %s paused for %ss after %s failures (%s)",
                    model, int(self._pause), state.failures, reason,
                )

    # -- network -----------------------------------------------------------

    def record_transport_failure(self) -> None:
        now = self._clock()
        with self._lock:
            self._transport_failures += 1
            if self._transport_failures >= self._offline_threshold and self._offline_until <= now:
                self._offline_until = now + self._offline_seconds
                self._offline_events += 1
                logger.error(
                    "Gemini unreachable %s times in a row; failing fast for %ss",
                    self._transport_failures, int(self._offline_seconds),
                )

    def offline(self) -> bool:
        with self._lock:
            return self._offline_until > self._clock()

    # -- reporting ---------------------------------------------------------

    def snapshot(self) -> dict[str, object]:
        now = self._clock()
        with self._lock:
            return {
                "offline": self._offline_until > now,
                "offline_seconds_left": max(0, round(self._offline_until - now)),
                "offline_events": self._offline_events,
                "models": [
                    {
                        "model": name,
                        "paused": state.paused_until > now,
                        "seconds_left": max(0, round(state.paused_until - now)),
                        "consecutive_failures": state.failures,
                        "last_reason": state.last_reason,
                        "pauses": state.pauses,
                    }
                    for name, state in sorted(self._models.items())
                ],
            }

    def _state(self, model: str) -> _ModelState:
        return self._models.setdefault(model, _ModelState())
