"""Versioned agent prompts, stored as files instead of string constants.

Layout: `prompts/<agent>/<version>.md`. One file holds every prompt an agent
uses, separated by `<!-- section: name -->` markers, so an agent's prompts are
versioned together: a new version is a new file, and the old one stays
available to compare against.
"""

from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

DEFAULT_VERSION = "v1"

_ROOT = Path(__file__).parent
_SECTION_RE = re.compile(r"^<!-- section: ([a-z_]+) -->$", re.MULTILINE)
_PLACEHOLDER_RE = re.compile(r"\{\{([a-z_]+)\}\}")


class PromptNotFound(LookupError):
    """The requested agent, version or section does not exist."""


@lru_cache(maxsize=None)
def _sections(agent: str, version: str) -> dict[str, str]:
    path = _ROOT / agent / f"{version}.md"
    if not path.is_file():
        raise PromptNotFound(f"No prompt file for {agent!r} version {version!r}")
    # re.split with one group yields [preamble, name, body, name, body, ...].
    parts = _SECTION_RE.split(path.read_text(encoding="utf-8"))
    return {name: body.strip() for name, body in zip(parts[1::2], parts[2::2])}


def load_prompt(agent: str, section: str, version: str = DEFAULT_VERSION, **values: str) -> str:
    """Return one prompt with its `{{placeholders}}` filled in.

    A placeholder without a value raises: a prompt that reaches the model with
    a literal `{{name}}` in it fails quietly, which is the worst way to fail.
    """
    sections = _sections(agent, version)
    if section not in sections:
        raise PromptNotFound(f"No section {section!r} in {agent}/{version}.md")

    def fill(match: re.Match[str]) -> str:
        name = match.group(1)
        if name not in values:
            raise KeyError(f"Prompt {agent}/{section} needs a value for {name!r}")
        return values[name]

    return _PLACEHOLDER_RE.sub(fill, sections[section])


def available_prompts() -> dict[str, list[str]]:
    """Every agent with a prompt directory, and its versions."""
    return {
        folder.name: sorted(p.stem for p in folder.glob("*.md"))
        for folder in sorted(_ROOT.iterdir())
        if folder.is_dir() and any(folder.glob("*.md"))
    }
