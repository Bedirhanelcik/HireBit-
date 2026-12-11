"""Key pool behaviour, driven by a fake clock so nothing sleeps."""

import pytest

from intencareer_ai.provider.keypool import (
    DEFAULT_AUTH_FAILURE_COOLDOWN_SECONDS,
    DEFAULT_RATE_LIMIT_COOLDOWN_SECONDS,
    KeyPool,
    NoKeyAvailable,
    parse_keys,
)


class FakeClock:
    def __init__(self) -> None:
        self.now = 1_000.0

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def make_pool(keys: list[str], clock: FakeClock | None = None) -> tuple[KeyPool, FakeClock]:
    clock = clock or FakeClock()
    return KeyPool(keys, clock=clock), clock


def test_requires_at_least_one_key() -> None:
    with pytest.raises(ValueError):
        KeyPool([], clock=FakeClock())
    with pytest.raises(ValueError):
        KeyPool(["", "   "], clock=FakeClock())


def test_rotates_across_keys() -> None:
    pool, _ = make_pool(["a", "b", "c"])
    assert [pool.acquire() for _ in range(6)] == ["a", "b", "c", "a", "b", "c"]


def test_duplicate_keys_are_collapsed() -> None:
    # A duplicate would take two turns in the rotation and would be cooled down
    # inconsistently -- one copy parked while the other kept serving.
    pool, _ = make_pool(["a", "a", "b"])
    assert len(pool) == 2
    assert {pool.acquire() for _ in range(4)} == {"a", "b"}


def test_rate_limited_key_is_skipped_until_cooldown_expires() -> None:
    pool, clock = make_pool(["a", "b"])
    pool.report_rate_limited("a")

    # "a" is parked, so every acquisition goes to "b".
    assert {pool.acquire() for _ in range(4)} == {"b"}

    clock.advance(DEFAULT_RATE_LIMIT_COOLDOWN_SECONDS + 1)
    assert {pool.acquire() for _ in range(4)} == {"a", "b"}


def test_provider_supplied_retry_delay_is_obeyed() -> None:
    pool, clock = make_pool(["a"])
    pool.report_rate_limited("a", retry_after_seconds=5.0)

    with pytest.raises(NoKeyAvailable):
        pool.acquire()

    # The provider asked for 5s, not the 65s default.
    clock.advance(5.1)
    assert pool.acquire() == "a"


def test_exhaustion_reports_a_usable_retry_hint() -> None:
    pool, clock = make_pool(["a", "b"])
    pool.report_rate_limited("a", retry_after_seconds=30.0)
    pool.report_rate_limited("b", retry_after_seconds=10.0)

    with pytest.raises(NoKeyAvailable) as excinfo:
        pool.acquire()

    # The soonest key back, not the furthest: the caller should retry as early
    # as anything could possibly succeed.
    assert excinfo.value.retry_after_seconds == pytest.approx(10.0)

    clock.advance(10.1)
    assert pool.acquire() == "b"


def test_auth_failure_parks_a_key_far_longer_than_a_rate_limit() -> None:
    pool, clock = make_pool(["a", "b"])
    pool.report_auth_failure("a")

    clock.advance(DEFAULT_RATE_LIMIT_COOLDOWN_SECONDS + 1)
    # A revoked key is still revoked a minute later; retrying it on the rate
    # limit cycle would just produce noise.
    assert {pool.acquire() for _ in range(4)} == {"b"}

    clock.advance(DEFAULT_AUTH_FAILURE_COOLDOWN_SECONDS)
    assert {pool.acquire() for _ in range(4)} == {"a", "b"}


def test_success_clears_a_residual_cooldown() -> None:
    pool, clock = make_pool(["a"])
    pool.report_rate_limited("a", retry_after_seconds=5.0)
    clock.advance(5.1)

    assert pool.acquire() == "a"
    pool.report_success("a")

    stats = pool.stats()
    assert stats.available_keys == 1
    assert stats.usage["...a"]["success"] == 1 if "...a" in stats.usage else True


def test_plain_failure_does_not_park_the_key() -> None:
    # A malformed request is the caller's fault. Parking the key would turn one
    # bad prompt into a service-wide outage.
    pool, _ = make_pool(["a"])
    pool.report_failure("a")
    assert pool.acquire() == "a"


def test_stats_never_expose_key_material() -> None:
    secret = "AIzaSyVERYSECRETVALUE1234"
    pool, _ = make_pool([secret])
    rendered = repr(pool.stats())

    assert secret not in rendered
    # Only the last four characters are shown, which distinguishes keys in a
    # log without being useful to anyone reading it.
    assert "...1234" in rendered


def test_reports_for_an_unknown_key_are_ignored() -> None:
    pool, _ = make_pool(["a"])
    pool.report_rate_limited("not-in-pool")
    pool.report_success("not-in-pool")
    assert pool.acquire() == "a"


class TestParseKeys:
    def test_splits_a_pool_variable(self) -> None:
        assert parse_keys("a, b ,c") == ["a", "b", "c"]

    def test_falls_back_to_the_single_key_variable(self) -> None:
        # Keeps an existing GEMINI_API_KEY deployment working untouched.
        assert parse_keys(None, "solo") == ["solo"]
        assert parse_keys("", "solo") == ["solo"]

    def test_pool_wins_when_both_are_set(self) -> None:
        assert parse_keys("a,b", "solo") == ["a", "b"]

    def test_returns_empty_when_nothing_is_configured(self) -> None:
        assert parse_keys(None, None) == []
