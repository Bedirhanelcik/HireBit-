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
cp .env.example .env   # add your ANTHROPIC_API_KEY and/or GEMINI_API_KEY

promptevals run examples/support_email_classification.yaml
```

### Gemini API key setup

To use the `gemini` provider (or a Gemini `judge_model`), get a free API key
from [Google AI Studio](https://aistudio.google.com/apikey) and add it to
your `.env`:

```
GEMINI_API_KEY=your-key-here
```

`.env` is git-ignored — never commit a real key. `promptevals` reads it only
from the environment (via `.env`), never from a YAML file or a CLI flag, so
a key can't accidentally end up in a suite file or shell history. Try it:

```bash
promptevals run examples/gemini_quick_check.yaml
```

## YAML Reference

```yaml
providers:
  - id: claude-haiku          # unique id, referenced by prompts
    type: anthropic           # anthropic | http | gemini
    model: claude-haiku-4-5
    temperature: 0
    max_tokens: 300
  - id: local-rag
    type: http
    url: http://localhost:8000/query
    body: {"question": "{{input}}"}   # {{var}} substituted from test vars
    response_field: answer            # dot-path into the JSON response
  - id: gemini-flash
    type: gemini
    model: gemini-2.5-flash    # optional, this is the default
    temperature: 0
    max_output_tokens: 1024
    free_tier: true            # optional, defaults true -- see Cost below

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
        judge_model: claude-sonnet-5       # optional; claude-* or gemini-* both work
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
opts out entirely when a test genuinely needs a fresh call.

**Multi-provider judge.** `llm_judge` isn't tied to Anthropic: `judge_model`'s
own prefix (`claude-*` vs `gemini-*`) picks the backend, the same way a
provider's `model` string already identifies its API. Gemini gets structured
output through its own native mechanism (`GenerateContentConfig(response_schema=...)`
+ `response.parsed`) rather than a copy of Anthropic's tool-use approach —
both backends validate into the same `JudgeVerdict(score, reasoning)` Pydantic
model, so the rest of the pipeline (thresholding, reporting) doesn't need to
know which provider actually judged the response.

**Gemini cost isn't hardcoded to zero.** Google's Gemini API free tier (via
AI Studio) is a documented $0 — that's a real fact from Google's own pricing
page, not an assumption, so `free_tier: true` (the default) reports `$0.0000`
correctly. Set `free_tier: false` for a paid-tier key and cost is computed
from a small, sourced pricing table in `cost.py` (`gemini-2.5-flash` at
$0.30/$2.50 per 1M input/output tokens, verified against
[ai.google.dev/gemini-api/docs/pricing](https://ai.google.dev/gemini-api/docs/pricing)
on 2026-09-26). A model not in that table returns `None` rather than a
guessed number — the same contract Anthropic's `estimate_cost_usd` already
uses for unrecognized models. Gemini pricing changes over time (e.g. some
Flash tiers carry promotional pricing through the end of 2026); re-verify
against the official page before trusting paid-tier numbers for a model not
already listed.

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

All tests run without a real API key — Anthropic, Gemini, and HTTP provider
calls are all mocked.
