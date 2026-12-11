# promptevals — Design Spec

Date: 2026-09-26

## Purpose

A portfolio-scoped CLI tool that systematically evaluates LLM prompts and
applications. A user defines a test suite in YAML (providers, prompt
variants, test cases, assertions); the tool runs every prompt × test
combination in parallel against Claude (or an arbitrary HTTP endpoint),
scores the results, and produces a comparative report (terminal + HTML).
Designed to be usable as a CI gate via `--threshold`.

## Package / CLI

- Python package name: `promptevals` (`src/promptevals/` layout).
- Console script: `promptevals` (not `eval` — `eval` is a bash/zsh shell
  builtin and would shadow a PATH executable of the same name).
- Installed via `pip install -e .`; primary command: `promptevals run suite.yaml`.

## YAML Schema

```yaml
providers:
  - id: claude-haiku            # unique id, referenced by prompts
    type: anthropic             # anthropic | http
    model: claude-haiku-4-5
    temperature: 0
    max_tokens: 300
  - id: local-rag
    type: http
    url: http://localhost:8000/query
    method: POST                # default POST
    body: {"question": "{{input}}"}   # Jinja-style {{var}} substitution from test vars
    response_field: answer      # dot-path into the JSON response to extract as text

prompts:
  - id: concise_variant
    provider: claude-haiku      # required: which provider this variant runs on
    template: |                 # required for anthropic providers; optional for http
      Classify this email into billing/technical/general.
      Email: {{input}}

tests:
  - id: refund_case
    vars:
      input: "I was charged twice, please refund."
    assertions:
      - type: contains
        value: "billing"
      - type: not_contains
        value: "sorry"
      - type: regex
        pattern: "^[a-z]+$"
      - type: is_json
        schema: {...}           # optional JSON Schema
      - type: max_length
        value: 200
      - type: llm_judge
        rubric: "Score 1-5: is the tone professional and empathetic?"
        threshold: 4             # pass if score >= threshold (default 3)
        judge_model: claude-sonnet-5   # optional override
```

Execution model: the tool runs the cross product of `prompts × tests`
(each prompt is already bound to one provider, so comparing providers
means defining one prompt per provider). Results are grouped by prompt
`id` for reporting.

## Module Layout

```
src/promptevals/
  cli.py                 Typer app; `run` command; wires flags to runner
  config.py              Pydantic models (Suite, Provider, Prompt, Test, Assertion) + YAML loader
  models.py              Result types: AssertionResult, TestResult, RunSummary
  providers/
    base.py              Provider protocol: async generate(rendered) -> ProviderResponse
    anthropic_provider.py
    http_provider.py
  assertions.py          contains/not_contains/regex/is_json/max_length + registry
  judge.py               llm_judge assertion via client.messages.parse (Pydantic JudgeVerdict)
  runner.py              asyncio orchestration: semaphore concurrency, retry+backoff, cache glue
  cache.py               disk cache: sha256 key -> .promptevals_cache/<hash>.json
  cost.py                per-model $/1M token pricing table + cost calculation
  report/
    terminal.py          Rich summary table
    html.py               Jinja2 single-file HTML report
    templates/report.html.j2
```

## Key Decisions

1. **Structured judge output**: `judge.py` calls
   `client.messages.parse(model=..., output_format=JudgeVerdict, ...)`
   where `JudgeVerdict` is a Pydantic model (`score: int`, `reasoning: str`).
   This is Anthropic's current recommended structured-output mechanism —
   it validates the response against the schema, removing the need to
   hand-parse JSON out of free text.
2. **Cache**: plain JSON files under `.promptevals_cache/`, one file per
   cache key (`sha256` of provider type + model + params + rendered
   input). Chosen over a DB for zero dependencies and easy manual
   inspection/deletion — appropriate at this project's scale.
   `--no-cache` skips both reads and writes.
3. **Retry/backoff**: the runner disables the SDK's built-in retries
   (`max_retries=0`) and implements its own async exponential backoff
   with jitter around `anthropic.RateLimitError` / 5xx `APIStatusError`,
   so behavior is visible, testable, and configurable independent of the
   SDK default.
4. **Concurrency**: `asyncio.Semaphore(concurrency)` guards provider
   calls; all `prompt × test` jobs are scheduled via `asyncio.gather`.
5. **Cost table**: a static dict in `cost.py` with current published
   Claude per-model pricing (Opus 5, Sonnet 5, Haiku 4.5, etc.); unknown
   models yield `cost=None` with a note rather than a guess.
6. **Exit code**: overall pass rate (assertions passed / total assertions
   run) compared against `--threshold`; below threshold → `exit(1)`.
7. **HTTP provider**: `body` values support `{{var}}` substitution from
   the test's `vars`; `response_field` is a dot-path extracted from the
   JSON response and used as the text passed into assertions.

## CLI Flags

`promptevals run suite.yaml [--output report.html] [--threshold 0.8] [--concurrency 5] [--no-cache]`

## Testing

pytest + pytest-asyncio. Anthropic API calls (including the judge) are
mocked — no test requires a real API key. Covers: each assertion type,
cache read/write roundtrip, config parsing (valid + invalid YAML),
`{{var}}` template rendering, cost calculation.

## Examples (examples/)

- `support_email_classification.yaml` — two prompt variants (same
  provider) compared on a shared set of classification tests.
- `json_reliability.yaml` — tests `is_json` (+ schema) reliability across
  repeated inputs.
- `rag_http_example.yaml` — HTTP provider hitting a local
  `POST /query {"question": ...}` → `{"answer": ...}` endpoint.

## CI

`.github/workflows/eval-ci.yml` — on push, installs the package, runs
`pytest`, then runs one example suite with `--threshold`, reading
`ANTHROPIC_API_KEY` from repository secrets.

## Out of Scope (YAGNI)

- No `promptevals init` scaffolding command.
- No web UI / server mode.
- No provider types beyond `anthropic` and `http`.
- No persistent database — cache is the only on-disk state.
