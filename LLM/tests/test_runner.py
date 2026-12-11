import anthropic
import pytest
from google.genai import errors as genai_errors
from unittest.mock import AsyncMock, MagicMock

from promptevals.config import load_suite
from promptevals.runner import RunConfig, call_with_retry, run_suite

SUITE_YAML = """
providers:
  - id: p1
    type: anthropic
    model: claude-haiku-4-5
prompts:
  - id: variant_a
    provider: p1
    template: "Classify: {{input}}"
tests:
  - id: t1
    vars: {input: "billing issue"}
    assertions:
      - type: contains
        value: "billing"
  - id: t2
    vars: {input: "billing issue again"}
    assertions:
      - type: contains
        value: "billing"
"""


def _make_anthropic_client(reply_text: str):
    text_block = MagicMock(type="text", text=reply_text)
    response = MagicMock(content=[text_block])
    response.usage.input_tokens = 10
    response.usage.output_tokens = 5
    client = MagicMock()
    client.messages.create = AsyncMock(return_value=response)
    return client


@pytest.mark.asyncio
async def test_run_suite_computes_pass_rate(tmp_path):
    path = tmp_path / "suite.yaml"
    path.write_text(SUITE_YAML)
    suite = load_suite(path)

    client = _make_anthropic_client("this is a billing issue")
    run_config = RunConfig(concurrency=2, use_cache=False)

    summary = await run_suite(suite, run_config, client, http_client=MagicMock())

    assert len(summary.results) == 2
    assert summary.overall_pass_rate == 1.0
    assert summary.prompt_summaries[0].prompt_id == "variant_a"
    assert summary.prompt_summaries[0].passed == 2
    assert summary.prompt_summaries[0].total_cost_usd > 0


@pytest.mark.asyncio
async def test_run_suite_uses_cache_on_second_run(tmp_path):
    path = tmp_path / "suite.yaml"
    path.write_text(SUITE_YAML)
    suite = load_suite(path)

    client = _make_anthropic_client("this is a billing issue")
    run_config = RunConfig(concurrency=2, use_cache=True, cache_dir=str(tmp_path / "cache"))

    await run_suite(suite, run_config, client, http_client=MagicMock())
    calls_after_first = client.messages.create.await_count

    await run_suite(suite, run_config, client, http_client=MagicMock())
    calls_after_second = client.messages.create.await_count

    assert calls_after_second == calls_after_first


GEMINI_SUITE_YAML = """
providers:
  - id: g1
    type: gemini
    model: gemini-2.5-flash
prompts:
  - id: gemini_variant
    provider: g1
    template: "Classify: {{input}}"
tests:
  - id: t1
    vars: {input: "billing issue"}
    assertions:
      - type: contains
        value: "billing"
"""


def _make_gemini_client(reply_text: str):
    response = MagicMock()
    response.text = reply_text
    response.usage_metadata.prompt_token_count = 7
    response.usage_metadata.candidates_token_count = 4
    client = MagicMock()
    client.aio.models.generate_content = AsyncMock(return_value=response)
    return client


@pytest.mark.asyncio
async def test_run_suite_with_gemini_provider_free_tier_cost_is_zero(tmp_path):
    path = tmp_path / "suite.yaml"
    path.write_text(GEMINI_SUITE_YAML)
    suite = load_suite(path)

    gemini_client = _make_gemini_client("this is a billing issue")
    run_config = RunConfig(concurrency=2, use_cache=False)

    summary = await run_suite(
        suite, run_config, anthropic_client=MagicMock(), http_client=MagicMock(),
        gemini_client=gemini_client,
    )

    assert len(summary.results) == 1
    assert summary.overall_pass_rate == 1.0
    assert summary.results[0].cost_usd == 0.0  # default free_tier=True


@pytest.mark.asyncio
async def test_run_suite_missing_gemini_client_surfaces_as_failed_result_not_crash(tmp_path):
    path = tmp_path / "suite.yaml"
    path.write_text(GEMINI_SUITE_YAML)
    suite = load_suite(path)

    run_config = RunConfig(concurrency=2, use_cache=False)

    summary = await run_suite(
        suite, run_config, anthropic_client=MagicMock(), http_client=MagicMock(),
        gemini_client=None,
    )

    assert len(summary.results) == 1
    assert summary.results[0].error is not None
    assert "GEMINI_API_KEY" in summary.results[0].error


@pytest.mark.asyncio
async def test_call_with_retry_retries_on_rate_limit(monkeypatch):
    monkeypatch.setattr("promptevals.runner.asyncio.sleep", AsyncMock())
    attempts = {"count": 0}
    mock_response = MagicMock(status_code=429, headers={})

    async def flaky():
        attempts["count"] += 1
        if attempts["count"] < 3:
            raise anthropic.RateLimitError("rate limited", response=mock_response, body=None)
        return "ok"

    result = await call_with_retry(flaky, max_retries=5)
    assert result == "ok"
    assert attempts["count"] == 3


@pytest.mark.asyncio
async def test_call_with_retry_raises_after_max_retries(monkeypatch):
    monkeypatch.setattr("promptevals.runner.asyncio.sleep", AsyncMock())
    mock_response = MagicMock(status_code=429, headers={})

    async def always_fails():
        raise anthropic.RateLimitError("rate limited", response=mock_response, body=None)

    with pytest.raises(anthropic.RateLimitError):
        await call_with_retry(always_fails, max_retries=2)


@pytest.mark.asyncio
async def test_call_with_retry_retries_on_gemini_server_error(monkeypatch):
    monkeypatch.setattr("promptevals.runner.asyncio.sleep", AsyncMock())
    attempts = {"count": 0}

    async def flaky():
        attempts["count"] += 1
        if attempts["count"] < 3:
            raise genai_errors.ServerError(503, {"error": {"message": "high demand"}})
        return "ok"

    result = await call_with_retry(flaky, max_retries=5)
    assert result == "ok"
    assert attempts["count"] == 3


@pytest.mark.asyncio
async def test_call_with_retry_does_not_retry_gemini_client_error(monkeypatch):
    monkeypatch.setattr("promptevals.runner.asyncio.sleep", AsyncMock())

    async def bad_request():
        raise genai_errors.ClientError(400, {"error": {"message": "invalid request"}})

    with pytest.raises(genai_errors.ClientError):
        await call_with_retry(bad_request, max_retries=5)
