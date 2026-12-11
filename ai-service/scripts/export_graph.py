"""Writes docs/graph.md from the graph in the code. Offline, no model calls.

    uv run --no-editable python scripts/export_graph.py
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TARGET = ROOT / "docs" / "graph.md"

sys.path.insert(0, str(ROOT / "ai-service" / "src"))

from cvai.orchestrator.graph import build_graph  # noqa: E402

TEMPLATE = """# Çalışma grafı

Bu dosya koddan üretilir, elle değiştirme:
`cd ai-service && uv run --no-editable python scripts/export_graph.py`

- Düz ok her zaman, kesikli ok koşula göre izlenir.
- `orchestrate` isteğe göre planı çıkarır. `dispatch` planın sıradaki aşamasındaki
  ajanları aynı anda başlatır, `collect` hepsini bekler.
- `writer` ve `critic` kendi alt grafında çalışır, en fazla 2 tur.
- `memory_load` kullanıcı hafızasını getirir; `memory_write` yeni bilgiyi hafıza araçlarıyla yazar;
  `reflection` Writer epizodunu kaydeder; `summarize` uzayan konuşmayı özetler.

```mermaid
{diagram}
```
"""


def render() -> str:
    return TEMPLATE.format(diagram=build_graph().get_graph(xray=True).draw_mermaid().strip())


if __name__ == "__main__":
    TARGET.write_text(render(), encoding="utf-8", newline="\n")
    print(f"Wrote {TARGET.relative_to(ROOT)}")
