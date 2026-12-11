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
