from promptevals.models import AssertionResult, EvalResult, PromptSummary, RunSummary
from promptevals.report.html import render_html_report


def test_render_html_report_writes_file_with_expected_content(tmp_path):
    result = EvalResult(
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
                prompt_id="variant_a",
                total=1,
                passed=1,
                avg_latency_ms=120.5,
                total_cost_usd=0.0002,
                avg_judge_score=None,
            )
        ],
    )
    output_path = tmp_path / "report.html"

    render_html_report(summary, output_path)

    html = output_path.read_text(encoding="utf-8")
    assert "variant_a" in html
    assert "billing issue" in html
    assert "This is billing." in html
