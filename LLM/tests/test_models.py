from promptevals.models import AssertionResult, EvalResult, PromptSummary, RunSummary


def _result(passed_flags, error=None):
    return EvalResult(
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
