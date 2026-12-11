from __future__ import annotations

from dataclasses import dataclass


@dataclass
class AssertionResult:
    type: str
    passed: bool
    detail: str
    score: float | None = None


@dataclass
class EvalResult:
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
    results: list[EvalResult]
    prompt_summaries: list[PromptSummary]

    @property
    def overall_pass_rate(self) -> float:
        total_assertions = sum(len(r.assertion_results) for r in self.results)
        passed_assertions = sum(
            sum(1 for a in r.assertion_results if a.passed) for r in self.results
        )
        return passed_assertions / total_assertions if total_assertions else 0.0
