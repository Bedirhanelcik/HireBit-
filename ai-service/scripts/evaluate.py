"""Run one measurement and write eval/results/<name>.json.

    uv run --no-editable python scripts/evaluate.py fairness
    uv run --no-editable python scripts/evaluate.py validity
    uv run --no-editable python scripts/evaluate.py retrieval      # embeddings only
    uv run --no-editable python scripts/evaluate.py router [--limit N]
    uv run --no-editable python scripts/evaluate.py citations
    uv run --no-editable python scripts/evaluate.py memory
    uv run --no-editable python scripts/evaluate.py writer [--pairs 21]
    uv run --no-editable python scripts/evaluate.py models         # two free models, same task
    uv run --no-editable python scripts/evaluate.py returning [--scenarios 20]
    uv run --no-editable python scripts/evaluate.py traces         # from writer.json
    uv run --no-editable python scripts/evaluate.py ops            # log analyser: fault injection, self-repair
    uv run --no-editable python scripts/evaluate.py figures        # PNGs from the results

fairness, validity and ops need no key. The others use the model, cache every answer
under eval/cache/, and stop at the first quota refusal, saying so in "status".
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from cvai.evaluation import data, figures, live, offline, ops  # noqa: E402


def main() -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    logging.basicConfig(level=logging.WARNING)
    parser = argparse.ArgumentParser()
    parser.add_argument("measure")
    parser.add_argument("--limit", type=int, default=None, help="most model calls (or runs) to spend")
    parser.add_argument("--pairs", type=int, default=21)
    parser.add_argument("--scenarios", type=int, default=20)
    args = parser.parse_args()

    runners = {
        "fairness": offline.fairness,
        "validity": offline.ats_validity,
        "retrieval": lambda: live.retrieval(limit=args.limit),
        "router": lambda: live.router(limit=args.limit),
        "citations": lambda: live.citations(limit=args.limit),
        "memory": lambda: live.memory(limit=args.limit),
        "writer": lambda: live.writer_runs(pairs=args.pairs, limit=args.limit),
        "returning": lambda: live.returning(scenarios=args.scenarios, limit=args.limit),
        "models": lambda: live.models(limit=args.limit),
        "ops": ops.ops,
        "traces": lambda: live.traces(json.loads((data.RESULTS / "writer.json").read_text("utf-8"))),
    }
    if args.measure == "figures":
        for path in figures.draw_all():
            print(path)
        return 0
    if args.measure not in runners:
        print(f"Unknown measure. Choose one of: {', '.join([*runners, 'figures'])}")
        return 2
    result = runners[args.measure]()
    if args.measure not in ("fairness", "validity", "traces", "models", "retrieval", "ops"):
        # Which model produced the numbers, so a result never outlives its setup.
        from cvai.config import CvaiSettings

        settings = CvaiSettings()
        result = {"model": settings.cvai_model, "fallback_models": settings.cvai_fallback_models, **result}
    name = "ats_validity" if args.measure == "validity" else args.measure
    path = data.write_result(name, result)
    print(f"{path.name}: status={result.get('status')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
