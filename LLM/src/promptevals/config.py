from __future__ import annotations

from pathlib import Path
from typing import Annotated, Any, Literal, Union

import yaml
from pydantic import BaseModel, Field


class AnthropicProviderConfig(BaseModel):
    id: str
    type: Literal["anthropic"]
    model: str
    temperature: float = 0.0
    max_tokens: int = 1024


class HttpProviderConfig(BaseModel):
    id: str
    type: Literal["http"]
    url: str
    method: str = "POST"
    body: dict[str, Any] = Field(default_factory=dict)
    response_field: str = "answer"
    headers: dict[str, str] = Field(default_factory=dict)


class GeminiProviderConfig(BaseModel):
    id: str
    type: Literal["gemini"]
    model: str = "gemini-2.5-flash"
    temperature: float = 0.0
    max_output_tokens: int = 1024
    # Google's Gemini API free tier (via AI Studio) genuinely costs $0 -- this
    # is a documented fact, not an assumption. Set to False for a paid-tier
    # API key so cost is computed from the pricing table in cost.py instead.
    free_tier: bool = True


ProviderConfig = Annotated[
    Union[AnthropicProviderConfig, HttpProviderConfig, GeminiProviderConfig],
    Field(discriminator="type"),
]


class PromptConfig(BaseModel):
    id: str
    provider: str
    template: str = ""


class ContainsAssertion(BaseModel):
    type: Literal["contains"]
    value: str


class NotContainsAssertion(BaseModel):
    type: Literal["not_contains"]
    value: str


class RegexAssertion(BaseModel):
    type: Literal["regex"]
    pattern: str


class IsJsonAssertion(BaseModel):
    type: Literal["is_json"]
    schema_: dict[str, Any] | None = Field(default=None, alias="schema")

    model_config = {"populate_by_name": True}


class MaxLengthAssertion(BaseModel):
    type: Literal["max_length"]
    value: int


class LlmJudgeAssertion(BaseModel):
    type: Literal["llm_judge"]
    rubric: str
    threshold: int = 3
    judge_model: str = "claude-sonnet-5"


AssertionConfig = Annotated[
    Union[
        ContainsAssertion,
        NotContainsAssertion,
        RegexAssertion,
        IsJsonAssertion,
        MaxLengthAssertion,
        LlmJudgeAssertion,
    ],
    Field(discriminator="type"),
]


class TestConfig(BaseModel):
    id: str
    vars: dict[str, str] = Field(default_factory=dict)
    assertions: list[AssertionConfig]


class Suite(BaseModel):
    providers: list[ProviderConfig]
    prompts: list[PromptConfig]
    tests: list[TestConfig]


def load_suite(path: Path) -> Suite:
    raw = yaml.safe_load(Path(path).read_text(encoding="utf-8"))
    suite = Suite.model_validate(raw)
    provider_ids = {p.id for p in suite.providers}
    for prompt in suite.prompts:
        if prompt.provider not in provider_ids:
            raise ValueError(
                f"prompt '{prompt.id}' references unknown provider '{prompt.provider}'"
            )
    return suite
