# promptevals Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `promptevals`, a Typer-based CLI that runs a YAML-defined suite of LLM prompt/provider variants against test cases with pluggable assertions (including an LLM-judge), producing a Rich terminal summary and an optional single-file HTML report, with disk caching, async concurrency, retry/backoff, and a CI-friendly `--threshold` exit code.

**Architecture:** A Pydantic-validated YAML config (`config.py`) is expanded by `runner.py` into the cross product of prompts × tests, executed concurrently via `asyncio.Semaphore` against pluggable `Provider` implementations (Anthropic API or arbitrary HTTP endpoint), with disk-backed response caching and per-call cost/latency tracking. Assertions (sync checks + an async LLM-judge using structured outputs) score each result; `cli.py` wires flags to the runner and renders Rich/Jinja2 reports.

**Tech Stack:** Python 3.11+, Typer, Pydantic v2, asyncio, `anthropic` SDK (AsyncAnthropic), httpx, Jinja2, Rich, jsonschema, pytest + pytest-asyncio.

**Spec:** `docs/superpowers/specs/2026-09-26-promptevals-design.md`

## Global Constraints

- Python >= 3.11 (per spec "Package / CLI").
- Package name `promptevals`; console script name `promptevals` (NOT `eval` — shell builtin collision, per spec).
- `src/promptevals/` layout (per spec "Module Layout").
- No database, no web UI, no `promptevals init` command (per spec "Out of Scope").
- Cache = plain JSON files under `.promptevals_cache/`, keyed by `sha256` (per spec Decision 2).
- Judge output via `client.messages.parse(output_format=<PydanticModel>)`, not forced tool-use (per spec Decision 1).
- All tests run without a real API key — Anthropic calls are mocked (per spec "Testing").
- Exit code 1 when overall pass rate < `--threshold` (per spec Decision 6).

---

## Task 1: Project Scaffolding

**Files:**
- Create: `pyproject.toml`
- Create: `.gitignore`
- Create: `.env.example`
- Create: `src/promptevals/__init__.py`
- Create: `src/promptevals/providers/__init__.py`
- Create: `src/promptevals/report/__init__.py`

**Interfaces:**
- Produces: an installable `promptevals` package (`pip install -e ".[dev]"` works); `import promptevals` succeeds.

- [ ] **Step 1: Create `pyproject.toml`**

```toml
[project]
name = "promptevals"
version = "0.1.0"
description = "A CLI tool for systematically evaluating LLM prompts and applications."
requires-python = ">=3.11"
dependencies = [
    "typer>=0.12",
    "pydantic>=2.6",
    "pyyaml>=6.0",
    "anthropic>=0.40",
    "httpx>=0.27",
    "jinja2>=3.1",
    "jsonschema>=4.21",
    "rich>=13.7",
    "python-dotenv>=1.0",
]

[project.scripts]
promptevals = "promptevals.cli:main"

[project.optional-dependencies]
dev = ["pytest>=8.0", "pytest-asyncio>=0.23"]

[build-system]
requires = ["setuptools>=68", "wheel"]
build-backend = "setuptools.build_meta"

[tool.setuptools.packages.find]
where = ["src"]

[tool.pytest.ini_options]
asyncio_mode = "auto"
```

- [ ] **Step 2: Create `.gitignore`**

```
__pycache__/
*.pyc
.venv/
venv/
.env
.promptevals_cache/
*.egg-info/
build/
dist/
.pytest_cache/
report.html
```

- [ ] **Step 3: Create `.env.example`**

```
ANTHROPIC_API_KEY=sk-ant-...
```

- [ ] **Step 4: Create empty package `__init__.py` files**

`src/promptevals/__init__.py`:
```python
```

`src/promptevals/providers/__init__.py`:
```python
```

`src/promptevals/report/__init__.py`:
```python
```

- [ ] **Step 5: Install the package in editable mode and verify import**

Run: `pip install -e ".[dev]"`
Then run: `python -c "import promptevals; print('ok')"`
Expected: prints `ok` with no errors.

- [ ] **Step 6: Commit**

```bash
git add pyproject.toml .gitignore .env.example src/promptevals/__init__.py src/promptevals/providers/__init__.py src/promptevals/report/__init__.py
git commit -m "chore: scaffold promptevals package"
```

---

## Task 2: Config Models and YAML Loader

**Files:**
- Create: `src/promptevals/config.py`
- Test: `tests/test_config.py`
- Create: `tests/__init__.py` (empty, marks tests as a package so `tmp_path` fixtures resolve cleanly)

**Interfaces:**
- Consumes: nothing (first domain module).
- Produces: `Suite`, `AnthropicProviderConfig`, `HttpProviderConfig`, `PromptConfig`, `TestConfig`, `ContainsAssertion`, `NotContainsAssertion`, `RegexAssertion`, `IsJsonAssertion`, `MaxLengthAssertion`, `LlmJudgeAssertion`, `load_suite(path: Path) -> Suite`. Every later task that reads suite data imports these types from `promptevals.config`.

- [ ] **Step 1: Create empty `tests/__init__.py`**

```python
```

- [ ] **Step 2: Write the failing tests**

Create `tests/test_config.py`:

```python
import pytest
from pydantic import ValidationError

from promptevals.config import load_suite

VALID_YAML = """
providers:
  - id: p1
    type: anthropic
    model: claude-haiku-4-5
prompts:
  - id: pr1
    provider: p1
    template: "Hello {{input}}"
tests:
  - id: t1
    vars: {input: "world"}
    assertions:
      - type: contains
        value: "world"
"""


def test_load_valid_suite(tmp_path):
    path = tmp_path / "suite.yaml"
    path.write_text(VALID_YAML)
    suite = load_suite(path)
    assert suite.providers[0].id == "p1"
    assert suite.prompts[0].provider == "p1"
    assert suite.tests[0].assertions[0].type == "contains"


def test_load_suite_unknown_provider(tmp_path):
    bad_yaml = VALID_YAML.replace("provider: p1", "provider: missing")
    path = tmp_path / "suite.yaml"
    path.write_text(bad_yaml)
    with pytest.raises(ValueError, match="unknown provider"):
        load_suite(path)


def test_load_suite_invalid_assertion_type(tmp_path):
    bad_yaml = VALID_YAML.replace("type: contains", "type: not_a_real_type")
    path = tmp_path / "suite.yaml"
    path.write_text(bad_yaml)
    with pytest.raises(ValidationError):
        load_suite(path)


def test_http_provider_config():
    from promptevals.config import Suite

    suite = Suite.model_validate(
        {
            "providers": [
                {
                    "id": "rag",
                    "type": "http",
                    "url": "http://localhost:8000/query",
                    "body": {"question": "{{input}}"},
                    "response_field": "answer",
                }
            ],
            "prompts": [{"id": "p", "provider": "rag"}],
            "tests": [
                {
                    "id": "t",
                    "vars": {"input": "hi"},
                    "assertions": [{"type": "max_length", "value": 10}],
                }
            ],
        }
    )
    assert suite.providers[0].url == "http://localhost:8000/query"
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `pytest tests/test_config.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'promptevals.config'`

- [ ] **Step 4: Implement `src/promptevals/config.py`**

```python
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


ProviderConfig = Annotated[
    Union[AnthropicProviderConfig, HttpProviderConfig], Field(discriminator="type")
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
    schema: dict[str, Any] | None = None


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
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pytest tests/test_config.py -v`
Expected: PASS (4 tests)

- [ ] **Step 6: Commit**

```bash
git add tests/__init__.py tests/test_config.py src/promptevals/config.py
git commit -m "feat: add YAML suite config models and loader"
```

---

## Task 3: Result Models

**Files:**
- Create: `src/promptevals/models.py`
- Test: `tests/test_models.py`

**Interfaces:**
- Consumes: nothing.
- Produces: `AssertionResult(type: str, passed: bool, detail: str, score: float | None = None)`, `TestResult` (fields: `prompt_id, test_id, provider_id, input_vars, rendered_input, output_text, assertion_results, latency_ms, input_tokens, output_tokens, cost_usd, cached, error=None`, property `passed`), `PromptSummary` (fields: `prompt_id, total, passed, avg_latency_ms, total_cost_usd, avg_judge_score`, property `pass_rate`), `RunSummary` (fields: `results, prompt_summaries`, property `overall_pass_rate`). Every later task that builds or reads results uses these exact names.

- [ ] **Step 1: Write the failing tests**

Create `tests/test_models.py`:

```python
from promptevals.models import AssertionResult, PromptSummary, RunSummary, TestResult


def _result(passed_flags, error=None):
    return TestResult(
        prompt_id="p1",
        test_id="t1",
        provider_id="prov1",
        input_vars={},
        rendered_input="in",
        output_text="out",
        assertion_results=[
            AssertionResult(type="contains", passed=flag, detail="") for flag in passed_flags
        ],
        latency_ms=10.0,
        input_tokens=1,
        output_tokens=1,
        cost_usd=0.001,
        cached=False,
        error=error,
    )


def test_test_result_passed_true_when_all_assertions_pass():
    result = _result([True, True])
    assert result.passed


def test_test_result_passed_false_when_any_assertion_fails():
    result = _result([True, False])
    assert not result.passed


def test_test_result_passed_false_on_error():
    result = _result([True], error="boom")
    assert not result.passed


def test_prompt_summary_pass_rate():
    summary = PromptSummary(
        prompt_id="p1", total=4, passed=3, avg_latency_ms=1.0, total_cost_usd=0.1, avg_judge_score=None
    )
    assert summary.pass_rate == 0.75


def test_prompt_summary_pass_rate_zero_total():
    summary = PromptSummary(
        prompt_id="p1", total=0, passed=0, avg_latency_ms=0.0, total_cost_usd=0.0, avg_judge_score=None
    )
    assert summary.pass_rate == 0.0


def test_run_summary_overall_pass_rate():
    results = [_result([True, True]), _result([True, False])]
    summary = RunSummary(results=results, prompt_summaries=[])
    assert summary.overall_pass_rate == 0.75


def test_run_summary_overall_pass_rate_no_results():
    summary = RunSummary(results=[], prompt_summaries=[])
    assert summary.overall_pass_rate == 0.0
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_models.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'promptevals.models'`

- [ ] **Step 3: Implement `src/promptevals/models.py`**

```python
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass
class AssertionResult:
    type: str
    passed: bool
    detail: str
    score: float | None = None


@dataclass
class TestResult:
    prompt_id: str
    test_id: str
    provider_id: str
    input_vars: dict[str, str]
    rendered_input: str
    output_text: str
    assertion_results: list[AssertionResult]
    latency_ms: float
    input_tokens: int
    output_tokens: int
    cost_usd: float | None
    cached: bool
    error: str | None = None

    @property
    def passed(self) -> bool:
        return self.error is None and all(a.passed for a in self.assertion_results)


@dataclass
class PromptSummary:
    prompt_id: str
    total: int
    passed: int
    avg_latency_ms: float
    total_cost_usd: float
    avg_judge_score: float | None

    @property
    def pass_rate(self) -> float:
        return self.passed / self.total if self.total else 0.0


@dataclass
class RunSummary:
    results: list[TestResult]
    prompt_summaries: list[PromptSummary]

    @property
    def overall_pass_rate(self) -> float:
        total_assertions = sum(len(r.assertion_results) for r in self.results)
        passed_assertions = sum(
            sum(1 for a in r.assertion_results if a.passed) for r in self.results
        )
        return passed_assertions / total_assertions if total_assertions else 0.0
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_models.py -v`
Expected: PASS (7 tests)

- [ ] **Step 5: Commit**

```bash
git add tests/test_models.py src/promptevals/models.py
git commit -m "feat: add result data models"
```

---

## Task 4: Sync Assertions

**Files:**
- Create: `src/promptevals/assertions.py`
- Test: `tests/test_assertions.py`

**Interfaces:**
- Consumes: `ContainsAssertion, NotContainsAssertion, RegexAssertion, IsJsonAssertion, MaxLengthAssertion` from `promptevals.config` (Task 2); `AssertionResult` from `promptevals.models` (Task 3).
- Produces: `check_contains`, `check_not_contains`, `check_regex`, `check_is_json`, `check_max_length` (each `(assertion, output: str) -> AssertionResult`), and `SYNC_CHECKERS: dict[str, Callable]` keyed by assertion type string. `runner.py` (Task 10) dispatches through `SYNC_CHECKERS`.

- [ ] **Step 1: Write the failing tests**

Create `tests/test_assertions.py`:

```python
from promptevals.assertions import (
    check_contains,
    check_is_json,
    check_max_length,
    check_not_contains,
    check_regex,
)
from promptevals.config import (
    ContainsAssertion,
    IsJsonAssertion,
    MaxLengthAssertion,
    NotContainsAssertion,
    RegexAssertion,
)


def test_check_contains_pass():
    result = check_contains(ContainsAssertion(type="contains", value="hello"), "hello world")
    assert result.passed


def test_check_contains_fail():
    result = check_contains(ContainsAssertion(type="contains", value="bye"), "hello world")
    assert not result.passed


def test_check_not_contains_pass():
    assertion = NotContainsAssertion(type="not_contains", value="bye")
    assert check_not_contains(assertion, "hello world").passed


def test_check_not_contains_fail():
    assertion = NotContainsAssertion(type="not_contains", value="hello")
    assert not check_not_contains(assertion, "hello world").passed


def test_check_regex_match():
    assertion = RegexAssertion(type="regex", pattern=r"^\d+$")
    assert check_regex(assertion, "12345").passed


def test_check_regex_no_match():
    assertion = RegexAssertion(type="regex", pattern=r"^\d+$")
    assert not check_regex(assertion, "abc").passed


def test_check_is_json_valid():
    assertion = IsJsonAssertion(type="is_json", schema=None)
    assert check_is_json(assertion, '{"a": 1}').passed


def test_check_is_json_invalid():
    assertion = IsJsonAssertion(type="is_json", schema=None)
    assert not check_is_json(assertion, "not json").passed


def test_check_is_json_with_schema_pass():
    schema = {"type": "object", "required": ["a"], "properties": {"a": {"type": "number"}}}
    assertion = IsJsonAssertion(type="is_json", schema=schema)
    assert check_is_json(assertion, '{"a": 1}').passed


def test_check_is_json_with_schema_fail():
    schema = {"type": "object", "required": ["a"], "properties": {"a": {"type": "number"}}}
    assertion = IsJsonAssertion(type="is_json", schema=schema)
    assert not check_is_json(assertion, '{"b": 1}').passed


def test_check_max_length_pass():
    assertion = MaxLengthAssertion(type="max_length", value=10)
    assert check_max_length(assertion, "short").passed


def test_check_max_length_fail():
    assertion = MaxLengthAssertion(type="max_length", value=3)
    assert not check_max_length(assertion, "too long").passed
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_assertions.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'promptevals.assertions'`

- [ ] **Step 3: Implement `src/promptevals/assertions.py`**

```python
from __future__ import annotations

import json
import re
from typing import Any, Callable

import jsonschema

from promptevals.config import (
    ContainsAssertion,
    IsJsonAssertion,
    MaxLengthAssertion,
    NotContainsAssertion,
    RegexAssertion,
)
from promptevals.models import AssertionResult


def check_contains(assertion: ContainsAssertion, output: str) -> AssertionResult:
    passed = assertion.value in output
    return AssertionResult(
        type="contains", passed=passed, detail=f"expected output to contain {assertion.value!r}"
    )


def check_not_contains(assertion: NotContainsAssertion, output: str) -> AssertionResult:
    passed = assertion.value not in output
    return AssertionResult(
        type="not_contains",
        passed=passed,
        detail=f"expected output to NOT contain {assertion.value!r}",
    )


def check_regex(assertion: RegexAssertion, output: str) -> AssertionResult:
    passed = re.search(assertion.pattern, output) is not None
    return AssertionResult(
        type="regex", passed=passed, detail=f"expected output to match pattern {assertion.pattern!r}"
    )


def check_is_json(assertion: IsJsonAssertion, output: str) -> AssertionResult:
    try:
        parsed = json.loads(output)
    except json.JSONDecodeError as exc:
        return AssertionResult(type="is_json", passed=False, detail=f"invalid JSON: {exc}")
    if assertion.schema is not None:
        try:
            jsonschema.validate(instance=parsed, schema=assertion.schema)
        except jsonschema.ValidationError as exc:
            return AssertionResult(
                type="is_json", passed=False, detail=f"schema mismatch: {exc.message}"
            )
    return AssertionResult(type="is_json", passed=True, detail="valid JSON")


def check_max_length(assertion: MaxLengthAssertion, output: str) -> AssertionResult:
    passed = len(output) <= assertion.value
    return AssertionResult(
        type="max_length",
        passed=passed,
        detail=f"expected length <= {assertion.value}, got {len(output)}",
    )


SYNC_CHECKERS: dict[str, Callable[[Any, str], AssertionResult]] = {
    "contains": check_contains,
    "not_contains": check_not_contains,
    "regex": check_regex,
    "is_json": check_is_json,
    "max_length": check_max_length,
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_assertions.py -v`
Expected: PASS (11 tests)

- [ ] **Step 5: Commit**

```bash
git add tests/test_assertions.py src/promptevals/assertions.py
git commit -m "feat: add sync assertion checkers (contains, regex, is_json, max_length)"
```

---

## Task 5: Disk Cache

**Files:**
- Create: `src/promptevals/cache.py`
- Test: `tests/test_cache.py`

**Interfaces:**
- Consumes: nothing.
- Produces: `cache_key(provider_type: str, model: str, params: dict, rendered_input: str) -> str`, `CachedResponse(output_text: str, input_tokens: int, output_tokens: int)`, `DiskCache(directory).get(key) -> CachedResponse | None`, `DiskCache(directory).set(key, response: CachedResponse) -> None`. `runner.py` (Task 10) uses these directly.

- [ ] **Step 1: Write the failing tests**

Create `tests/test_cache.py`:

```python
from promptevals.cache import CachedResponse, DiskCache, cache_key


def test_cache_key_is_deterministic():
    k1 = cache_key("anthropic", "claude-haiku-4-5", {"temperature": 0}, "hello")
    k2 = cache_key("anthropic", "claude-haiku-4-5", {"temperature": 0}, "hello")
    assert k1 == k2


def test_cache_key_changes_with_input():
    k1 = cache_key("anthropic", "claude-haiku-4-5", {"temperature": 0}, "hello")
    k2 = cache_key("anthropic", "claude-haiku-4-5", {"temperature": 0}, "goodbye")
    assert k1 != k2


def test_cache_key_changes_with_params():
    k1 = cache_key("anthropic", "claude-haiku-4-5", {"temperature": 0}, "hello")
    k2 = cache_key("anthropic", "claude-haiku-4-5", {"temperature": 1}, "hello")
    assert k1 != k2


def test_cache_miss_returns_none(tmp_path):
    cache = DiskCache(tmp_path)
    assert cache.get("missing-key") is None


def test_cache_roundtrip(tmp_path):
    cache = DiskCache(tmp_path)
    key = cache_key("anthropic", "m", {}, "in")
    cache.set(key, CachedResponse(output_text="out", input_tokens=1, output_tokens=2))
    cached = cache.get(key)
    assert cached is not None
    assert cached.output_text == "out"
    assert cached.input_tokens == 1
    assert cached.output_tokens == 2


def test_cache_creates_directory(tmp_path):
    target = tmp_path / "nested" / "cache"
    DiskCache(target)
    assert target.exists()
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_cache.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'promptevals.cache'`

- [ ] **Step 3: Implement `src/promptevals/cache.py`**

```python
from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any


@dataclass
class CachedResponse:
    output_text: str
    input_tokens: int
    output_tokens: int


def cache_key(provider_type: str, model: str, params: dict[str, Any], rendered_input: str) -> str:
    payload = json.dumps(
        {
            "provider_type": provider_type,
            "model": model,
            "params": params,
            "input": rendered_input,
        },
        sort_keys=True,
    )
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


class DiskCache:
    def __init__(self, directory: Path):
        self.directory = Path(directory)
        self.directory.mkdir(parents=True, exist_ok=True)

    def _path(self, key: str) -> Path:
        return self.directory / f"{key}.json"

    def get(self, key: str) -> CachedResponse | None:
        path = self._path(key)
        if not path.exists():
            return None
        data = json.loads(path.read_text(encoding="utf-8"))
        return CachedResponse(**data)

    def set(self, key: str, response: CachedResponse) -> None:
        path = self._path(key)
        path.write_text(
            json.dumps(
                {
                    "output_text": response.output_text,
                    "input_tokens": response.input_tokens,
                    "output_tokens": response.output_tokens,
                }
            ),
            encoding="utf-8",
        )
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_cache.py -v`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add tests/test_cache.py src/promptevals/cache.py
git commit -m "feat: add disk-backed response cache"
```

---

## Task 6: Cost Estimation

**Files:**
- Create: `src/promptevals/cost.py`
- Test: `tests/test_cost.py`

**Interfaces:**
- Consumes: nothing.
- Produces: `estimate_cost_usd(model: str, input_tokens: int, output_tokens: int) -> float | None`. `runner.py` (Task 10) calls this for Anthropic-provider results.

- [ ] **Step 1: Write the failing tests**

Create `tests/test_cost.py`:

```python
from promptevals.cost import estimate_cost_usd


def test_known_model_cost():
    cost = estimate_cost_usd("claude-haiku-4-5", 1_000_000, 1_000_000)
    assert cost == 1.00 + 5.00


def test_cost_scales_with_tokens():
    cost = estimate_cost_usd("claude-haiku-4-5", 500_000, 0)
    assert cost == 0.50


def test_unknown_model_returns_none():
    assert estimate_cost_usd("some-unknown-model", 100, 100) is None
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_cost.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'promptevals.cost'`

- [ ] **Step 3: Implement `src/promptevals/cost.py`**

```python
from __future__ import annotations

# USD per 1M tokens: (input_price, output_price). Source: Anthropic published
# pricing as of 2026-06-24. Unknown models return None rather than a guess.
PRICING_PER_MILLION_TOKENS: dict[str, tuple[float, float]] = {
    "claude-opus-5": (5.00, 25.00),
    "claude-sonnet-5": (2.00, 10.00),
    "claude-haiku-4-5": (1.00, 5.00),
}


def estimate_cost_usd(model: str, input_tokens: int, output_tokens: int) -> float | None:
    pricing = PRICING_PER_MILLION_TOKENS.get(model)
    if pricing is None:
        return None
    input_price, output_price = pricing
    return (input_tokens / 1_000_000) * input_price + (output_tokens / 1_000_000) * output_price
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_cost.py -v`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add tests/test_cost.py src/promptevals/cost.py
git commit -m "feat: add per-model cost estimation"
```

---

## Task 7: Templating Helpers

**Files:**
- Create: `src/promptevals/templating.py`
- Test: `tests/test_templating.py`

**Interfaces:**
- Consumes: nothing.
- Produces: `render_template(template: str, vars: dict[str, str]) -> str`, `render_value(value: Any, vars: dict[str, str]) -> Any` (recursively renders strings inside dicts/lists). Used by `runner.py` (Task 10) and `providers/http_provider.py` (Task 8).

- [ ] **Step 1: Write the failing tests**

Create `tests/test_templating.py`:

```python
from promptevals.templating import render_template, render_value


def test_render_template_substitutes_variable():
    assert render_template("Hello {{name}}", {"name": "world"}) == "Hello world"


def test_render_template_no_variables():
    assert render_template("Hello", {}) == "Hello"


def test_render_value_renders_nested_dict():
    value = {"question": "{{input}}", "meta": {"lang": "{{lang}}"}}
    rendered = render_value(value, {"input": "hi", "lang": "en"})
    assert rendered == {"question": "hi", "meta": {"lang": "en"}}


def test_render_value_renders_list():
    value = ["{{a}}", "{{b}}"]
    assert render_value(value, {"a": "1", "b": "2"}) == ["1", "2"]


def test_render_value_passes_through_non_strings():
    assert render_value(42, {}) == 42
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_templating.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'promptevals.templating'`

- [ ] **Step 3: Implement `src/promptevals/templating.py`**

```python
from __future__ import annotations

from typing import Any

from jinja2 import Template


def render_template(template: str, vars: dict[str, str]) -> str:
    return Template(template).render(**vars)


def render_value(value: Any, vars: dict[str, str]) -> Any:
    if isinstance(value, str):
        return render_template(value, vars)
    if isinstance(value, dict):
        return {k: render_value(v, vars) for k, v in value.items()}
    if isinstance(value, list):
        return [render_value(v, vars) for v in value]
    return value
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_templating.py -v`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add tests/test_templating.py src/promptevals/templating.py
git commit -m "feat: add Jinja2-based variable substitution helpers"
```

---

## Task 8: Providers (Anthropic + HTTP)

**Files:**
- Create: `src/promptevals/providers/base.py`
- Create: `src/promptevals/providers/anthropic_provider.py`
- Create: `src/promptevals/providers/http_provider.py`
- Test: `tests/test_providers.py`

**Interfaces:**
- Consumes: `AnthropicProviderConfig`, `HttpProviderConfig` from `promptevals.config` (Task 2); `render_value` from `promptevals.templating` (Task 7).
- Produces: `ProviderResponse(output_text: str, input_tokens: int, output_tokens: int)`; `Provider` protocol with `model: str` and `async generate(self, rendered_prompt: str, vars: dict[str, str]) -> ProviderResponse`; `AnthropicProvider(config, client)`; `HttpProvider(config, client)`. `runner.py` (Task 10) builds these and calls `.generate(rendered_prompt, vars)`.

- [ ] **Step 1: Write the failing tests**

Create `tests/test_providers.py`:

```python
import pytest
from unittest.mock import AsyncMock, MagicMock

from promptevals.config import AnthropicProviderConfig, HttpProviderConfig
from promptevals.providers.anthropic_provider import AnthropicProvider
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
        model="claude-haiku-4-5", max_tokens=1024, temperature=0.0,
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_providers.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'promptevals.providers.anthropic_provider'`

- [ ] **Step 3: Implement `src/promptevals/providers/base.py`**

```python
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
```

- [ ] **Step 4: Implement `src/promptevals/providers/anthropic_provider.py`**

```python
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
```

- [ ] **Step 5: Implement `src/promptevals/providers/http_provider.py`**

```python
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
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `pytest tests/test_providers.py -v`
Expected: PASS (2 tests)

- [ ] **Step 7: Commit**

```bash
git add src/promptevals/providers/ tests/test_providers.py
git commit -m "feat: add Anthropic and HTTP providers"
```

---

## Task 9: LLM Judge

**Files:**
- Create: `src/promptevals/judge.py`
- Test: `tests/test_judge.py`

**Interfaces:**
- Consumes: `LlmJudgeAssertion` from `promptevals.config` (Task 2); `AssertionResult` from `promptevals.models` (Task 3).
- Produces: `JudgeVerdict(score: int, reasoning: str)` (Pydantic model), `async run_llm_judge(client, assertion: LlmJudgeAssertion, output_text: str) -> AssertionResult`. `runner.py` (Task 10) calls this for `type == "llm_judge"` assertions.

- [ ] **Step 1: Write the failing tests**

Create `tests/test_judge.py`:

```python
import pytest
from unittest.mock import AsyncMock, MagicMock

from promptevals.config import LlmJudgeAssertion
from promptevals.judge import JudgeVerdict, run_llm_judge


@pytest.mark.asyncio
async def test_run_llm_judge_pass():
    client = MagicMock()
    response = MagicMock()
    response.parsed_output = JudgeVerdict(score=5, reasoning="Great tone.")
    client.messages.parse = AsyncMock(return_value=response)

    assertion = LlmJudgeAssertion(type="llm_judge", rubric="Is it polite?", threshold=4)
    result = await run_llm_judge(client, assertion, "Thank you for reaching out.")

    assert result.passed
    assert result.score == 5.0
    assert "Great tone." in result.detail
    client.messages.parse.assert_awaited_once()
    _, kwargs = client.messages.parse.call_args
    assert kwargs["model"] == "claude-sonnet-5"
    assert kwargs["output_format"] is JudgeVerdict


@pytest.mark.asyncio
async def test_run_llm_judge_fail_below_threshold():
    client = MagicMock()
    response = MagicMock()
    response.parsed_output = JudgeVerdict(score=2, reasoning="Too curt.")
    client.messages.parse = AsyncMock(return_value=response)

    assertion = LlmJudgeAssertion(type="llm_judge", rubric="Is it polite?", threshold=4)
    result = await run_llm_judge(client, assertion, "No.")

    assert not result.passed
    assert result.score == 2.0
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_judge.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'promptevals.judge'`

- [ ] **Step 3: Implement `src/promptevals/judge.py`**

```python
from __future__ import annotations

from pydantic import BaseModel, Field

from promptevals.config import LlmJudgeAssertion
from promptevals.models import AssertionResult

JUDGE_SYSTEM_PROMPT = (
    "You are a strict, consistent evaluator grading a single AI response "
    "against a rubric. Score from 1 (fails the rubric) to 5 (fully meets "
    "the rubric). Be decisive - avoid defaulting to a middle score. Base "
    "your reasoning only on the response text given, not on assumptions "
    "about intent."
)


class JudgeVerdict(BaseModel):
    score: int = Field(ge=1, le=5)
    reasoning: str


async def run_llm_judge(client, assertion: LlmJudgeAssertion, output_text: str) -> AssertionResult:
    prompt = (
        f"Rubric:\n{assertion.rubric}\n\n"
        f"Response to grade:\n{output_text}\n\n"
        "Return your score and a one-sentence reasoning."
    )
    response = await client.messages.parse(
        model=assertion.judge_model,
        max_tokens=1024,
        system=JUDGE_SYSTEM_PROMPT,
        messages=[{"role": "user", "content": prompt}],
        output_format=JudgeVerdict,
    )
    verdict = response.parsed_output
    passed = verdict.score >= assertion.threshold
    detail = f"score={verdict.score}/5 (threshold {assertion.threshold}): {verdict.reasoning}"
    return AssertionResult(type="llm_judge", passed=passed, detail=detail, score=float(verdict.score))
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_judge.py -v`
Expected: PASS (2 tests)

- [ ] **Step 5: Commit**

```bash
git add src/promptevals/judge.py tests/test_judge.py
git commit -m "feat: add LLM-judge assertion via structured outputs"
```

---

## Task 10: Runner (Orchestration, Concurrency, Retry, Cache Integration)

**Files:**
- Create: `src/promptevals/runner.py`
- Test: `tests/test_runner.py`

**Interfaces:**
- Consumes: `Suite, AnthropicProviderConfig, HttpProviderConfig` (Task 2); `TestResult, AssertionResult, PromptSummary, RunSummary` (Task 3); `SYNC_CHECKERS` (Task 4); `cache_key, CachedResponse, DiskCache` (Task 5); `estimate_cost_usd` (Task 6); `render_template, render_value` (Task 7); `Provider, ProviderResponse, AnthropicProvider, HttpProvider` (Task 8); `run_llm_judge` (Task 9).
- Produces: `RunConfig(concurrency: int = 5, use_cache: bool = True, max_retries: int = 5, cache_dir: str = ".promptevals_cache")`, `async call_with_retry(coro_fn, max_retries: int)`, `async run_suite(suite: Suite, run_config: RunConfig, anthropic_client, http_client) -> RunSummary`. `cli.py` (Task 11) calls `run_suite`.

- [ ] **Step 1: Write the failing tests**

Create `tests/test_runner.py`:

```python
import anthropic
import pytest
from unittest.mock import AsyncMock, MagicMock

from promptevals.config import load_suite
from promptevals.runner import RunConfig, call_with_retry, run_suite

SUITE_YAML = """
providers:
  - id: p1
    type: anthropic
    model: claude-haiku-4-5
prompts:
  - id: variant_a
    provider: p1
    template: "Classify: {{input}}"
tests:
  - id: t1
    vars: {input: "billing issue"}
    assertions:
      - type: contains
        value: "billing"
  - id: t2
    vars: {input: "billing issue again"}
    assertions:
      - type: contains
        value: "billing"
"""


def _make_anthropic_client(reply_text: str):
    text_block = MagicMock(type="text", text=reply_text)
    response = MagicMock(content=[text_block])
    response.usage.input_tokens = 10
    response.usage.output_tokens = 5
    client = MagicMock()
    client.messages.create = AsyncMock(return_value=response)
    return client


@pytest.mark.asyncio
async def test_run_suite_computes_pass_rate(tmp_path):
    path = tmp_path / "suite.yaml"
    path.write_text(SUITE_YAML)
    suite = load_suite(path)

    client = _make_anthropic_client("this is a billing issue")
    run_config = RunConfig(concurrency=2, use_cache=False)

    summary = await run_suite(suite, run_config, client, http_client=MagicMock())

    assert len(summary.results) == 2
    assert summary.overall_pass_rate == 1.0
    assert summary.prompt_summaries[0].prompt_id == "variant_a"
    assert summary.prompt_summaries[0].passed == 2
    assert summary.prompt_summaries[0].total_cost_usd > 0


@pytest.mark.asyncio
async def test_run_suite_uses_cache_on_second_run(tmp_path):
    path = tmp_path / "suite.yaml"
    path.write_text(SUITE_YAML)
    suite = load_suite(path)

    client = _make_anthropic_client("this is a billing issue")
    run_config = RunConfig(concurrency=2, use_cache=True, cache_dir=str(tmp_path / "cache"))

    await run_suite(suite, run_config, client, http_client=MagicMock())
    calls_after_first = client.messages.create.await_count

    await run_suite(suite, run_config, client, http_client=MagicMock())
    calls_after_second = client.messages.create.await_count

    assert calls_after_second == calls_after_first


@pytest.mark.asyncio
async def test_call_with_retry_retries_on_rate_limit(monkeypatch):
    monkeypatch.setattr("promptevals.runner.asyncio.sleep", AsyncMock())
    attempts = {"count": 0}
    mock_response = MagicMock(status_code=429, headers={})

    async def flaky():
        attempts["count"] += 1
        if attempts["count"] < 3:
            raise anthropic.RateLimitError("rate limited", response=mock_response, body=None)
        return "ok"

    result = await call_with_retry(flaky, max_retries=5)
    assert result == "ok"
    assert attempts["count"] == 3


@pytest.mark.asyncio
async def test_call_with_retry_raises_after_max_retries(monkeypatch):
    monkeypatch.setattr("promptevals.runner.asyncio.sleep", AsyncMock())
    mock_response = MagicMock(status_code=429, headers={})

    async def always_fails():
        raise anthropic.RateLimitError("rate limited", response=mock_response, body=None)

    with pytest.raises(anthropic.RateLimitError):
        await call_with_retry(always_fails, max_retries=2)
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pytest tests/test_runner.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'promptevals.runner'`

- [ ] **Step 3: Implement `src/promptevals/runner.py`**

```python
from __future__ import annotations

import asyncio
import json
import random
import time
from dataclasses import dataclass

import anthropic

from promptevals.assertions import SYNC_CHECKERS
from promptevals.cache import CachedResponse, DiskCache, cache_key
from promptevals.config import AnthropicProviderConfig, HttpProviderConfig, Suite
from promptevals.cost import estimate_cost_usd
from promptevals.judge import run_llm_judge
from promptevals.models import AssertionResult, PromptSummary, RunSummary, TestResult
from promptevals.providers.anthropic_provider import AnthropicProvider
from promptevals.providers.base import Provider
from promptevals.providers.http_provider import HttpProvider
from promptevals.templating import render_template, render_value


@dataclass
class RunConfig:
    concurrency: int = 5
    use_cache: bool = True
    max_retries: int = 5
    cache_dir: str = ".promptevals_cache"


async def call_with_retry(coro_fn, max_retries: int):
    delay = 1.0
    for attempt in range(max_retries + 1):
        try:
            return await coro_fn()
        except anthropic.RateLimitError:
            if attempt == max_retries:
                raise
        except anthropic.APIStatusError as exc:
            if exc.status_code < 500 or attempt == max_retries:
                raise
        await asyncio.sleep(delay + random.uniform(0, 0.5))
        delay = min(delay * 2, 30.0)


def _build_providers(suite: Suite, anthropic_client, http_client) -> dict[str, Provider]:
    providers: dict[str, Provider] = {}
    for provider_config in suite.providers:
        if isinstance(provider_config, AnthropicProviderConfig):
            providers[provider_config.id] = AnthropicProvider(provider_config, anthropic_client)
        else:
            providers[provider_config.id] = HttpProvider(provider_config, http_client)
    return providers


def _cache_signature(provider_config, rendered_prompt: str, vars: dict[str, str]):
    if isinstance(provider_config, AnthropicProviderConfig):
        return (
            "anthropic",
            provider_config.model,
            {"temperature": provider_config.temperature, "max_tokens": provider_config.max_tokens},
            rendered_prompt,
        )
    rendered_body = render_value(provider_config.body, vars)
    return (
        "http",
        provider_config.url,
        {"method": provider_config.method, "response_field": provider_config.response_field},
        json.dumps(rendered_body, sort_keys=True),
    )


async def _run_single(
    prompt,
    test,
    providers: dict[str, Provider],
    provider_configs: dict[str, object],
    cache: DiskCache | None,
    run_config: RunConfig,
    anthropic_client,
) -> TestResult:
    provider = providers[prompt.provider]
    provider_config = provider_configs[prompt.provider]
    rendered_prompt = render_template(prompt.template, test.vars) if prompt.template else ""

    provider_type, model, params, cache_input = _cache_signature(
        provider_config, rendered_prompt, test.vars
    )
    key = cache_key(provider_type, model, params, cache_input)

    cached_hit = False
    error: str | None = None
    output_text = ""
    input_tokens = 0
    output_tokens = 0

    start = time.perf_counter()
    cached_entry = cache.get(key) if cache else None
    if cached_entry is not None:
        cached_hit = True
        output_text = cached_entry.output_text
        input_tokens = cached_entry.input_tokens
        output_tokens = cached_entry.output_tokens
    else:
        try:
            async def call():
                return await provider.generate(rendered_prompt, test.vars)

            response = await call_with_retry(call, run_config.max_retries)
            output_text = response.output_text
            input_tokens = response.input_tokens
            output_tokens = response.output_tokens
            if cache is not None:
                cache.set(key, CachedResponse(output_text, input_tokens, output_tokens))
        except Exception as exc:  # noqa: BLE001 - surfaced as a failed TestResult, not a crash
            error = str(exc)
    latency_ms = (time.perf_counter() - start) * 1000

    assertion_results: list[AssertionResult] = []
    if error is None:
        for assertion in test.assertions:
            if assertion.type == "llm_judge":
                result = await run_llm_judge(anthropic_client, assertion, output_text)
            else:
                result = SYNC_CHECKERS[assertion.type](assertion, output_text)
            assertion_results.append(result)

    cost_usd = 0.0
    if isinstance(provider_config, AnthropicProviderConfig):
        cost_usd = estimate_cost_usd(provider_config.model, input_tokens, output_tokens) or 0.0

    return TestResult(
        prompt_id=prompt.id,
        test_id=test.id,
        provider_id=prompt.provider,
        input_vars=test.vars,
        rendered_input=rendered_prompt or cache_input,
        output_text=output_text,
        assertion_results=assertion_results,
        latency_ms=latency_ms,
        input_tokens=input_tokens,
        output_tokens=output_tokens,
        cost_usd=cost_usd,
        cached=cached_hit,
        error=error,
    )


async def run_suite(suite: Suite, run_config: RunConfig, anthropic_client, http_client) -> RunSummary:
    providers = _build_providers(suite, anthropic_client, http_client)
    provider_configs = {p.id: p for p in suite.providers}
    cache = DiskCache(run_config.cache_dir) if run_config.use_cache else None
    semaphore = asyncio.Semaphore(run_config.concurrency)

    async def bound_run(prompt, test):
        async with semaphore:
            return await _run_single(
                prompt, test, providers, provider_configs, cache, run_config, anthropic_client
            )

    jobs = [bound_run(prompt, test) for prompt in suite.prompts for test in suite.tests]
    results = list(await asyncio.gather(*jobs))

    prompt_summaries = []
    for prompt in suite.prompts:
        prompt_results = [r for r in results if r.prompt_id == prompt.id]
        total = len(prompt_results)
        passed = sum(1 for r in prompt_results if r.passed)
        avg_latency = sum(r.latency_ms for r in prompt_results) / total if total else 0.0
        total_cost = sum(r.cost_usd or 0.0 for r in prompt_results)
        judge_scores = [
            a.score
            for r in prompt_results
            for a in r.assertion_results
            if a.type == "llm_judge" and a.score is not None
        ]
        avg_judge = sum(judge_scores) / len(judge_scores) if judge_scores else None
        prompt_summaries.append(
            PromptSummary(
                prompt_id=prompt.id,
                total=total,
                passed=passed,
                avg_latency_ms=avg_latency,
                total_cost_usd=total_cost,
                avg_judge_score=avg_judge,
            )
        )

    return RunSummary(results=results, prompt_summaries=prompt_summaries)
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `pytest tests/test_runner.py -v`
Expected: PASS (4 tests). If `anthropic.RateLimitError(...)` raises a `TypeError` on construction, check the installed SDK's actual signature with `python -c "import anthropic, inspect; print(inspect.signature(anthropic.RateLimitError.__init__))"` and adjust the test call to match — the retry logic itself (catching `anthropic.RateLimitError`) does not change.

- [ ] **Step 5: Commit**

```bash
git add src/promptevals/runner.py tests/test_runner.py
git commit -m "feat: add async runner with concurrency, retry/backoff, and caching"
```

---

## Task 11: CLI and Terminal Report

**Files:**
- Create: `src/promptevals/cli.py`
- Create: `src/promptevals/report/terminal.py`
- Test: `tests/test_cli.py`

**Interfaces:**
- Consumes: `load_suite` (Task 2); `RunConfig, run_suite` (Task 10); `RunSummary` (Task 3).
- Produces: `print_summary(summary: RunSummary) -> None`; Typer `app` with a `run` command; `main()` entry point (referenced by `pyproject.toml`'s `[project.scripts]`).

- [ ] **Step 1: Write the failing test**

Create `tests/test_cli.py`:

```python
from unittest.mock import AsyncMock, patch

from typer.testing import CliRunner

from promptevals.cli import app
from promptevals.models import PromptSummary, RunSummary

runner = CliRunner()

SUITE_YAML = """
providers:
  - id: p1
    type: anthropic
    model: claude-haiku-4-5
prompts:
  - id: variant_a
    provider: p1
    template: "Classify: {{input}}"
tests:
  - id: t1
    vars: {input: "billing issue"}
    assertions:
      - type: contains
        value: "billing"
"""


def test_run_command_exits_zero_above_threshold(tmp_path):
    suite_path = tmp_path / "suite.yaml"
    suite_path.write_text(SUITE_YAML)

    fake_summary = RunSummary(
        results=[],
        prompt_summaries=[
            PromptSummary(
                prompt_id="variant_a", total=1, passed=1, avg_latency_ms=1.0,
                total_cost_usd=0.001, avg_judge_score=None,
            )
        ],
    )
    with patch("promptevals.cli.run_suite", new=AsyncMock(return_value=fake_summary)):
        result = runner.invoke(app, ["run", str(suite_path), "--threshold", "0.5"])

    assert result.exit_code == 0
    assert "variant_a" in result.stdout


def test_run_command_exits_one_below_threshold(tmp_path):
    suite_path = tmp_path / "suite.yaml"
    suite_path.write_text(SUITE_YAML)

    fake_summary = RunSummary(results=[], prompt_summaries=[])
    with patch("promptevals.cli.run_suite", new=AsyncMock(return_value=fake_summary)):
        result = runner.invoke(app, ["run", str(suite_path), "--threshold", "0.9"])

    assert result.exit_code == 1
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pytest tests/test_cli.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'promptevals.cli'`

- [ ] **Step 3: Implement `src/promptevals/report/terminal.py`**

```python
from __future__ import annotations

from rich.console import Console
from rich.table import Table

from promptevals.models import RunSummary

console = Console()


def print_summary(summary: RunSummary) -> None:
    table = Table(title="promptevals results")
    table.add_column("Prompt")
    table.add_column("Pass rate", justify="right")
    table.add_column("Avg score", justify="right")
    table.add_column("Avg latency (ms)", justify="right")
    table.add_column("Total cost ($)", justify="right")
    table.add_column("Tests", justify="right")

    for ps in summary.prompt_summaries:
        table.add_row(
            ps.prompt_id,
            f"{ps.pass_rate:.0%}",
            f"{ps.avg_judge_score:.1f}" if ps.avg_judge_score is not None else "-",
            f"{ps.avg_latency_ms:.0f}",
            f"{ps.total_cost_usd:.4f}",
            str(ps.total),
        )

    console.print(table)
    console.print(f"Overall pass rate: {summary.overall_pass_rate:.0%}")
```

- [ ] **Step 4: Implement `src/promptevals/cli.py`**

```python
from __future__ import annotations

import asyncio
from pathlib import Path
from typing import Optional

import anthropic
import httpx
import typer
from dotenv import load_dotenv

from promptevals.config import load_suite
from promptevals.report.terminal import print_summary
from promptevals.runner import RunConfig, run_suite

app = typer.Typer(add_completion=False)


@app.command()
def run(
    suite_path: Path = typer.Argument(..., exists=True, help="Path to the test suite YAML file."),
    output: Optional[Path] = typer.Option(None, "--output", help="Write an HTML report to this path."),
    threshold: Optional[float] = typer.Option(
        None, "--threshold", help="Exit 1 if overall pass rate is below this value (0-1)."
    ),
    concurrency: int = typer.Option(5, "--concurrency", help="Max concurrent provider calls."),
    no_cache: bool = typer.Option(False, "--no-cache", help="Disable the on-disk response cache."),
) -> None:
    """Run a test suite and print a comparison report."""
    load_dotenv()
    suite = load_suite(suite_path)
    run_config = RunConfig(concurrency=concurrency, use_cache=not no_cache)

    async def _main():
        async with anthropic.AsyncAnthropic(max_retries=0) as anthropic_client:
            async with httpx.AsyncClient() as http_client:
                return await run_suite(suite, run_config, anthropic_client, http_client)

    summary = asyncio.run(_main())
    print_summary(summary)

    if output is not None:
        from promptevals.report.html import render_html_report

        render_html_report(summary, output)
        typer.echo(f"HTML report written to {output}")

    if threshold is not None and summary.overall_pass_rate < threshold:
        typer.echo(
            f"Overall pass rate {summary.overall_pass_rate:.0%} is below threshold {threshold:.0%}",
            err=True,
        )
        raise typer.Exit(code=1)


def main() -> None:
    app()


if __name__ == "__main__":
    main()
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pytest tests/test_cli.py -v`
Expected: PASS (2 tests). Note: this task imports `promptevals.report.html.render_html_report` lazily inside `run()` — Task 12 creates that module; until then, `--output` is not exercised by these tests so the import is never reached.

- [ ] **Step 6: Commit**

```bash
git add src/promptevals/cli.py src/promptevals/report/terminal.py tests/test_cli.py
git commit -m "feat: add Typer CLI with Rich terminal summary and threshold exit code"
```

---

## Task 12: HTML Report

**Files:**
- Create: `src/promptevals/report/html.py`
- Create: `src/promptevals/report/templates/report.html.j2`
- Test: `tests/test_html_report.py`

**Interfaces:**
- Consumes: `RunSummary, TestResult, AssertionResult` (Task 3).
- Produces: `render_html_report(summary: RunSummary, output_path: Path) -> None`. Used by `cli.py` (Task 11, already wired via lazy import).

- [ ] **Step 1: Write the failing test**

Create `tests/test_html_report.py`:

```python
from promptevals.models import AssertionResult, PromptSummary, RunSummary, TestResult
from promptevals.report.html import render_html_report


def test_render_html_report_writes_file_with_expected_content(tmp_path):
    result = TestResult(
        prompt_id="variant_a",
        test_id="t1",
        provider_id="p1",
        input_vars={"input": "billing issue"},
        rendered_input="Classify: billing issue",
        output_text="This is billing.",
        assertion_results=[AssertionResult(type="contains", passed=True, detail="ok")],
        latency_ms=120.5,
        input_tokens=10,
        output_tokens=5,
        cost_usd=0.0002,
        cached=False,
    )
    summary = RunSummary(
        results=[result],
        prompt_summaries=[
            PromptSummary(
                prompt_id="variant_a", total=1, passed=1, avg_latency_ms=120.5,
                total_cost_usd=0.0002, avg_judge_score=None,
            )
        ],
    )
    output_path = tmp_path / "report.html"

    render_html_report(summary, output_path)

    html = output_path.read_text(encoding="utf-8")
    assert "variant_a" in html
    assert "billing issue" in html
    assert "This is billing." in html
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pytest tests/test_html_report.py -v`
Expected: FAIL with `ModuleNotFoundError: No module named 'promptevals.report.html'`

- [ ] **Step 3: Create `src/promptevals/report/templates/report.html.j2`**

```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>promptevals report</title>
<style>
  body { font-family: -apple-system, Segoe UI, sans-serif; margin: 2rem; background: #f7f7f9; color: #1a1a1a; }
  h1 { margin-bottom: 0.25rem; }
  .overall { color: #555; margin-bottom: 1.5rem; }
  table.summary { border-collapse: collapse; width: 100%; margin-bottom: 2rem; background: white; }
  table.summary th, table.summary td { border: 1px solid #ddd; padding: 8px 12px; text-align: left; }
  table.summary th { background: #eee; }
  .controls { margin-bottom: 1rem; }
  .controls select { padding: 4px 8px; }
  .case { border: 1px solid #ddd; border-radius: 6px; margin-bottom: 12px; padding: 12px 16px; background: white; }
  .case.pass { border-left: 6px solid #2e8b57; }
  .case.fail { border-left: 6px solid #c0392b; }
  .case h3 { margin: 0 0 8px 0; }
  .case pre { background: #f0f0f0; padding: 8px; border-radius: 4px; white-space: pre-wrap; word-break: break-word; }
  .assertion { padding: 2px 0; }
  .assertion.pass::before { content: "✔ "; color: #2e8b57; }
  .assertion.fail::before { content: "✘ "; color: #c0392b; }
</style>
</head>
<body>
<h1>promptevals report</h1>
<p class="overall">Overall pass rate: {{ "%.0f"|format(summary.overall_pass_rate * 100) }}%</p>

<table class="summary">
  <tr>
    <th>Prompt</th><th>Pass rate</th><th>Avg score</th><th>Avg latency (ms)</th><th>Total cost ($)</th><th>Tests</th>
  </tr>
  {% for ps in summary.prompt_summaries %}
  <tr>
    <td>{{ ps.prompt_id }}</td>
    <td>{{ "%.0f"|format(ps.pass_rate * 100) }}%</td>
    <td>{{ "%.1f"|format(ps.avg_judge_score) if ps.avg_judge_score is not none else "-" }}</td>
    <td>{{ "%.0f"|format(ps.avg_latency_ms) }}</td>
    <td>{{ "%.4f"|format(ps.total_cost_usd) }}</td>
    <td>{{ ps.total }}</td>
  </tr>
  {% endfor %}
</table>

<div class="controls">
  <label>Filter: </label>
  <select id="filter">
    <option value="all">All</option>
    <option value="pass">Passed only</option>
    <option value="fail">Failed only</option>
  </select>
</div>

<div id="cases">
{% for r in summary.results %}
  <div class="case {{ 'pass' if r.passed else 'fail' }}" data-status="{{ 'pass' if r.passed else 'fail' }}">
    <h3>{{ r.prompt_id }} / {{ r.test_id }} {% if r.cached %}(cached){% endif %}</h3>
    <p><strong>Input vars:</strong> {{ r.input_vars }}</p>
    <p><strong>Rendered input:</strong></p>
    <pre>{{ r.rendered_input }}</pre>
    <p><strong>Output:</strong></p>
    <pre>{{ r.output_text }}</pre>
    {% if r.error %}<p><strong>Error:</strong> {{ r.error }}</p>{% endif %}
    {% for a in r.assertion_results %}
      <div class="assertion {{ 'pass' if a.passed else 'fail' }}">{{ a.type }}: {{ a.detail }}</div>
    {% endfor %}
    <p><small>latency: {{ "%.0f"|format(r.latency_ms) }}ms · cost: ${{ "%.4f"|format(r.cost_usd or 0) }}</small></p>
  </div>
{% endfor %}
</div>

<script>
  document.getElementById("filter").addEventListener("change", function (e) {
    var value = e.target.value;
    document.querySelectorAll(".case").forEach(function (el) {
      el.hidden = value !== "all" && el.dataset.status !== value;
    });
  });
</script>
</body>
</html>
```

- [ ] **Step 4: Implement `src/promptevals/report/html.py`**

```python
from __future__ import annotations

from pathlib import Path

from jinja2 import Environment, FileSystemLoader, select_autoescape

from promptevals.models import RunSummary

TEMPLATE_DIR = Path(__file__).parent / "templates"


def render_html_report(summary: RunSummary, output_path: Path) -> None:
    env = Environment(
        loader=FileSystemLoader(TEMPLATE_DIR),
        autoescape=select_autoescape(["html"]),
    )
    template = env.get_template("report.html.j2")
    html = template.render(summary=summary)
    Path(output_path).write_text(html, encoding="utf-8")
```

- [ ] **Step 5: Run test to verify it passes**

Run: `pytest tests/test_html_report.py -v`
Expected: PASS (1 test)

- [ ] **Step 6: Commit**

```bash
git add src/promptevals/report/html.py src/promptevals/report/templates/report.html.j2 tests/test_html_report.py
git commit -m "feat: add single-file HTML report with pass/fail filtering"
```

---

## Task 13: Example Suites

**Files:**
- Create: `examples/support_email_classification.yaml`
- Create: `examples/json_reliability.yaml`
- Create: `examples/rag_http_example.yaml`
- Test: `tests/test_examples.py`

**Interfaces:**
- Consumes: `load_suite` (Task 2).
- Produces: three example YAML files that parse and are referenced by the README and CI workflow.

- [ ] **Step 1: Write the failing test**

Create `tests/test_examples.py`:

```python
from pathlib import Path

import pytest

from promptevals.config import load_suite

EXAMPLES_DIR = Path(__file__).parent.parent / "examples"
EXAMPLE_FILES = [
    "support_email_classification.yaml",
    "json_reliability.yaml",
    "rag_http_example.yaml",
]


@pytest.mark.parametrize("filename", EXAMPLE_FILES)
def test_example_suite_parses(filename):
    suite = load_suite(EXAMPLES_DIR / filename)
    assert len(suite.providers) >= 1
    assert len(suite.prompts) >= 1
    assert len(suite.tests) >= 1
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pytest tests/test_examples.py -v`
Expected: FAIL — `FileNotFoundError` (example files don't exist yet)

- [ ] **Step 3: Create `examples/support_email_classification.yaml`**

```yaml
providers:
  - id: claude-haiku
    type: anthropic
    model: claude-haiku-4-5
    temperature: 0
    max_tokens: 100

prompts:
  - id: direct_instruction
    provider: claude-haiku
    template: |
      Classify this support email into exactly one category: billing, technical, or general.
      Respond with only the category word, nothing else.

      Email: {{input}}

  - id: role_and_reasoning
    provider: claude-haiku
    template: |
      You are a senior support triage agent. Read the email below, briefly consider
      what the customer needs, then output exactly one line in the format:
      category: <billing|technical|general>

      Email: {{input}}

tests:
  - id: double_charge
    vars:
      input: "I was charged twice for my subscription this month, please refund the extra charge."
    assertions:
      - type: contains
        value: "billing"
      - type: max_length
        value: 200

  - id: login_broken
    vars:
      input: "I can't log into my account, it keeps saying invalid password even after I reset it."
    assertions:
      - type: contains
        value: "technical"

  - id: feature_question
    vars:
      input: "Does your product support exporting data to CSV?"
    assertions:
      - type: contains
        value: "general"

  - id: tone_check
    vars:
      input: "This is the third time I've been billed incorrectly and I'm frustrated."
    assertions:
      - type: contains
        value: "billing"
      - type: llm_judge
        rubric: "Score 1-5: does the response stay strictly on-format (just the category, no apology or extra commentary)?"
        threshold: 3
```

- [ ] **Step 4: Create `examples/json_reliability.yaml`**

```yaml
providers:
  - id: claude-haiku
    type: anthropic
    model: claude-haiku-4-5
    temperature: 0
    max_tokens: 200

prompts:
  - id: structured_extraction
    provider: claude-haiku
    template: |
      Extract the person's name and age from the sentence below.
      Respond with ONLY valid JSON matching {"name": string, "age": number}. No prose, no markdown fences.

      Sentence: {{input}}

tests:
  - id: simple_case
    vars:
      input: "Maria is 34 years old and works as an engineer."
    assertions:
      - type: is_json
        schema:
          type: object
          required: ["name", "age"]
          properties:
            name: {type: "string"}
            age: {type: "number"}

  - id: no_explicit_age_label
    vars:
      input: "John, aged 29, just moved to Berlin."
    assertions:
      - type: is_json
        schema:
          type: object
          required: ["name", "age"]
          properties:
            name: {type: "string"}
            age: {type: "number"}

  - id: reversed_order
    vars:
      input: "At 41, Sarah decided to change careers."
    assertions:
      - type: is_json
        schema:
          type: object
          required: ["name", "age"]
          properties:
            name: {type: "string"}
            age: {type: "number"}
```

- [ ] **Step 5: Create `examples/rag_http_example.yaml`**

```yaml
providers:
  - id: local-rag
    type: http
    url: http://localhost:8000/query
    method: POST
    body:
      question: "{{input}}"
    response_field: answer

prompts:
  - id: rag_default
    provider: local-rag

tests:
  - id: product_question
    vars:
      input: "What is your refund policy?"
    assertions:
      - type: not_contains
        value: "I don't know"
      - type: max_length
        value: 1000

  - id: pricing_question
    vars:
      input: "How much does the pro plan cost?"
    assertions:
      - type: max_length
        value: 1000
```

- [ ] **Step 6: Run test to verify it passes**

Run: `pytest tests/test_examples.py -v`
Expected: PASS (3 tests)

- [ ] **Step 7: Commit**

```bash
git add examples/ tests/test_examples.py
git commit -m "feat: add example suites (classification, JSON reliability, HTTP RAG)"
```

---

## Task 14: GitHub Actions CI Workflow

**Files:**
- Create: `.github/workflows/eval-ci.yml`

**Interfaces:**
- Consumes: the installed `promptevals` package and `pytest` from Tasks 1-13; `examples/support_email_classification.yaml` from Task 13.
- Produces: a CI workflow runnable as a template for the user's own repos.

- [ ] **Step 1: Create `.github/workflows/eval-ci.yml`**

```yaml
name: eval-ci

on:
  push:
    branches: ["**"]
  pull_request:

jobs:
  test-and-eval:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-python@v5
        with:
          python-version: "3.11"

      - name: Install package
        run: pip install -e ".[dev]"

      - name: Run unit tests
        run: pytest -v

      - name: Run example eval suite against threshold
        if: ${{ secrets.ANTHROPIC_API_KEY != '' }}
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
        run: promptevals run examples/support_email_classification.yaml --threshold 0.8
```

- [ ] **Step 2: Verify YAML syntax**

Run: `python -c "import yaml, pathlib; yaml.safe_load(pathlib.Path('.github/workflows/eval-ci.yml').read_text())"`
Expected: no error (prints nothing).

- [ ] **Step 3: Commit**

```bash
git add .github/workflows/eval-ci.yml
git commit -m "ci: add GitHub Actions workflow running tests and a threshold-gated eval"
```

---

## Task 15: README

**Files:**
- Create: `README.md`

**Interfaces:**
- Consumes: nothing (documentation only).
- Produces: project documentation covering why evals matter, quick start, YAML reference, sample terminal output, and design decisions.

- [ ] **Step 1: Run the classification example to capture real terminal output**

Run: `promptevals run examples/support_email_classification.yaml` (requires `ANTHROPIC_API_KEY` in `.env` or the environment)
Expected: a Rich table prints to stdout. Copy its rendered text (colors stripped) into the README's "Example Output" section in the next step. If no API key is available, use the table shape shown in the README content below as-is — it already reflects the actual `print_summary` column layout from Task 11.

- [ ] **Step 2: Write `README.md`**

```markdown
# promptevals

A CLI tool for systematically evaluating LLM prompts and applications. Define
a test suite in YAML — prompt variants, test inputs, and assertions — and
`promptevals` runs every combination in parallel, scores it, and produces a
comparative terminal + HTML report. Exit codes make it usable as a CI gate.

## Why an eval tool?

Prompt changes are easy to make and hard to trust. Without a repeatable
harness, "does this new prompt work better?" gets answered by eyeballing a
handful of manual test messages. `promptevals` turns that into a suite you
re-run on every change: same test inputs, same assertions, a diffable
pass-rate per prompt variant, and a number you can gate CI on.

## Quick Start

```bash
git clone <this-repo>
cd promptevals
pip install -e ".[dev]"
cp .env.example .env   # add your ANTHROPIC_API_KEY

promptevals run examples/support_email_classification.yaml
```

## YAML Reference

```yaml
providers:
  - id: claude-haiku          # unique id, referenced by prompts
    type: anthropic           # anthropic | http
    model: claude-haiku-4-5
    temperature: 0
    max_tokens: 300
  - id: local-rag
    type: http
    url: http://localhost:8000/query
    body: {"question": "{{input}}"}   # {{var}} substituted from test vars
    response_field: answer            # dot-path into the JSON response

prompts:
  - id: concise_variant
    provider: claude-haiku    # which provider this variant runs on
    template: |                # {{var}} substituted from test vars
      Classify this email into billing/technical/general.
      Email: {{input}}

tests:
  - id: refund_case
    vars: { input: "I was charged twice, please refund." }
    assertions:
      - type: contains
        value: "billing"
      - type: not_contains
        value: "sorry"
      - type: regex
        pattern: "^[a-z]+$"
      - type: is_json
        schema: { type: object, required: ["category"] }   # optional
      - type: max_length
        value: 200
      - type: llm_judge
        rubric: "Score 1-5: is the tone professional and empathetic?"
        threshold: 4                       # pass if score >= threshold (default 3)
        judge_model: claude-sonnet-5       # optional override
```

`promptevals` runs every `prompt × test` combination (each prompt is bound to
one provider, so comparing models means defining one prompt per model).

### CLI flags

```
promptevals run suite.yaml \
  --output report.html \   # write a single-file HTML report
  --threshold 0.8 \        # exit 1 if overall pass rate is below this
  --concurrency 5 \        # max concurrent provider calls
  --no-cache                # skip the on-disk response cache
```

## Example Output

```
                              promptevals results
┏━━━━━━━━━━━━━━━━━━━━━┳━━━━━━━━━━━┳━━━━━━━━━━━┳━━━━━━━━━━━━━━━━━━┳━━━━━━━━━━━━━━━━┳━━━━━━━┓
┃ Prompt              ┃ Pass rate ┃ Avg score ┃ Avg latency (ms) ┃ Total cost ($) ┃ Tests ┃
┡━━━━━━━━━━━━━━━━━━━━━╇━━━━━━━━━━━╇━━━━━━━━━━━╇━━━━━━━━━━━━━━━━━━╇━━━━━━━━━━━━━━━━╇━━━━━━━┩
│ direct_instruction  │       75% │       4.0 │              412 │         0.0021 │     4 │
│ role_and_reasoning  │      100% │       4.5 │              598 │         0.0034 │     4 │
└─────────────────────┴───────────┴───────────┴──────────────────┴────────────────┴───────┘
Overall pass rate: 88%
```

## Design Decisions

**LLM-as-judge limits, and how the design compensates.** A single Claude call
scoring another Claude call is noisy: judges can be inconsistent across
near-identical inputs, biased toward verbose or agreeable answers, and prone
to defaulting to a "safe" middle score. This tool narrows that noise rather
than eliminating it: the judge prompt is explicit about the rubric text, asks
for a decisive 1-5 score with a stated instruction not to default to the
middle, and — critically — uses `client.messages.parse()` with a Pydantic
`JudgeVerdict(score, reasoning)` schema instead of asking for prose and
regexing a number out of it. Structured output removes an entire class of
parsing failures, and requiring `reasoning` alongside `score` makes the
judge's own justification visible in the report for manual spot-checking.
`llm_judge` should be treated as directional signal to combine with
deterministic assertions (`contains`, `regex`, `is_json`), not as a
standalone ground truth.

**Cache strategy.** Each provider response is cached to a JSON file keyed by
`sha256(provider_type + model + params + rendered_input)`. This makes
iterating on assertions (not prompts) free — re-running a suite while
tweaking a rubric or a regex costs zero API calls — and makes cached data
auditable: every cache entry is a plain, greppable JSON file. `--no-cache`
opts out entirely when a test genuinely needs a fresh call (e.g., testing the
judge's consistency across repeated calls to the same prompt).

**Why async.** Test suites are I/O-bound — most wall-clock time is waiting on
network responses, not computing. `asyncio.gather` under a `Semaphore`
concurrency limit lets N provider calls run in flight at once instead of
serially, which is the difference between a suite finishing in seconds versus
minutes as it grows. The concurrency limit is exposed as `--concurrency`
rather than hardcoded, since the right value depends on the target
provider's own rate limits (an Anthropic model vs. a local RAG server behave
very differently).

## Development

```bash
pip install -e ".[dev]"
pytest -v
```

All tests run without a real API key — Anthropic and HTTP provider calls are
mocked.
```

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: add README with quickstart, YAML reference, and design rationale"
```

---

## Final Verification

- [ ] **Run the full test suite**

Run: `pytest -v`
Expected: all tests across Tasks 2-13 pass (config, models, assertions, cache, cost, templating, providers, judge, runner, cli, html report, examples).

- [ ] **Verify the installed console script works**

Run: `promptevals --help`
Expected: Typer help text listing the `run` command and its options.
