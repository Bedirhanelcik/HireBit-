from promptevals.cost import estimate_cost_usd, estimate_gemini_cost_usd


def test_known_model_cost():
    cost = estimate_cost_usd("claude-haiku-4-5", 1_000_000, 1_000_000)
    assert cost == 1.00 + 5.00


def test_cost_scales_with_tokens():
    cost = estimate_cost_usd("claude-haiku-4-5", 500_000, 0)
    assert cost == 0.50


def test_unknown_model_returns_none():
    assert estimate_cost_usd("some-unknown-model", 100, 100) is None


def test_gemini_free_tier_is_zero_regardless_of_tokens():
    cost = estimate_gemini_cost_usd("gemini-2.5-flash", 1_000_000, 1_000_000, free_tier=True)
    assert cost == 0.0


def test_gemini_paid_tier_known_model_cost():
    cost = estimate_gemini_cost_usd("gemini-2.5-flash", 1_000_000, 1_000_000, free_tier=False)
    assert cost == 0.30 + 2.50


def test_gemini_paid_tier_unknown_model_returns_none():
    cost = estimate_gemini_cost_usd("some-unreleased-gemini-model", 100, 100, free_tier=False)
    assert cost is None
