from __future__ import annotations

from google.genai import types

from promptevals.config import GeminiProviderConfig
from promptevals.providers.base import ProviderResponse


class GeminiProvider:
    def __init__(self, config: GeminiProviderConfig, client):
        self.config = config
        self.model = config.model
        self._client = client

    async def generate(self, rendered_prompt: str, vars: dict[str, str]) -> ProviderResponse:
        if self._client is None:
            raise RuntimeError(
                "GEMINI_API_KEY is not set; cannot call the Gemini provider "
                f"'{self.config.id}'. Add it to your .env file."
            )
        response = await self._client.aio.models.generate_content(
            model=self.config.model,
            contents=rendered_prompt,
            config=types.GenerateContentConfig(
                temperature=self.config.temperature,
                max_output_tokens=self.config.max_output_tokens,
            ),
        )
        usage = response.usage_metadata
        return ProviderResponse(
            output_text=response.text or "",
            input_tokens=(usage.prompt_token_count or 0) if usage else 0,
            output_tokens=(usage.candidates_token_count or 0) if usage else 0,
        )
