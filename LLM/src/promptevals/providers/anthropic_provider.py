from __future__ import annotations

from promptevals.config import AnthropicProviderConfig
from promptevals.providers.base import ProviderResponse


class AnthropicProvider:
    def __init__(self, config: AnthropicProviderConfig, client):
        self.config = config
        self.model = config.model
        self._client = client

    async def generate(self, rendered_prompt: str, vars: dict[str, str]) -> ProviderResponse:
        response = await self._client.messages.create(
            model=self.config.model,
            max_tokens=self.config.max_tokens,
            temperature=self.config.temperature,
            messages=[{"role": "user", "content": rendered_prompt}],
        )
        text = next((b.text for b in response.content if b.type == "text"), "")
        return ProviderResponse(
            output_text=text,
            input_tokens=response.usage.input_tokens,
            output_tokens=response.usage.output_tokens,
        )
