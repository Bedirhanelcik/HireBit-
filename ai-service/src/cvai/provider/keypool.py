"""Gemini API key pool with per-key cooldown.

WHAT THIS IS FOR -- and what it is not
--------------------------------------
Keys issued under the SAME Google Cloud project share that project's quota.
Adding three such keys does not give three times the requests per minute; the
429 simply arrives through whichever key is asked next. This pool therefore
exists for *resilience*, not for multiplying quota:

  * a key that has been revoked, mistyped, or had its billing disabled stops
    taking traffic instead of failing every request;
  * a key that returns 429 is parked for a cooldown rather than hammered, which
    is what the provider's rate limiter is asking for;
  * when keys genuinely belong to separate projects, the pool uses that
    capacity -- but the code never assumes it.

Nothing here attempts to evade a provider limit. A pool where every key is
cooling down reports exhaustion honestly and the caller surfaces a "try again"
state, which is the correct outcome.

The pool is pure logic over an injected clock, so its behaviour is tested
deterministically without sleeping.
"""

from __future__ import annotations

import threading
from dataclasses import dataclass, field
from typing import Callable

#: How long a key sits out after the provider reports a rate limit. The free
#: tier replenishes per minute, so a little over a minute clears most cases
#: without parking a healthy key for long.
DEFAULT_RATE_LIMIT_COOLDOWN_SECONDS = 65.0

#: A key that fails authentication is almost certainly revoked or mistyped.
#: Retrying it on a one-minute cycle just produces noise, so it is parked for
#: much longer -- long enough that a deploy fixing the value will have landed.
DEFAULT_AUTH_FAILURE_COOLDOWN_SECONDS = 900.0


class NoKeyAvailable(RuntimeError):
    """Every key in the pool is currently cooling down."""

    def __init__(self, retry_after_seconds: float) -> None:
        super().__init__(
            f"All Gemini API keys are cooling down; retry in about "
            f"{retry_after_seconds:.0f}s."
        )
        self.retry_after_seconds = retry_after_seconds


@dataclass
class _KeyState:
    key: str
    #: Monotonic timestamp before which this key must not be used.
    available_at: float = 0.0
    success_count: int = 0
    failure_count: int = 0
    rate_limit_count: int = 0

    def label(self) -> str:
        """A stable, non-secret identifier for logs.

        Logging a key -- even partially -- is how secrets end up in a log
        aggregator. Only the last four characters are shown, which is enough to
        tell two keys apart when reading a trace and useless to an attacker.
        """
        return f"...{self.key[-4:]}" if len(self.key) >= 4 else "...."


@dataclass
class KeyPoolStats:
    total_keys: int
    available_keys: int
    usage: dict[str, dict[str, int]] = field(default_factory=dict)


class KeyPool:
    """Round-robin selection over healthy keys."""

    def __init__(
        self,
        keys: list[str],
        *,
        clock: Callable[[], float],
        rate_limit_cooldown: float = DEFAULT_RATE_LIMIT_COOLDOWN_SECONDS,
        auth_failure_cooldown: float = DEFAULT_AUTH_FAILURE_COOLDOWN_SECONDS,
    ) -> None:
        cleaned = [k.strip() for k in keys if k and k.strip()]
        if not cleaned:
            raise ValueError("KeyPool requires at least one non-empty API key.")

        # Duplicates would make one key take several turns in the rotation and
        # would be cooled down inconsistently (one copy parked, another live).
        deduped: list[str] = []
        seen: set[str] = set()
        for key in cleaned:
            if key not in seen:
                seen.add(key)
                deduped.append(key)

        self._states = [_KeyState(key=k) for k in deduped]
        self._clock = clock
        self._rate_limit_cooldown = rate_limit_cooldown
        self._auth_failure_cooldown = auth_failure_cooldown
        self._cursor = 0
        self._lock = threading.Lock()

    def __len__(self) -> int:
        return len(self._states)

    def acquire(self) -> str:
        """Return the next healthy key.

        Raises `NoKeyAvailable` with a realistic retry hint when all of them
        are parked, so the HTTP layer can answer 429 with a `Retry-After`
        instead of a blank failure.
        """
        with self._lock:
            now = self._clock()
            count = len(self._states)

            for offset in range(count):
                index = (self._cursor + offset) % count
                state = self._states[index]
                if state.available_at <= now:
                    # Advance past the key we are handing out so concurrent
                    # callers spread across the pool.
                    self._cursor = (index + 1) % count
                    return state.key

            soonest = min(s.available_at for s in self._states)
            raise NoKeyAvailable(retry_after_seconds=max(0.0, soonest - now))

    def report_success(self, key: str) -> None:
        with self._lock:
            state = self._find(key)
            if state is None:
                return
            state.success_count += 1
            # A success proves the key is healthy; clear any residual cooldown.
            state.available_at = 0.0

    def report_rate_limited(self, key: str, *, retry_after_seconds: float | None = None) -> None:
        """Park a key after a 429.

        `retry_after_seconds` comes from the provider when it supplies one --
        obeying the server's own number is both more correct and more polite
        than guessing.
        """
        with self._lock:
            state = self._find(key)
            if state is None:
                return
            state.rate_limit_count += 1
            cooldown = (
                retry_after_seconds
                if retry_after_seconds is not None and retry_after_seconds > 0
                else self._rate_limit_cooldown
            )
            state.available_at = self._clock() + cooldown

    def report_auth_failure(self, key: str) -> None:
        with self._lock:
            state = self._find(key)
            if state is None:
                return
            state.failure_count += 1
            state.available_at = self._clock() + self._auth_failure_cooldown

    def report_failure(self, key: str) -> None:
        """A non-retryable, non-auth error. Counted, but the key stays healthy:
        a malformed request is the caller's fault, not the key's."""
        with self._lock:
            state = self._find(key)
            if state is not None:
                state.failure_count += 1

    def stats(self) -> KeyPoolStats:
        with self._lock:
            now = self._clock()
            return KeyPoolStats(
                total_keys=len(self._states),
                available_keys=sum(1 for s in self._states if s.available_at <= now),
                usage={
                    s.label(): {
                        "success": s.success_count,
                        "failure": s.failure_count,
                        "rate_limited": s.rate_limit_count,
                    }
                    for s in self._states
                },
            )

    def _find(self, key: str) -> _KeyState | None:
        for state in self._states:
            if state.key == key:
                return state
        return None


def parse_keys(raw_pool: str | None, fallback: str | None = None) -> list[str]:
    """Read a comma-separated key list, falling back to a single key.

    Accepts both `GEMINI_API_KEYS` (the pool) and `GEMINI_API_KEY` (what the
    existing RAG service already uses) so an existing deployment keeps working
    without an environment change.
    """
    keys: list[str] = []
    if raw_pool:
        keys.extend(part.strip() for part in raw_pool.split(",") if part.strip())
    if not keys and fallback and fallback.strip():
        keys.append(fallback.strip())
    return keys
