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
