from __future__ import annotations

# USD per 1M tokens: (input_price, output_price). Source: Anthropic published
# pricing as of 2026-06-24. Unknown models return None rather than a guess.
PRICING_PER_MILLION_TOKENS: dict[str, tuple[float, float]] = {
    "claude-opus-5": (5.00, 25.00),
    "claude-sonnet-5": (2.00, 10.00),
    "claude-haiku-4-5": (1.00, 5.00),
}


def estimate_cost_usd(model: str, input_tokens: int, output_tokens: int) -> float | None:
    pricing = PRICING_PER_MILLION_TOKENS.get(model)
    if pricing is None:
        return None
    input_price, output_price = pricing
    return (input_tokens / 1_000_000) * input_price + (output_tokens / 1_000_000) * output_price


# USD per 1M tokens: (input_price, output_price), paid-tier only. Source:
# https://ai.google.dev/gemini-api/docs/pricing, verified 2026-09-26.
# gemini-3.8-flash pricing is promotional through 2026-12-31 and rises after.
# Unknown models return None rather than a guess -- see estimate_gemini_cost_usd.
GEMINI_PRICING_PER_MILLION_TOKENS: dict[str, tuple[float, float]] = {
    "gemini-2.5-flash": (0.30, 2.50),
    "gemini-3.8-flash": (0.75, 3.75),
}


def estimate_gemini_cost_usd(
    model: str, input_tokens: int, output_tokens: int, free_tier: bool
) -> float | None:
    # The Gemini API free tier (Google AI Studio) is documented to cost $0 --
    # this is a fact from Google's pricing page, not an assumption.
    if free_tier:
        return 0.0
    pricing = GEMINI_PRICING_PER_MILLION_TOKENS.get(model)
    if pricing is None:
        return None
    input_price, output_price = pricing
    return (input_tokens / 1_000_000) * input_price + (output_tokens / 1_000_000) * output_price
