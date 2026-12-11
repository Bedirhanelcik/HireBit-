from __future__ import annotations

import asyncio
import os
from pathlib import Path
from typing import Optional

import anthropic
import httpx
import typer
from dotenv import load_dotenv
from google import genai

from promptevals.config import load_suite
from promptevals.report.terminal import print_summary
from promptevals.runner import RunConfig, run_suite

app = typer.Typer(add_completion=False)


@app.callback()
def callback() -> None:
    """promptevals - systematically evaluate LLM prompts and applications."""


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

    gemini_api_key = os.environ.get("GEMINI_API_KEY")
    gemini_client = genai.Client(api_key=gemini_api_key) if gemini_api_key else None

    async def _main():
        async with anthropic.AsyncAnthropic(max_retries=0) as anthropic_client:
            async with httpx.AsyncClient() as http_client:
                return await run_suite(
                    suite, run_config, anthropic_client, http_client, gemini_client
                )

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
