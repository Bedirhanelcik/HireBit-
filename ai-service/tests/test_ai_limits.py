"""Daily AI limits: off by default, per visitor and in total when set."""

from datetime import date

from cvai.api.limits import DailyLimiter


def test_off_by_default_never_refuses():
    limiter = DailyLimiter(0, 0)
    assert not limiter.enabled
    assert all(limiter.take("a") is None for _ in range(1000))


def test_each_visitor_has_their_own_allowance():
    limiter = DailyLimiter(per_visitor=2, total=0)
    assert limiter.take("a") is None
    assert limiter.take("a") is None
    assert limiter.take("a") == "visitor_limit"
    assert limiter.take("b") is None


def test_total_limit_protects_the_shared_quota():
    limiter = DailyLimiter(per_visitor=0, total=3)
    assert [limiter.take(v) for v in "abcd"] == [None, None, None, "daily_limit"]


def test_counts_reset_the_next_day():
    day = [date(2026, 12, 18)]
    limiter = DailyLimiter(per_visitor=1, total=0, today=lambda: day[0])
    assert limiter.take("a") is None
    assert limiter.take("a") == "visitor_limit"
    day[0] = date(2026, 12, 19)
    assert limiter.take("a") is None
