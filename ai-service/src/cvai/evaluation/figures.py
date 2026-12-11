"""PNG figures for the report, drawn from eval/results/*.json into docs/figures/.

Labels are Turkish because the report is. A figure whose result is missing or
empty is skipped, never drawn from invented numbers.
"""

from __future__ import annotations

import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

from cvai.evaluation import data

# Fixed categorical order (validated default palette), text inks, recessive grid.
SERIES = ["#257de0", "#f47230", "#00b894", "#f2a600"]
TEXT, MUTED, GRID = "#191919", "#666666", "#e6e6e6"
SEQUENTIAL = ["#ffffff", "#cce3fd", "#84b9f3", "#338ced", "#1b64be", "#0e3d7e"]


def _plt():
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    plt.rcParams.update(
        {
            "font.size": 10,
            "text.color": TEXT,
            "axes.labelcolor": TEXT,
            "axes.edgecolor": MUTED,
            "xtick.color": MUTED,
            "ytick.color": MUTED,
            "axes.spines.top": False,
            "axes.spines.right": False,
            "axes.grid": True,
            "grid.color": GRID,
            "axes.axisbelow": True,
            "figure.dpi": 150,
        }
    )
    return plt


def _result(name: str) -> dict[str, Any] | None:
    path = data.RESULTS / f"{name}.json"
    return json.loads(path.read_text("utf-8")) if path.exists() else None


def _save(fig, name: str) -> Path:
    data.FIGURES.mkdir(parents=True, exist_ok=True)
    path = data.FIGURES / f"{name}.png"
    fig.tight_layout()
    fig.savefig(path, facecolor="white")
    import matplotlib.pyplot as plt

    plt.close(fig)
    return path


def ats_validity() -> Path | None:
    result = _result("ats_validity")
    if not result:
        return None
    plt = _plt()
    import numpy as np

    rows = result["rows"]
    fig, ax = plt.subplots(figsize=(6, 4))
    rng = np.random.default_rng(3)
    for i, lang in enumerate(("tr", "en")):
        chosen = [r for r in rows if r["language"] == lang]
        x = [r["design_fit"] + rng.uniform(-0.12, 0.12) for r in chosen]
        ax.scatter(x, [r["score"] for r in chosen], s=36, color=SERIES[i], edgecolor="white",
                   linewidth=1, label="Türkçe CV" if lang == "tr" else "İngilizce CV", zorder=3)
    means = result["score_by_design_fit"]
    ax.plot([int(k) for k in means], [v["mean"] for v in means.values()], color=TEXT, linewidth=2,
            label="Ortalama", zorder=4)
    rho = result["vs_design_fit"]["rho"]
    ax.set(xlabel="Tasarlanan uyum (1-5)", ylabel="Eşleşme puanı (0-100)", ylim=(0, 100), xticks=[1, 2, 3, 4, 5],
           title=f"Puan ve tasarlanan uyum (Spearman ρ = {rho}, n = {result['pairs']})")
    ax.legend(frameon=False, loc="upper left")
    return _save(fig, "ats_gecerlilik")


def retrieval() -> Path | None:
    result = _result("retrieval")
    if not result:
        return None
    modes = [m for m in ("keyword", "vector", "hybrid") if result["modes"].get(m, {}).get("n")]
    names = {"keyword": "Anahtar kelime (BM25)", "vector": "Vektör", "hybrid": "Hibrit (RRF)"}
    metrics = ["recall@1", "recall@3", "recall@5"]
    plt = _plt()
    fig, ax = plt.subplots(figsize=(6.5, 4))
    width = 0.8 / len(modes)
    for i, mode in enumerate(modes):
        values = [result["modes"][mode][m]["mean"] for m in metrics] + [result["modes"][mode]["mrr"]]
        xs = [j + i * width - 0.4 + width / 2 for j in range(len(values))]
        ax.bar(xs, values, width=width - 0.03, color=SERIES[i], label=names[mode])
    ax.set_xticks(range(4), ["Recall@1", "Recall@3", "Recall@5", "MRR"])
    ax.set(ylim=(0, 1), ylabel="Değer", title=f"Bilgi tabanında arama ({result['questions']} soru)")
    ax.legend(frameon=False, loc="lower right")
    return _save(fig, "arama_basarisi")


def router() -> Path | None:
    result = _result("router")
    if not result or not result.get("answered"):
        return None
    import numpy as np
    from matplotlib.colors import LinearSegmentedColormap

    plt = _plt()
    labels = result["confusion"]["labels"]
    matrix = np.asarray(result["confusion"]["matrix"])
    fig, ax = plt.subplots(figsize=(7.5, 6.5))
    ax.grid(False)
    ax.imshow(matrix, cmap=LinearSegmentedColormap.from_list("seq", SEQUENTIAL))
    for (i, j), value in np.ndenumerate(matrix):
        if value:
            ax.text(j, i, str(value), ha="center", va="center", color="white" if value > matrix.max() / 2 else TEXT)
    ax.set_xticks(range(len(labels)), labels, rotation=60, ha="right")
    ax.set_yticks(range(len(labels)), labels)
    ax.set(xlabel="Yönlendiricinin seçimi", ylabel="Beklenen",
           title=f"Yönlendirici karışıklık matrisi (doğruluk {result['accuracy']}, n = {result['answered']})")
    return _save(fig, "yonlendirici_karisiklik")


def writer() -> list[Path]:
    result = _result("writer")
    if not result or not any(result["runs"].values()):
        return []
    plt = _plt()
    out = []
    names = {"v1": "v1 prompt", "v2": "v2 prompt", "v1+episodes": "v1 + epizodik bellek"}
    gains = result["match_gain"]
    conditions = [c for c in gains if gains[c]["n"]]
    fig, ax = plt.subplots(figsize=(6, 4))
    for i, c in enumerate(conditions):
        g = gains[c]
        low, high = g["ci95"] or (g["mean"], g["mean"])
        ax.bar(i, g["mean"], color=SERIES[i], width=0.6)
        ax.errorbar(i, g["mean"], yerr=[[g["mean"] - low], [high - g["mean"]]], color=TEXT, capsize=4)
    ax.set_xticks(range(len(conditions)), [f"{names[c]}\n(n = {gains[c]['n']})" for c in conditions])
    ax.set(ylabel="Eşleşme puanı artışı (sonra - önce)", title="Writer: koşullara göre puan artışı (ort. ve %95 GA)")
    out.append(_save(fig, "writer_kosullar"))

    hall = result["hallucination"]
    fig, ax = plt.subplots(figsize=(6, 4))
    keys = [("unsupported_rate", "Kaynaksız iddia"), ("lacking_skill_rate", "Adayda olmayan beceri")]
    for i, (key, label) in enumerate(keys):
        values = [hall["critic_off"][key] or 0, hall["critic_on"][key] or 0]
        ax.bar([x + i * 0.38 - 0.19 for x in range(2)], values, width=0.36, color=SERIES[i], label=label)
    ax.set_xticks(range(2), ["Critic kapalı\n(ilk taslak)", "Critic açık\n(son hâl)"])
    ax.set(ylabel="İddia başına oran", title=f"Uydurma oranı ({hall['runs']} çalıştırma)")
    ax.legend(frameon=False)
    out.append(_save(fig, "critic_uydurma"))

    curve = result["specialisation_curve"]
    if curve:
        fig, ax = plt.subplots(figsize=(6, 4))
        base = {r["pair_id"]: r for r in result["rows"].get("v1", []) if "error" not in r}
        xs = [p["order"] + 1 for p in curve]
        ax.plot(xs, [p["gain"] for p in curve], color=SERIES[2], marker="o", linewidth=2,
                label="Epizodik bellek açık")
        paired = [(p["order"] + 1, base[p["pair_id"]]["match_after"] - base[p["pair_id"]]["match_before"])
                  for p in curve if p["pair_id"] in base and base[p["pair_id"]].get("match_after") is not None]
        if paired:
            ax.plot(*zip(*paired, strict=True), color=SERIES[0], marker="o", linewidth=2, label="Kapalı (aynı çift)")
        ax.set(xlabel="Çalıştırma sırası", ylabel="Puan artışı", title="Uzmanlaşma eğrisi")
        ax.legend(frameon=False)
        out.append(_save(fig, "uzmanlasma_egrisi"))
    return out


def memory() -> list[Path]:
    out = []
    plt = _plt()
    mem = _result("memory")
    if mem and mem.get("answered"):
        fig, ax = plt.subplots(figsize=(5, 3.6))
        values = [mem["precision"] or 0, mem["recall"] or 0, mem["delete_success"] or 0]
        ax.bar(range(3), values, color=SERIES[0], width=0.55)
        for i, v in enumerate(values):
            ax.text(i, v + 0.02, f"{v:.2f}", ha="center", color=TEXT)
        ax.set_xticks(range(3), ["Kesinlik", "Duyarlılık", "Silme başarısı"])
        ax.set(ylim=(0, 1.1), title=f"Bellek ajanı ({mem['answered']} konuşma)")
        out.append(_save(fig, "bellek_kesinlik"))
    ret = _result("returning")
    if ret and ret.get("complete"):
        fig, ax = plt.subplots(figsize=(5, 3.6))
        values = [ret["followed_off"] or 0, ret["followed_on"] or 0]
        ax.bar(range(2), values, color=SERIES[:2], width=0.55)
        for i, v in enumerate(values):
            ax.text(i, v + 0.02, f"{v:.2f}", ha="center", color=TEXT)
        ax.set_xticks(range(2), ["Bellek kapalı", "Bellek açık"])
        ax.set(ylim=(0, 1.1), ylabel="Tercihe uyma oranı", title=f"Geri dönen kullanıcı ({ret['complete']} senaryo)")
        out.append(_save(fig, "geri_donen_kullanici"))
    return out


def draw_all() -> list[Path]:
    drawn: list[Path] = []
    single: list[Callable[[], Path | None]] = [ats_validity, retrieval, router]
    for draw in single:
        if path := draw():
            drawn.append(path)
    drawn += writer()
    drawn += memory()
    return drawn
