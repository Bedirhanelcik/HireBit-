"""The gate a new prompt version has to pass.

Both versions answer the same held-out cases. The candidate replaces the
active version only when it is better on a one-sided Wilcoxon signed-rank
test at p < 0.05. Otherwise the active version stays, whatever the average
says: a small set of cases makes a lucky average easy.
"""

from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np

ALPHA = 0.05


@dataclass(frozen=True)
class GateDecision:
    promote: bool
    p_value: float | None
    mean_baseline: float
    mean_candidate: float
    #: Cases where the two differed; ties carry no information for the test.
    informative_pairs: int
    cases: int
    reason: str

    def as_dict(self) -> dict[str, object]:
        return asdict(self)


def decide(baseline: list[float], candidate: list[float], *, alpha: float = ALPHA) -> GateDecision:
    """Higher is better. Pairs are the same case under both versions."""
    if len(baseline) != len(candidate) or not baseline:
        raise ValueError("Both versions need a score for every case")
    from scipy.stats import wilcoxon

    a, b = np.asarray(baseline, float), np.asarray(candidate, float)
    informative = int(np.count_nonzero(b - a))
    means = {"mean_baseline": float(a.mean()), "mean_candidate": float(b.mean())}
    if informative < 6:
        # Below six pairs the test cannot reach 0.05 one-sided at all.
        return GateDecision(False, None, **means, informative_pairs=informative, cases=len(a),
                            reason="Too few cases where the versions differ.")
    p = float(wilcoxon(b, a, alternative="greater", zero_method="wilcox").pvalue)
    promote = p < alpha
    reason = (
        f"Better at p={p:.3f}." if promote else f"Not shown to be better (p={p:.3f} >= {alpha})."
    )
    return GateDecision(promote, p, **means, informative_pairs=informative, cases=len(a), reason=reason)
