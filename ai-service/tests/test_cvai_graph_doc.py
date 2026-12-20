"""docs/graph.md must show the graph that actually runs."""

from __future__ import annotations

import importlib.util
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "export_graph.py"


def test_the_diagram_matches_the_code() -> None:
    spec = importlib.util.spec_from_file_location("export_graph", SCRIPT)
    assert spec and spec.loader
    script = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(script)
    if not script.TARGET.exists():
        pytest.skip("docs/ is not part of this copy (it lives in the repository)")
    assert script.TARGET.read_text(encoding="utf-8") == script.render(), (
        "Run: uv run --no-editable python scripts/export_graph.py"
    )
