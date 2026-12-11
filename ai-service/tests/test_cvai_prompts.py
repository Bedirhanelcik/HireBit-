"""Prompt files: every agent loads, and mistakes are loud."""

from __future__ import annotations

import pytest

from cvai.prompts import PromptNotFound, available_prompts, load_prompt


def test_existing_agents_have_a_first_version() -> None:
    prompts = available_prompts()
    for agent in ("orchestrator", "resume", "knowledge"):
        assert "v1" in prompts[agent]


def test_a_missing_placeholder_value_is_an_error() -> None:
    with pytest.raises(KeyError, match="corpus_language"):
        load_prompt("knowledge", "decide")


def test_placeholders_are_filled() -> None:
    text = load_prompt("knowledge", "decide", corpus_language="Turkish")
    assert "Turkish" in text
    assert "{{" not in text


@pytest.mark.parametrize(
    ("agent", "section", "version"),
    [("nobody", "x", "v1"), ("resume", "nothing", "v1"), ("resume", "parse", "v99")],
)
def test_unknown_prompts_are_reported(agent: str, section: str, version: str) -> None:
    with pytest.raises(PromptNotFound):
        load_prompt(agent, section, version)
