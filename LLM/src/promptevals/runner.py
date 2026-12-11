from __future__ import annotations

import asyncio
import json
import random
import time
from dataclasses import dataclass

import anthropic
from google.genai import errors as genai_errors

from promptevals.assertions import SYNC_CHECKERS
from promptevals.cache import CachedResponse, DiskCache, cache_key
from promptevals.config import AnthropicProviderConfig, GeminiProviderConfig, Suite
from promptevals.cost import estimate_cost_usd, estimate_gemini_cost_usd
from promptevals.judge import run_llm_judge
from promptevals.models import AssertionResult, EvalResult, PromptSummary, RunSummary
from promptevals.providers.anthropic_provider import AnthropicProvider
from promptevals.providers.base import Provider
from promptevals.providers.gemini_provider import GeminiProvider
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
        except genai_errors.APIError as exc:
            # Gemini's ClientError/ServerError split is by 4xx/5xx, not by
            # retryability, so check the status code directly (429 included).
            if (exc.code != 429 and exc.code < 500) or attempt == max_retries:
                raise
        await asyncio.sleep(delay + random.uniform(0, 0.5))
        delay = min(delay * 2, 30.0)


def _build_providers(
    suite: Suite, anthropic_client, http_client, gemini_client
) -> dict[str, Provider]:
    providers: dict[str, Provider] = {}
    for provider_config in suite.providers:
        if isinstance(provider_config, AnthropicProviderConfig):
            providers[provider_config.id] = AnthropicProvider(provider_config, anthropic_client)
        elif isinstance(provider_config, GeminiProviderConfig):
            providers[provider_config.id] = GeminiProvider(provider_config, gemini_client)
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
    if isinstance(provider_config, GeminiProviderConfig):
        return (
            "gemini",
            provider_config.model,
            {
                "temperature": provider_config.temperature,
                "max_output_tokens": provider_config.max_output_tokens,
            },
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
    gemini_client,
) -> EvalResult:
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
        except Exception as exc:  # noqa: BLE001 - surfaced as a failed EvalResult, not a crash
            error = str(exc)
    latency_ms = (time.perf_counter() - start) * 1000

    assertion_results: list[AssertionResult] = []
    if error is None:
        for assertion in test.assertions:
            try:
                if assertion.type == "llm_judge":
                    result = await run_llm_judge(
                        anthropic_client, gemini_client, assertion, output_text
                    )
                else:
                    result = SYNC_CHECKERS[assertion.type](assertion, output_text)
            except Exception as exc:  # noqa: BLE001 - surfaced as a failed assertion, not a crash
                result = AssertionResult(
                    type=assertion.type, passed=False, detail=f"assertion raised an error: {exc}"
                )
            assertion_results.append(result)

    cost_usd: float | None = 0.0
    if isinstance(provider_config, AnthropicProviderConfig):
        cost_usd = estimate_cost_usd(provider_config.model, input_tokens, output_tokens)
    elif isinstance(provider_config, GeminiProviderConfig):
        cost_usd = estimate_gemini_cost_usd(
            provider_config.model, input_tokens, output_tokens, provider_config.free_tier
        )

    return EvalResult(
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


async def run_suite(
    suite: Suite, run_config: RunConfig, anthropic_client, http_client, gemini_client=None
) -> RunSummary:
    providers = _build_providers(suite, anthropic_client, http_client, gemini_client)
    provider_configs = {p.id: p for p in suite.providers}
    cache = DiskCache(run_config.cache_dir) if run_config.use_cache else None
    semaphore = asyncio.Semaphore(run_config.concurrency)

    async def bound_run(prompt, test):
        async with semaphore:
            return await _run_single(
                prompt,
                test,
                providers,
                provider_configs,
                cache,
                run_config,
                anthropic_client,
                gemini_client,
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
