from unittest.mock import AsyncMock, patch

from typer.testing import CliRunner

from promptevals.cli import app
from promptevals.models import AssertionResult, EvalResult, PromptSummary, RunSummary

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

    passing_result = EvalResult(
        prompt_id="variant_a",
        test_id="t1",
        provider_id="p1",
        input_vars={"input": "billing issue"},
        rendered_input="Classify: billing issue",
        output_text="billing",
        assertion_results=[AssertionResult(type="contains", passed=True, detail="ok")],
        latency_ms=1.0,
        input_tokens=1,
        output_tokens=1,
        cost_usd=0.001,
        cached=False,
    )
    fake_summary = RunSummary(
        results=[passing_result],
        prompt_summaries=[
            PromptSummary(
                prompt_id="variant_a",
                total=1,
                passed=1,
                avg_latency_ms=1.0,
                total_cost_usd=0.001,
                avg_judge_score=None,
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
