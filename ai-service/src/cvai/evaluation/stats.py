"""Statistics shared by every measure. Pure functions over plain lists."""

from __future__ import annotations

import math
from collections.abc import Sequence
from typing import Any

import numpy as np


def summary(values: Sequence[float]) -> dict[str, float | int | None]:
    """Mean ± sample std, with n. Empty input gives Nones, not an error."""
    data = np.asarray([v for v in values if v is not None], float)
    if data.size == 0:
        return {"n": 0, "mean": None, "std": None}
    std = float(data.std(ddof=1)) if data.size > 1 else 0.0
    return {"n": int(data.size), "mean": round(float(data.mean()), 4), "std": round(std, 4)}


def bootstrap_ci(
    values: Sequence[float], *, resamples: int = 2000, level: float = 0.95, seed: int = 7
) -> tuple[float, float] | None:
    """Percentile bootstrap interval of the mean. None below two values."""
    data = np.asarray([v for v in values if v is not None], float)
    if data.size < 2:
        return None
    rng = np.random.default_rng(seed)
    means = rng.choice(data, size=(resamples, data.size), replace=True).mean(axis=1)
    tail = (1 - level) / 2 * 100
    low, high = np.percentile(means, [tail, 100 - tail])
    return round(float(low), 4), round(float(high), 4)


def described(values: Sequence[float]) -> dict[str, Any]:
    """Summary plus its 95% interval, the form every result file uses."""
    ci = bootstrap_ci(values)
    return {**summary(values), "ci95": list(ci) if ci else None}


def spearman(x: Sequence[float | None], y: Sequence[float | None]) -> dict[str, Any]:
    """Rank correlation over the pairs where both sides are present.

    Unlabelled pairs are dropped, so a half-filled template still gives an
    honest answer, with n saying how much it rests on.
    """
    pairs = [(a, b) for a, b in zip(x, y, strict=True) if a is not None and b is not None]
    if len(pairs) < 3:
        return {"n": len(pairs), "rho": None, "p_value": None, "status": "awaiting_labels"}
    a, b = zip(*pairs, strict=True)
    if len(set(a)) < 2 or len(set(b)) < 2:
        return {"n": len(pairs), "rho": None, "p_value": None, "status": "constant_input"}
    from scipy.stats import spearmanr

    result = spearmanr(a, b)
    return {
        "n": len(pairs),
        "rho": round(float(result.statistic), 4),
        "p_value": float(result.pvalue),
        "ci95": _spearman_ci(np.asarray(a, float), np.asarray(b, float)),
        "status": "ok",
    }


def _spearman_ci(
    a: np.ndarray, b: np.ndarray, *, resamples: int = 2000, level: float = 0.95, seed: int = 7
) -> list[float] | None:
    """Percentile bootstrap interval of rho, resampling pairs."""
    from scipy.stats import spearmanr

    rng = np.random.default_rng(seed)
    rhos = []
    for _ in range(resamples):
        idx = rng.integers(0, a.size, a.size)
        x, y = a[idx], b[idx]
        if np.unique(x).size < 2 or np.unique(y).size < 2:
            continue
        rhos.append(float(spearmanr(x, y).statistic))
    if len(rhos) < resamples // 2:
        return None
    tail = (1 - level) / 2 * 100
    low, high = np.percentile(rhos, [tail, 100 - tail])
    return [round(float(low), 4), round(float(high), 4)]


def cohen_kappa(a: Sequence[Any], b: Sequence[Any], *, weights: str | None = None) -> float | None:
    """Agreement of two raters beyond chance. `weights="quadratic"` for
    ordinal scales such as a 1-5 fit. Pairs with a missing rating are dropped."""
    pairs = [(x, y) for x, y in zip(a, b, strict=True) if x is not None and y is not None]
    if len(pairs) < 2:
        return None
    labels = sorted({v for pair in pairs for v in pair})
    if len(labels) < 2:
        return 1.0
    index = {label: i for i, label in enumerate(labels)}
    k = len(labels)
    observed = np.zeros((k, k))
    for x, y in pairs:
        observed[index[x], index[y]] += 1
    observed /= observed.sum()
    expected = np.outer(observed.sum(axis=1), observed.sum(axis=0))
    i, j = np.indices((k, k))
    if weights == "quadratic":
        w = ((i - j) ** 2) / ((k - 1) ** 2)
    elif weights == "linear":
        w = np.abs(i - j) / (k - 1)
    else:
        w = (i != j).astype(float)
    denominator = (w * expected).sum()
    if denominator == 0:
        return 1.0
    return round(float(1 - (w * observed).sum() / denominator), 4)


def icc(ratings: Sequence[Sequence[float | None]]) -> float | None:
    """ICC(2,1): two-way random effects, absolute agreement, single rater.

    `ratings` is one row per item, one column per rater. Rows with a missing
    rating are dropped.
    """
    rows = [list(r) for r in ratings if r and all(v is not None for v in r)]
    if len(rows) < 2 or len(rows[0]) < 2:
        return None
    x = np.asarray(rows, float)
    n, k = x.shape
    grand = x.mean()
    ss_rows = k * ((x.mean(axis=1) - grand) ** 2).sum()
    ss_cols = n * ((x.mean(axis=0) - grand) ** 2).sum()
    ss_total = ((x - grand) ** 2).sum()
    ms_rows = ss_rows / (n - 1)
    ms_cols = ss_cols / (k - 1)
    ms_error = (ss_total - ss_rows - ss_cols) / ((n - 1) * (k - 1))
    denominator = ms_rows + (k - 1) * ms_error + k * (ms_cols - ms_error) / n
    if denominator == 0:
        return None
    return round(float((ms_rows - ms_error) / denominator), 4)


def wilcoxon(baseline: Sequence[float], candidate: Sequence[float]) -> dict[str, Any]:
    """Paired, one-sided (candidate greater). Through the learning gate, so the
    numbers here and the gate's promotion rule never disagree."""
    from cvai.learning.gate import decide

    if not baseline:
        return {"status": "no_data"}
    decision = decide(list(baseline), list(candidate))
    return {**decision.as_dict(), "status": "ok"}


def rate(hits: int, total: int) -> float | None:
    return None if total == 0 else round(hits / total, 4)


def is_number(value: Any) -> bool:
    return isinstance(value, int | float) and not (isinstance(value, float) and math.isnan(value))


def mcnemar(only_a: int, only_b: int) -> float | None:
    """Exact two-sided McNemar test on the discordant pairs of two paired
    binary outcomes (one model right, the other wrong)."""
    n = only_a + only_b
    if n == 0:
        return None
    from scipy.stats import binomtest

    return round(float(binomtest(min(only_a, only_b), n, 0.5).pvalue), 6)
