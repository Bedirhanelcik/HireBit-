"""A spent quota or an overloaded model moves the call to the next model."""

from __future__ import annotations

import pytest
from google.genai import errors as genai_errors
from pydantic import BaseModel

from cvai.provider.errors import ProviderUnavailable, QuotaExhausted
from cvai.provider.gemini import AIProvider
from cvai.provider.keypool import KeyPool


class Answer(BaseModel):
    ok: bool


class Response:
    def __init__(self, text: str) -> None:
        self.text = text
        self.parsed = None
        self.usage_metadata = None


class Models:
    def __init__(self, spent: set[str], overloaded: set[str] = frozenset()) -> None:
        self.spent = spent
        self.overloaded = overloaded
        self.calls: list[str] = []
        self.configs: list[object] = []

    def generate_content(self, *, model, contents, config):
        self.calls.append(model)
        self.configs.append(config)
        if model in self.spent:
            raise genai_errors.ClientError(429, {"error": {"code": 429, "message": "quota", "status": "RESOURCE_EXHAUSTED"}})
        if model in self.overloaded:
            raise genai_errors.ServerError(503, {"error": {"code": 503, "message": "high demand", "status": "UNAVAILABLE"}})
        return Response('{"ok": true}')


class Client:
    def __init__(self, models: Models) -> None:
        self.models = models


def provider(models: Models, fallbacks: tuple[str, ...]) -> AIProvider:
    pool = KeyPool(["fake-key-value"], clock=lambda: 0.0)
    return AIProvider(
        pool,
        client_factory=lambda key: Client(models),
        default_model="main",
        fallback_models=fallbacks,
        thinking_budget=512,
        max_attempts=2,
        sleep=lambda s: None,
    )


def test_spent_model_falls_back_to_the_next():
    models = Models(spent={"main"})
    result = provider(models, ("lite",)).structured(system="s", prompt="p", schema=Answer)
    assert result.ok is True
    assert models.calls == ["main", "lite"]


def test_every_model_spent_raises_quota_exhausted():
    models = Models(spent={"main", "lite"})
    with pytest.raises(QuotaExhausted):
        provider(models, ("lite",)).structured(system="s", prompt="p", schema=Answer)


def test_thinking_budget_is_added_on_top_of_the_answer_limit():
    models = Models(spent=set())
    provider(models, ()).structured(system="s", prompt="p", schema=Answer, max_output_tokens=256)
    config = models.configs[0]
    assert config.max_output_tokens == 256 + 512
    assert config.thinking_config.thinking_budget == 512


def test_overloaded_model_falls_back_to_the_next():
    models = Models(spent=set(), overloaded={"main"})
    result = provider(models, ("lite",)).structured(system="s", prompt="p", schema=Answer)
    assert result.ok is True
    assert models.calls == ["main", "main", "lite"]


def test_every_model_overloaded_raises_provider_unavailable():
    models = Models(spent=set(), overloaded={"main", "lite"})
    with pytest.raises(ProviderUnavailable):
        provider(models, ("lite",)).structured(system="s", prompt="p", schema=Answer)
