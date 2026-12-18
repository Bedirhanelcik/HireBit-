"""Run the log analyser once over the real run history and keep the report.

    uv run --no-editable python scripts/ops_report.py [--hours 720] [--explain]

Reads `ai_runs`, `agent_steps` and `run_quality` from SUPABASE_DB_URL, checks
the network, the Gemini keys and the database, and writes
eval/results/ops_report.json, which the panel's "Sistem sağlığı" page shows
when it cannot reach a running service. `--explain` spends one model call on
the root-cause summary.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from cvai.api.main import build_provider  # noqa: E402
from cvai.config import CvaiSettings  # noqa: E402
from cvai.evaluation import data  # noqa: E402
from cvai.monitoring import events  # noqa: E402
from cvai.monitoring.monitor import OpsMonitor  # noqa: E402
from cvai.monitoring.samples import RecentRuns  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--hours", type=float, default=24 * 30)
    parser.add_argument("--explain", action="store_true")
    args = parser.parse_args()

    settings = CvaiSettings()
    monitor = OpsMonitor(
        provider=build_provider(settings),
        dsn=settings.database_url,
        recent=RecentRuns(),
        events=events.configure(None),
        keep_reports=True,
    )
    report = monitor.report(hours=args.hours, explain=args.explain)
    path = data.write_result("ops_report", report)
    print(f"{path.name}: state={report['state']} runs={report['stats']['runs']} "
          f"findings={len(report['findings'])} source={report['source']}")
    for finding in report["findings"]:
        print(f"  [{finding['severity']}] {finding['title']}: {finding['evidence']}")
    print(json.dumps(report["summary"], ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
