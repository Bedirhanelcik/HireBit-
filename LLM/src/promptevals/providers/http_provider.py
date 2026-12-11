from __future__ import annotations

from promptevals.config import HttpProviderConfig
from promptevals.providers.base import ProviderResponse
from promptevals.templating import render_value


def _extract_field(data: dict, dotted_path: str) -> str:
    current = data
    for part in dotted_path.split("."):
        current = current[part]
    return str(current)


class HttpProvider:
    def __init__(self, config: HttpProviderConfig, client):
        self.config = config
        self.model = config.url
        self._client = client

    async def generate(self, rendered_prompt: str, vars: dict[str, str]) -> ProviderResponse:
        body = render_value(self.config.body, vars)
        response = await self._client.request(
            self.config.method, self.config.url, json=body, headers=self.config.headers
        )
        response.raise_for_status()
        data = response.json()
        text = _extract_field(data, self.config.response_field)
        return ProviderResponse(output_text=text, input_tokens=0, output_tokens=0)
