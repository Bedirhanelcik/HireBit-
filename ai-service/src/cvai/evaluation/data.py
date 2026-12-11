"""Loading the evaluation datasets under eval/datasets/."""

from __future__ import annotations

import csv
import json
from datetime import date
from functools import cache
from pathlib import Path
from typing import Any

from cvai.contracts.job import StructuredJob
from cvai.jobs import from_file
from cvai.resume.contracts import StructuredResume
from cvai.scoring.match import ScorableResume

ROOT = Path(__file__).resolve().parents[3]
DATASETS = ROOT / "eval" / "datasets"
RESULTS = ROOT / "eval" / "results"
CACHE = ROOT / "eval" / "cache"
FIGURES = ROOT.parent / "docs" / "figures"
SEED = ROOT / "data" / "demo_jobs.json"

#: Experience is counted up to this day, so a rerun next month gives the same scores.
AS_OF = date(2026, 12, 1)


def load(name: str) -> Any:
    return json.loads((DATASETS / name).read_text("utf-8"))


@cache
def resumes() -> dict[str, dict[str, Any]]:
    return {item["id"]: item for item in load("resumes.json")}


def structured(resume_id: str) -> StructuredResume:
    return StructuredResume.model_validate(resumes()[resume_id]["structured"])


def scorable(resume: StructuredResume, text: str | None = None) -> ScorableResume:
    return ScorableResume.from_structured(resume, raw_text=text, as_of=AS_OF)


@cache
def jobs() -> dict[str, StructuredJob]:
    """Seed postings by slug."""
    raw = json.loads(SEED.read_text("utf-8"))["jobs"]
    # from_file keeps the file's order.
    return {item["id"]: posting.structured for item, posting in zip(raw, from_file(SEED), strict=True)}


def pairs() -> list[dict[str, Any]]:
    """The 60 resume-job pairs. Empty rater cells become None."""
    with (DATASETS / "pairs.csv").open(encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    for row in rows:
        row["design_fit"] = int(row["design_fit"])
        for key in ("rater_1", "rater_2", "rater_3"):
            row[key] = int(row[key]) if row[key].strip() else None
    return rows


def write_result(name: str, payload: dict[str, Any]) -> Path:
    RESULTS.mkdir(parents=True, exist_ok=True)
    path = RESULTS / f"{name}.json"
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=1, default=str) + "\n", "utf-8")
    return path
