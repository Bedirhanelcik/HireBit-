import pytest
from unittest.mock import AsyncMock, MagicMock

from promptevals.config import LlmJudgeAssertion
from promptevals.judge import JudgeVerdict, run_llm_judge


@pytest.mark.asyncio
async def test_run_llm_judge_pass_anthropic():
    anthropic_client = MagicMock()
    response = MagicMock()
    response.parsed_output = JudgeVerdict(score=5, reasoning="Great tone.")
    anthropic_client.messages.parse = AsyncMock(return_value=response)

    assertion = LlmJudgeAssertion(type="llm_judge", rubric="Is it polite?", threshold=4)
    result = await run_llm_judge(anthropic_client, None, assertion, "Thank you for reaching out.")

    assert result.passed
    assert result.score == 5.0
    assert "Great tone." in result.detail
    anthropic_client.messages.parse.assert_awaited_once()
    _, kwargs = anthropic_client.messages.parse.call_args
    assert kwargs["model"] == "claude-sonnet-5"
    assert kwargs["output_format"] is JudgeVerdict


@pytest.mark.asyncio
async def test_run_llm_judge_fail_below_threshold_anthropic():
    anthropic_client = MagicMock()
    response = MagicMock()
    response.parsed_output = JudgeVerdict(score=2, reasoning="Too curt.")
    anthropic_client.messages.parse = AsyncMock(return_value=response)

    assertion = LlmJudgeAssertion(type="llm_judge", rubric="Is it polite?", threshold=4)
    result = await run_llm_judge(anthropic_client, None, assertion, "No.")

    assert not result.passed
    assert result.score == 2.0


@pytest.mark.asyncio
async def test_run_llm_judge_pass_gemini():
    gemini_client = MagicMock()
    response = MagicMock()
    response.parsed = JudgeVerdict(score=5, reasoning="Great tone.")
    gemini_client.aio.models.generate_content = AsyncMock(return_value=response)

    assertion = LlmJudgeAssertion(
        type="llm_judge", rubric="Is it polite?", threshold=4, judge_model="gemini-2.5-flash"
    )
    result = await run_llm_judge(None, gemini_client, assertion, "Thank you for reaching out.")

    assert result.passed
    assert result.score == 5.0
    assert "Great tone." in result.detail
    gemini_client.aio.models.generate_content.assert_awaited_once()
    _, kwargs = gemini_client.aio.models.generate_content.call_args
    assert kwargs["model"] == "gemini-2.5-flash"
    assert kwargs["config"].response_schema is JudgeVerdict


@pytest.mark.asyncio
async def test_run_llm_judge_fail_below_threshold_gemini():
    gemini_client = MagicMock()
    response = MagicMock()
    response.parsed = JudgeVerdict(score=2, reasoning="Too curt.")
    gemini_client.aio.models.generate_content = AsyncMock(return_value=response)

    assertion = LlmJudgeAssertion(
        type="llm_judge", rubric="Is it polite?", threshold=4, judge_model="gemini-2.5-flash"
    )
    result = await run_llm_judge(None, gemini_client, assertion, "No.")

    assert not result.passed
    assert result.score == 2.0


@pytest.mark.asyncio
async def test_run_llm_judge_gemini_raises_clear_error_without_client():
    assertion = LlmJudgeAssertion(
        type="llm_judge", rubric="Is it polite?", threshold=4, judge_model="gemini-2.5-flash"
    )

    with pytest.raises(RuntimeError, match="GEMINI_API_KEY"):
        await run_llm_judge(None, None, assertion, "Thank you.")
