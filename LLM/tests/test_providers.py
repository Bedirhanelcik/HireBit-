import pytest
from unittest.mock import AsyncMock, MagicMock

from promptevals.config import AnthropicProviderConfig, GeminiProviderConfig, HttpProviderConfig
from promptevals.providers.anthropic_provider import AnthropicProvider
from promptevals.providers.gemini_provider import GeminiProvider
from promptevals.providers.http_provider import HttpProvider


@pytest.mark.asyncio
async def test_anthropic_provider_generate():
    text_block = MagicMock(type="text", text="hello back")
    response = MagicMock(content=[text_block])
    response.usage.input_tokens = 10
    response.usage.output_tokens = 5
    client = MagicMock()
    client.messages.create = AsyncMock(return_value=response)

    config = AnthropicProviderConfig(id="p1", type="anthropic", model="claude-haiku-4-5")
    provider = AnthropicProvider(config, client)

    result = await provider.generate("hi", {})

    assert result.output_text == "hello back"
    assert result.input_tokens == 10
    assert result.output_tokens == 5
    client.messages.create.assert_awaited_once_with(
        model="claude-haiku-4-5",
        max_tokens=1024,
        temperature=0.0,
        messages=[{"role": "user", "content": "hi"}],
    )


@pytest.mark.asyncio
async def test_http_provider_generate_substitutes_vars_and_extracts_field():
    http_response = MagicMock()
    http_response.json.return_value = {"answer": "42"}
    http_response.raise_for_status = MagicMock()

    client = MagicMock()
    client.request = AsyncMock(return_value=http_response)

    config = HttpProviderConfig(
        id="rag",
        type="http",
        url="http://localhost:8000/query",
        body={"question": "{{input}}"},
        response_field="answer",
    )
    provider = HttpProvider(config, client)

    result = await provider.generate("", {"input": "what is life"})

    client.request.assert_awaited_once()
    _, kwargs = client.request.call_args
    assert kwargs["json"] == {"question": "what is life"}
    assert result.output_text == "42"
    assert result.input_tokens == 0
    assert result.output_tokens == 0


@pytest.mark.asyncio
async def test_gemini_provider_generate():
    response = MagicMock()
    response.text = "billing"
    response.usage_metadata.prompt_token_count = 8
    response.usage_metadata.candidates_token_count = 3

    client = MagicMock()
    client.aio.models.generate_content = AsyncMock(return_value=response)

    config = GeminiProviderConfig(id="g1", type="gemini", model="gemini-2.5-flash")
    provider = GeminiProvider(config, client)

    result = await provider.generate("Classify: billing issue", {})

    assert result.output_text == "billing"
    assert result.input_tokens == 8
    assert result.output_tokens == 3
    client.aio.models.generate_content.assert_awaited_once()
    _, kwargs = client.aio.models.generate_content.call_args
    assert kwargs["model"] == "gemini-2.5-flash"
    assert kwargs["contents"] == "Classify: billing issue"


@pytest.mark.asyncio
async def test_gemini_provider_raises_clear_error_without_client():
    config = GeminiProviderConfig(id="g1", type="gemini", model="gemini-2.5-flash")
    provider = GeminiProvider(config, client=None)

    with pytest.raises(RuntimeError, match="GEMINI_API_KEY"):
        await provider.generate("hi", {})
