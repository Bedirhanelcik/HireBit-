"""Versioned agent prompts, stored as files instead of string constants.

Layout: `prompts/<agent>/<version>.md`. One file holds every prompt an agent
uses, separated by `<!-- section: name -->` markers, so an agent's prompts are
versioned together: a new version is a new file, and the old one stays
available to compare against.

Which version an agent uses is procedural memory: `set_active` is fed from the
`prompt_versions` table, where a version lands only after passing the gate in
`cvai.learning.gate`. `using` swaps versions for one block, for that test.
"""

from __future__ import annotations

import re
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from functools import lru_cache
from pathlib import Path

DEFAULT_VERSION = "v1"
#: Agents whose starting version is not v1, each promoted by the learning gate
#: (one-sided paired Wilcoxon, p < 0.05) on `eval/results/`: writer v3 beat v1
#: on the writing score, 43.6 → 91.0 over 20 pairs, p = 4e-5 (`writer.json`);
#: knowledge v2 beat v1 on citing the expected guide, 0.60 → 0.95 over 20
#: questions, p = 0.004 (`citations.json`).
#: Older versions stay for comparison; a version promoted later through
#: `cvai.learning.gate` at run time still takes precedence.
DEFAULT_VERSIONS: dict[str, str] = {"writer": "v3", "knowledge": "v2"}

_ROOT = Path(__file__).parent
_SECTION_RE = re.compile(r"^<!-- section: ([a-z_]+) -->$", re.MULTILINE)
_PLACEHOLDER_RE = re.compile(r"\{\{([a-z_]+)\}\}")


class PromptNotFound(LookupError):
    """The requested agent, version or section does not exist."""


_active: dict[str, str] = {}
_override: ContextVar[dict[str, str]] = ContextVar("prompt_versions", default={})


def active_version(agent: str) -> str:
    return _override.get().get(agent) or _active.get(agent, DEFAULT_VERSIONS.get(agent, DEFAULT_VERSION))


def set_active(versions: dict[str, str]) -> None:
    """Make these the versions in use. A version without a file is ignored."""
    _active.clear()
    for agent, version in versions.items():
        if (_ROOT / agent / f"{version}.md").is_file():
            _active[agent] = version


@contextmanager
def using(versions: dict[str, str]) -> Iterator[None]:
    token = _override.set({**_override.get(), **versions})
    try:
        yield
    finally:
        _override.reset(token)


@lru_cache(maxsize=None)
def _sections(agent: str, version: str) -> dict[str, str]:
    path = _ROOT / agent / f"{version}.md"
    if not path.is_file():
        raise PromptNotFound(f"No prompt file for {agent!r} version {version!r}")
    # re.split with one group yields [preamble, name, body, name, body, ...].
    parts = _SECTION_RE.split(path.read_text(encoding="utf-8"))
    return {name: body.strip() for name, body in zip(parts[1::2], parts[2::2])}


def load_prompt(agent: str, section: str, version: str | None = None, **values: str) -> str:
    """Return one prompt with its `{{placeholders}}` filled in.

    A placeholder without a value raises: a prompt that reaches the model with
    a literal `{{name}}` in it fails quietly, which is the worst way to fail.
    """
    version = version or active_version(agent)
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
