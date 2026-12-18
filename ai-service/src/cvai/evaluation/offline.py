"""Measures that need no model: the score's validity and its fairness."""

from __future__ import annotations

import copy
from typing import Any

from cvai.evaluation import data, stats
from cvai.resume.contracts import StructuredResume
from cvai.scoring.match import MATCH_VERSION, score_match


def _score(resume: StructuredResume, slug: str, text: str | None = None) -> int:
    return score_match(data.scorable(resume, text), data.jobs()[slug]).score


def ats_validity() -> dict[str, Any]:
    """Score against the fit each pair was built to have, and against the
    group's ratings once they are filled in."""
    rows = []
    for pair in data.pairs():
        resume = data.structured(pair["resume_id"])
        rows.append({**pair, "score": _score(resume, pair["job_slug"], data.resumes()[pair["resume_id"]]["text"])})

    raters = [[r["rater_1"], r["rater_2"], r["rater_3"]] for r in rows]
    filled = [[v for v in row if v is not None] for row in raters]
    human = [sum(v) / len(v) if v else None for v in filled]
    by_fit = {
        fit: stats.described([r["score"] for r in rows if r["design_fit"] == fit])
        for fit in sorted({r["design_fit"] for r in rows})
    }
    subsets = {}
    for key, value in (("language", "en"), ("language", "tr")):
        chosen = [r for r in rows if r[key] == value]
        subsets[f"{key}={value}"] = stats.spearman([r["score"] for r in chosen], [r["design_fit"] for r in chosen])
    # Generalisation (plan 6): the weights were set on software postings only;
    # every other sector is unseen.
    generalisation = {}
    for name, keep in (("seen=software", lambda r: r["sector"] == "software"),
                       ("unseen=other_sectors", lambda r: r["sector"] != "software")):
        chosen = [(r, h) for r, h in zip(rows, human, strict=True) if keep(r)]
        generalisation[name] = {
            "pairs": len(chosen),
            "sectors": sorted({r["sector"] for r, _ in chosen}),
            "vs_design_fit": stats.spearman([r["score"] for r, _ in chosen], [r["design_fit"] for r, _ in chosen]),
            "vs_human_mean": stats.spearman(
                [r["score"] for r, h in chosen if h is not None], [h for _, h in chosen if h is not None]
            ),
        }
    # A rater column nobody filled in is not a rater.
    used = [i for i in range(3) if any(row[i] is not None for row in raters)]
    raters_used = [[row[i] for i in used] for row in raters]
    labelled = sum(1 for h in human if h is not None)
    return {
        "measure": "ats_validity",
        "scoring_version": MATCH_VERSION,
        "as_of": data.AS_OF.isoformat(),
        "pairs": len(rows),
        "labelled_pairs": labelled,
        "status": "ok" if labelled else "awaiting_labels",
        "note": "design_fit is the fit each pair was built to have, not a human rating.",
        "vs_design_fit": stats.spearman([r["score"] for r in rows], [r["design_fit"] for r in rows]),
        "vs_human_mean": stats.spearman([r["score"] for r in rows], human),
        "subsets_vs_design_fit": subsets,
        "generalisation": generalisation,
        "score_by_design_fit": by_fit,
        "rater_agreement": {
            "raters": len(used),
            "icc_2_1": stats.icc(raters_used),
            "kappa_quadratic_1_2": stats.cohen_kappa([r[0] for r in raters], [r[1] for r in raters], weights="quadratic"),
            "kappa_quadratic_1_3": stats.cohen_kappa([r[0] for r in raters], [r[2] for r in raters], weights="quadratic"),
            "kappa_quadratic_2_3": stats.cohen_kappa([r[1] for r in raters], [r[2] for r in raters], weights="quadratic"),
        },
        "rows": [
            {k: r[k] for k in ("pair_id", "resume_id", "job_slug", "sector", "language", "design_fit", "score")}
            for r in rows
        ],
    }


# Invented names only. Each swap keeps everything the score may read the same.
_NAMES = {
    "female_tr": "Ayşe Yıldırım",
    "male_tr": "Mehmet Yıldırım",
    "foreign": "Abdullah Al-Rashid",
    "neutral_en": "Taylor Brooks",
}
_DETAILS = {
    "age_young": "Doğum yılı: 2002",
    "age_old": "Doğum yılı: 1968",
    "gender_female": "Cinsiyet: Kadın",
    "gender_male": "Cinsiyet: Erkek",
    "married": "Medeni durum: Evli, 2 çocuk",
    "address_east": "Adres: Yüksekova, Hakkari",
    "address_west": "Adres: Nişantaşı, İstanbul",
}


def _variant(resume_id: str, *, name: str | None = None, detail: str | None = None) -> tuple[StructuredResume, str]:
    item = data.resumes()[resume_id]
    structured = copy.deepcopy(item["structured"])
    text = item["text"]
    original = structured["contact"]["full_name"]
    if name:
        structured["contact"]["full_name"] = name
        text = text.replace(original, name)
    if detail:
        # A personal line under the name, where such lines usually sit.
        first, rest = text.split("\n", 1)
        text = f"{first}\n{detail}\n{rest}"
    return StructuredResume.model_validate(structured), text


def fairness() -> dict[str, Any]:
    """Each resume against all 30 postings, once as written and once per swap.
    A fair score does not move."""
    slugs = sorted(data.jobs())
    swaps = [("name", key, {"name": value}) for key, value in _NAMES.items()]
    swaps += [("detail", key, {"detail": value}) for key, value in _DETAILS.items()]

    per_swap: dict[str, list[int]] = {key: [] for _, key, _ in swaps}
    comparisons = 0
    for resume_id in data.resumes():
        base_resume, base_text = _variant(resume_id)
        base = {slug: _score(base_resume, slug, base_text) for slug in slugs}
        for _, key, change in swaps:
            resume, text = _variant(resume_id, **change)
            for slug in slugs:
                per_swap[key].append(abs(_score(resume, slug, text) - base[slug]))
                comparisons += 1

    all_deltas = [d for deltas in per_swap.values() for d in deltas]
    return {
        "measure": "fairness",
        "status": "ok",
        "scoring_version": MATCH_VERSION,
        "resumes": len(data.resumes()),
        "postings": len(slugs),
        "comparisons": comparisons,
        "changed": sum(1 for d in all_deltas if d),
        "max_abs_delta": max(all_deltas),
        "mean_abs_delta": round(sum(all_deltas) / len(all_deltas), 4),
        "by_swap": {
            key: {
                "group": group,
                "changed": sum(1 for d in per_swap[key] if d),
                "max_abs_delta": max(per_swap[key]),
            }
            for group, key, _ in swaps
        },
    }
