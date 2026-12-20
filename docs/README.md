# docs

| Path | Content |
|---|---|
| [graph.md](graph.md) | The LangGraph run graph, generated from the code (Mermaid) |
| [figures/](figures/) | Evaluation charts, drawn from `ai-service/eval/results/*.json` (English copies in `figures/en/`) |
| [screenshots/](screenshots/) | Screenshots of the site, the panel, live agent traces and the test runs |

Regenerate the charts with `cd ai-service && uv run --no-editable python scripts/evaluate.py figures`
and the graph with `uv run --no-editable python scripts/export_graph.py`.
