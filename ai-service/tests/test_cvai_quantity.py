"""Measurable results must be recognised in Turkish as well as in English."""

from __future__ import annotations

import pytest

from cvai.scoring.ats import _QUANTITY_RE


@pytest.mark.parametrize(
    "line",
    [
        "Cut latency by 43%.",
        "Yanıt süresini %43 azalttı.",
        "Maliyeti yüzde 20 düşürdü.",
        "12 kişilik ekibi yönetti.",
        "500 müşteriye destek verdi.",
        "Teslim süresini 5 günden 2 güne indirdi.",
        "Satışları 3 katına artırdı.",
    ],
)
def test_a_result_is_recognised(line: str) -> None:
    assert _QUANTITY_RE.search(line)


@pytest.mark.parametrize(
    "line",
    [
        "PostgreSQL geçişinde ekibe yardım etti.",
        "2021 yılında ekibe katıldı.",
        "2023'te maliyetleri azalttı.",
        "3 ayrı modül yazdı.",
    ],
)
def test_a_date_or_a_plain_line_is_not_a_result(line: str) -> None:
    assert not _QUANTITY_RE.search(line)
