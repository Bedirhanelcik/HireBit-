from __future__ import annotations

from dataclasses import dataclass
from typing import Protocol


@dataclass
class ProviderResponse:
    output_text: str
    input_tokens: int
    output_tokens: int


class Provider(Protocol):
    model: str

    async def generate(self, rendered_prompt: str, vars: dict[str, str]) -> ProviderResponse: ...
