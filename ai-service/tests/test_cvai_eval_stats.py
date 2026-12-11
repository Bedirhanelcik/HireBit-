import pytest

from cvai.evaluation import stats


def test_summary_and_interval():
    described = stats.described([1, 2, 3, 4, 5])
    assert described["mean"] == 3 and described["n"] == 5
    assert described["std"] == pytest.approx(1.5811, abs=1e-3)
    low, high = described["ci95"]
    assert low < 3 < high


def test_empty_input_is_not_an_error():
    assert stats.summary([]) == {"n": 0, "mean": None, "std": None}
    assert stats.bootstrap_ci([1.0]) is None


def test_spearman_ignores_missing_labels():
    assert stats.spearman([1, 2, 3], [None, None, None])["status"] == "awaiting_labels"
    result = stats.spearman([10, 20, 30, 40, 50], [1, None, 3, 4, 5])
    assert result["n"] == 4 and result["rho"] == 1.0


def test_spearman_constant_labels():
    assert stats.spearman([1, 2, 3], [4, 4, 4])["status"] == "constant_input"


def test_cohen_kappa():
    assert stats.cohen_kappa([1, 2, 3, 1], [1, 2, 3, 1]) == 1.0
    assert stats.cohen_kappa([1, 2, 1, 2], [2, 1, 2, 1]) < 0
    # Quadratic weights forgive a near miss more than a far one.
    near = stats.cohen_kappa([1, 2, 3, 4, 5], [2, 2, 3, 4, 5], weights="quadratic")
    far = stats.cohen_kappa([1, 2, 3, 4, 5], [5, 2, 3, 4, 5], weights="quadratic")
    assert near > far
    assert stats.cohen_kappa([1, None], [1, 2]) is None


def test_icc_reference_values():
    # Shrout & Fleiss (1979) table: ICC(2,1) = 0.29.
    data = [[9, 2, 5, 8], [6, 1, 3, 2], [8, 4, 6, 8], [7, 1, 2, 6], [10, 5, 6, 9], [6, 2, 4, 7]]
    assert stats.icc(data) == pytest.approx(0.29, abs=0.01)
    assert stats.icc([[1, 1], [2, 2], [3, 3]]) == 1.0
    assert stats.icc([[1, None], [2, 2]]) is None


def test_wilcoxon_goes_through_the_gate():
    result = stats.wilcoxon([1, 1, 1, 1, 1, 1, 1, 1], [2, 2, 2, 2, 2, 2, 2, 2])
    assert result["promote"] is True and result["status"] == "ok"
    assert stats.wilcoxon([], [])["status"] == "no_data"
