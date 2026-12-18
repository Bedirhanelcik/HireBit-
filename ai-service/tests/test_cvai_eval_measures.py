"""The evaluation's own logic, with no model behind it."""

import csv
import json

from cvai.evaluation import data, live, offline
from cvai.provider.errors import QuotaExhausted


def test_datasets_have_the_planned_sizes():
    assert len(data.pairs()) == 60
    assert len(data.load("router.json")) == 50
    assert len(data.load("rag.json")) == 50
    assert len(data.load("memory.json")) == 30
    assert len(data.load("returning.json")) == 20
    languages = {r["language"] for r in data.resumes().values()}
    assert languages == {"tr", "en"}


def test_every_pair_has_human_ratings_on_a_1_to_5_scale():
    with (data.DATASETS / "pairs.csv").open(encoding="utf-8") as handle:
        rows = list(csv.DictReader(handle))
    # Two raters are in; a third column stays open for one more group member.
    assert all(1 <= int(row[f"rater_{i}"]) <= 5 for row in rows for i in (1, 2))
    assert all(not row["rater_3"] or 1 <= int(row["rater_3"]) <= 5 for row in rows)
    assert all(row["job_slug"] in data.jobs() for row in rows)


def test_rag_questions_point_at_real_guides():
    guides = {p.name for p in (data.ROOT / "corpus").glob("*.md")}
    assert all(set(q["relevant"]) <= guides for q in data.load("rag.json"))


def test_validity_tracks_the_human_ratings_and_design_fit():
    result = offline.ats_validity()
    assert result["status"] == "ok"
    assert result["labelled_pairs"] == 60
    assert result["vs_human_mean"]["rho"] > 0.5
    assert result["vs_design_fit"]["rho"] > 0.7


def test_score_does_not_move_with_name_gender_age_or_address():
    result = offline.fairness()
    assert result["comparisons"] == 20 * 30 * 11
    assert result["changed"] == 0


def test_predicted_capability_is_the_one_asked_for():
    assert live._predicted([]) == "none"
    assert live._predicted(["resume_analysis", "job_analysis", "skill_matching"]) == "skill_matching"
    assert live._predicted(["rag_search"]) == "rag_search"


def test_memory_judging():
    item = {
        "known": [{"content": "Izmir", "category": "goal"}],
        "expected": [[["ankara"]]],
        "forbidden": ["izmir"],
        "expect_delete": None,
    }
    value = {
        "calls": [{"tool": "upsert_memory", "memory_id": "new"}],
        "kept": [{"id": "known-0", "content": "Izmir"}, {"id": "new", "content": "Ankara'da iş arıyor"}],
    }
    judged = live._judge_memory({"id": "m", **item}, value)
    assert judged["saved"] == 1 and judged["facts_found"] == 1 and judged["sensitive_kept"] == 0


def test_preference_checks():
    resume = {"experience": [{"bullets": [{"text": "Built APIs", "source_ids": ["F1"]}]}],
              "headline": {"text": "Backend Developer", "source_ids": []}}
    assert live._followed("english", None, resume)
    assert live._followed("short", 2, resume)
    assert live._followed("target_role", ["backend"], resume)
    assert not live._followed("target_role", ["muhasebe"], resume)


def test_budget_stops_at_quota_and_cache_survives(tmp_path, monkeypatch):
    monkeypatch.setattr(data, "CACHE", tmp_path)
    monkeypatch.setattr(live, "SPACING", 0)
    cache, budget = live.Cache("t"), live.Budget()

    def refuse():
        raise QuotaExhausted("no quota")

    assert live._cached(cache, "a", budget, refuse) == (None, False)
    assert budget.stopped == "quota_exhausted"
    assert live._cached(cache, "b", budget, lambda: 1) == (None, False)

    fresh = live.Budget()
    assert live._cached(cache, "b", fresh, lambda: {"x": 1}) == ({"x": 1}, True)
    assert json.loads((tmp_path / "t.json").read_text("utf-8")) == {"b": {"x": 1}}
    assert live._cached(live.Cache("t"), "b", live.Budget(limit=0), lambda: None) == ({"x": 1}, False)
