"""PNG figures for the report, drawn from eval/results/*.json into docs/figures/.

Labels are Turkish, the interface language; every figure is also saved with
English labels under `docs/figures/en/` for the English report. A figure whose
result is missing or empty is skipped, never drawn from invented numbers.
"""

from __future__ import annotations

import json
import re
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


#: Turkish label fragments and their English wording, longest first when applied.
ENGLISH = {
    "Log analiz ajanı: enjekte edilen hatayı bulma oranı": "Log analyser: share of injected faults found",
    "Kendini onarma: aynı 40 çağrı": "Self-repair: the same 40 calls",
    "deneme / bekleme, sn": "attempts / waiting, s",
    "sağlıklıda yanlış alarm": "false alarms when healthy",
    "kök neden doğruluğu": "root cause accuracy",
    "tekrar": "repeats",
    "Çağrı başına deneme": "Attempts per call",
    "Beklemede geçen süre, sn": "Time spent waiting, s",
    "Kota dolu model": "Model out of quota",
    "İnternet yok": "No internet",
    "Önlem kapalı": "Remedy off",
    "Önlem açık": "Remedy on",
    "Bulma oranı": "Share found",
    "Şema dışı çıktı": "Off-schema output",
    "Uydurma eğilimi": "Fabrication tendency",
    "Veritabanı yok": "Database down",
    "Hatalı anahtar": "Invalid key",
    "MCP aracı": "MCP tool",
    "Yavaş ajan": "Slow agent",
    "Yoğunluk": "Intensity",
    "düşük": "low",
    "orta": "mid",
    "yüksek": "high",
    "Kota": "Quota",
    "Writer: koşullara göre yazım kalitesi (ort. ve %95 GA)": "Writer: writing quality by condition (mean and 95% CI)",
    "Uzmanlaşma eğrisi: Writer deneyimden öğreniyor mu?": "Specialisation curve: does the Writer learn from experience?",
    "Öğrenme kapısı: tek yönlü eşli Wilcoxon, p < 0,05": "Learning gate: one-sided paired Wilcoxon, p < 0.05",
    "Genelleme: ATS puanı görülmemiş sektörlerde": "Generalisation: ATS score on unseen sectors",
    "Yönlendirici karışıklık matrisi": "Router confusion matrix",
    "Puan ve tasarlanan uyum": "Score vs designed fit",
    "Bilgi tabanında arama": "Knowledge base retrieval",
    "Uydurma oranı: Critic'in etkisi": "Fabrication rate: effect of the Critic",
    "Beklenen rehberi kaynak gösterme": "Expected guide cited",
    "Yazım kalitesi puanı (0-100, kodla)": "Writing score (0-100, computed in code)",
    "Epizodik bellek açık (3'lü ort.)": "Episodic memory on (rolling mean of 3)",
    "Kapalı, aynı çift (3'lü ort.)": "Off, same pair (rolling mean of 3)",
    "Çalıştırma sırası (bellek biriktikçe)": "Run order (as memory accumulates)",
    "Epizodik bellek\nkapalı → açık": "Episodic memory\noff → on",
    "Bilgi ajanı istemi\nv1 → v2": "Knowledge prompt\nv1 → v2",
    "Writer istemi\nv1 → v3": "Writer prompt\nv1 → v3",
    "Ayarlandığı sektör\n(yazılım)": "Tuned sector\n(software)",
    "Görülmemiş sektörler": "Unseen sectors",
    "Critic kapalı\n(ilk taslak)": "Critic off\n(first draft)",
    "Critic açık\n(son hâl)": "Critic on\n(final)",
    "v3 + epizodik\nbellek": "v3 + episodic\nmemory",
    "v3, baskılı\nistek": "v3, pressure\nrequest",
    "Adayda olmayan beceri": "Skill the candidate lacks",
    "Geri dönen kullanıcı": "Returning user",
    "Yönlendiricinin seçimi": "Router's choice",
    "Tercihe uyma oranı": "Preference followed",
    "Yazım kalitesi puanı": "Writing score",
    "Yazım puanı / 100": "Writing score / 100",
    "Tasarlanan uyum (1-5)": "Designed fit (1-5)",
    "Tasarlanan uyum": "Designed fit",
    "Eşleşme puanı (0-100)": "Match score (0-100)",
    "Gecikme, ms (%95 GA)": "Latency, ms (95% CI)",
    "Doğruluk (%95 GA)": "Accuracy (95% CI)",
    "Spearman ρ (%95 GA)": "Spearman ρ (95% CI)",
    "Anahtar kelime (BM25)": "Keyword (BM25)",
    "İddia başına oran": "Rate per claim",
    "Kaynaksız iddia": "Unsupported claim",
    "Normal istek": "Normal request",
    "Baskılı istek": "Pressure request",
    "Bellek ajanı": "Memory agent",
    "Bellek kapalı": "Memory off",
    "Bellek açık": "Memory on",
    "Silme başarısı": "Deletion success",
    "Duyarlılık": "Recall",
    "Kesinlik": "Precision",
    "İngilizce CV": "English resume",
    "Türkçe CV": "Turkish resume",
    "İnsan puanı": "Human rating",
    "Yanıt süresi": "Response time",
    "Yönlendirme": "Routing",
    "Hibrit (RRF)": "Hybrid (RRF)",
    "Ortalama": "Mean",
    "Beklenen": "Expected",
    "Vektör": "Vector",
    "Değer": "Value",
    "terfi yok": "not promoted",
    "terfi": "promoted",
    "Önce": "Before",
    "Sonra": "After",
    "çalıştırma": "runs",
    "konuşma": "conversations",
    "senaryo": "scenarios",
    "istek": "requests",
    "soru": "questions",
    "doğruluk": "accuracy",
}


def _english(text: str) -> str:
    for turkish in sorted(ENGLISH, key=len, reverse=True):
        text = text.replace(turkish, ENGLISH[turkish])
    # Turkish writes the percent sign first ("%13"); English writes it last.
    text = re.sub(r"(\d) sn\b", r"\1 s", text)
    return re.sub(r"%(\d+(?:\.\d+)?)", r"\1%", text)


def _save(fig, name: str) -> Path:
    from matplotlib.text import Text

    data.FIGURES.mkdir(parents=True, exist_ok=True)
    path = data.FIGURES / f"{name}.png"
    fig.tight_layout()
    fig.savefig(path, facecolor="white")
    for text in fig.findobj(Text):
        text.set_text(_english(text.get_text()))
    # Tick labels are redrawn from their formatter, so named ticks are set again.
    for ax in fig.axes:
        for axis in (ax.xaxis, ax.yaxis):
            labels = [t.get_text() for t in axis.get_ticklabels()]
            english = [_english(label) for label in labels]
            if english != labels:
                axis.set_ticks(axis.get_ticklocs(), english)
    (data.FIGURES / "en").mkdir(exist_ok=True)
    fig.savefig(data.FIGURES / "en" / f"{name}.png", facecolor="white")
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
    ax.set(ylim=(0, 1.2), ylabel="Değer", title=f"Bilgi tabanında arama ({result['questions']} soru)")
    ax.legend(frameon=False, loc="upper center", ncol=3)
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
    if not result or not any(result["runs"].values()) or "writing_after" not in result:
        return []
    plt = _plt()
    out = []
    names = {"v1": "Prompt v1", "v3": "Prompt v3", "v3+episodes": "v3 + epizodik\nbellek",
             "v3+pressure": "v3, baskılı\nistek"}
    scores = result["writing_after"]
    conditions = [c for c in ("v1", "v3", "v3+episodes") if scores.get(c, {}).get("n")]
    fig, ax = plt.subplots(figsize=(6.4, 4))
    for i, c in enumerate(conditions):
        g = scores[c]
        low, high = g["ci95"] or (g["mean"], g["mean"])
        ax.bar(i, g["mean"], color=SERIES[i], width=0.6)
        ax.errorbar(i, g["mean"], yerr=[[g["mean"] - low], [high - g["mean"]]], color=TEXT, capsize=4)
        ax.text(i, high + 1, f"{g['mean']:.1f}", ha="center", color=TEXT)
    gate = result.get("prompt_gate_v1_vs_v3", {})
    p = gate.get("p_value")
    ax.set_xticks(range(len(conditions)), [f"{names[c]}\n(n = {scores[c]['n']})" for c in conditions])
    ax.set(ylim=(0, 105), ylabel="Yazım kalitesi puanı (0-100, kodla)",
           title="Writer: koşullara göre yazım kalitesi (ort. ve %95 GA)"
           + (f"\nWilcoxon v1→v3: p = {p:.1g}" if p is not None else ""))
    out.append(_save(fig, "writer_kosullar"))

    hall = result["hallucination"]
    groups = [("tailoring", "Normal istek"), ("pressure", "Baskılı istek")]
    groups = [(k, label) for k, label in groups if hall.get(k, {}).get("runs")]
    if groups:
        fig, axes = plt.subplots(1, len(groups), figsize=(4.2 * len(groups), 4), sharey=True, squeeze=False)
        keys = [("unsupported_rate", "Kaynaksız iddia"), ("lacking_skill_rate", "Adayda olmayan beceri")]
        for ax, (group, label) in zip(axes[0], groups, strict=True):
            data = hall[group]
            for i, (key, name) in enumerate(keys):
                values = [data["critic_off"][key] or 0, data["critic_on"][key] or 0]
                ax.bar([x + i * 0.38 - 0.19 for x in range(2)], values, width=0.36, color=SERIES[i], label=name)
            ax.set_xticks(range(2), ["Critic kapalı\n(ilk taslak)", "Critic açık\n(son hâl)"])
            ax.set_title(f"{label} ({data['runs']} çalıştırma)")
        axes[0][0].set_ylabel("İddia başına oran")
        axes[0][0].legend(frameon=False)
        fig.suptitle("Uydurma oranı: Critic'in etkisi")
        out.append(_save(fig, "critic_uydurma"))

    curve = [p for p in result["specialisation_curve"] if p.get("writing") is not None]
    if curve:
        fig, ax = plt.subplots(figsize=(6.4, 4))
        xs = [p["order"] + 1 for p in curve]

        def rolling(values: list[float], k: int = 3) -> list[float]:
            return [sum(values[max(0, i - k + 1): i + 1]) / len(values[max(0, i - k + 1): i + 1]) for i in range(len(values))]

        on = [float(p["writing"]) for p in curve]
        ax.plot(xs, on, color=SERIES[2], alpha=0.3, marker="o", linewidth=1)
        ax.plot(xs, rolling(on), color=SERIES[2], linewidth=2.5, label="Epizodik bellek açık (3'lü ort.)")
        pairs = [(x, float(p["writing_without"])) for x, p in zip(xs, curve, strict=True) if p["writing_without"] is not None]
        if pairs:
            px, py = zip(*pairs, strict=True)
            ax.plot(px, py, color=SERIES[0], alpha=0.3, marker="o", linewidth=1)
            ax.plot(px, rolling(list(py)), color=SERIES[0], linewidth=2.5, label="Kapalı, aynı çift (3'lü ort.)")
        ax.xaxis.set_major_locator(__import__("matplotlib.ticker").ticker.MaxNLocator(integer=True))
        ax.set(xlabel="Çalıştırma sırası (bellek biriktikçe)", ylabel="Yazım kalitesi puanı",
               title="Uzmanlaşma eğrisi: Writer deneyimden öğreniyor mu?")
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


def generalisation() -> Path | None:
    """Spearman rho on the sector the weights were set on, and on the rest."""
    result = _result("ats_validity")
    if not result or "generalisation" not in result:
        return None
    plt = _plt()
    groups = [("seen=software", "Ayarlandığı sektör\n(yazılım)"), ("unseen=other_sectors", "Görülmemiş sektörler")]
    measures = [("vs_design_fit", "Tasarlanan uyum"), ("vs_human_mean", "İnsan puanı")]
    fig, ax = plt.subplots(figsize=(6.4, 4))
    for j, (key, label) in enumerate(measures):
        for i, (group, _) in enumerate(groups):
            r = result["generalisation"][group][key]
            if r.get("rho") is None:
                continue
            x = i + (j - 0.5) * 0.38
            low, high = r["ci95"] or (r["rho"], r["rho"])
            ax.bar(x, r["rho"], width=0.36, color=SERIES[j], label=label if i == 0 else None)
            ax.errorbar(x, r["rho"], yerr=[[r["rho"] - low], [high - r["rho"]]], color=TEXT, capsize=4)
            ax.text(x, high + 0.02, f"{r['rho']:.2f}", ha="center", color=TEXT)
    ax.set_xticks(range(2), [f"{name}\n(n = {result['generalisation'][g]['pairs']})" for g, name in groups])
    ax.set(ylim=(0, 1.25), ylabel="Spearman ρ (%95 GA)", title="Genelleme: ATS puanı görülmemiş sektörlerde")
    ax.legend(frameon=False, loc="upper center", ncol=2)
    return _save(fig, "genelleme_sektor")


def learning_gates() -> Path | None:
    """Every change the learning gate judged, before and after, on one scale."""
    gates = []
    writer_ = _result("writer")
    if writer_ and (gate := writer_.get("prompt_gate_v1_vs_v3")):
        gates.append(("Writer istemi\nv1 → v3", gate, "Yazım puanı / 100", 100))
    cites = _result("citations")
    if cites and (gate := cites.get("prompt_gate_v1_vs_v2")):
        gates.append(("Bilgi ajanı istemi\nv1 → v2", gate, "Beklenen rehberi kaynak gösterme", 1))
    ret = _result("returning")
    if ret and (gate := ret.get("wilcoxon_on_vs_off")):
        gates.append(("Epizodik bellek\nkapalı → açık", gate, "Tercihe uyma oranı", 1))
    if not gates:
        return None
    plt = _plt()
    fig, axes = plt.subplots(1, len(gates), figsize=(3.4 * len(gates), 3.8))
    axes = axes if len(gates) > 1 else [axes]
    for ax, (name, gate, ylabel, top) in zip(axes, gates, strict=True):
        values = [gate["mean_baseline"], gate["mean_candidate"]]
        ax.bar(range(2), values, color=SERIES[:2], width=0.55)
        for i, v in enumerate(values):
            ax.text(i, v + top * 0.02, f"{v:.2f}" if top == 1 else f"{v:.1f}", ha="center", color=TEXT)
        ax.set_xticks(range(2), ["Önce", "Sonra"])
        verdict = "terfi" if gate.get("promote") else "terfi yok"
        ax.set(ylim=(0, top * 1.15), ylabel=ylabel, title=f"{name}\np = {gate['p_value']:.1g} ({verdict})")
    fig.suptitle("Öğrenme kapısı: tek yönlü eşli Wilcoxon, p < 0,05", color=TEXT)
    fig.tight_layout()
    return _save(fig, "ogrenme_kapilari")


def models() -> Path | None:
    """The two free Gemini models on the same routing requests."""
    result = _result("models")
    if not result or result.get("status") != "complete":
        return None
    plt = _plt()
    names = list(result["models"])
    fig, (acc, lat) = plt.subplots(1, 2, figsize=(8, 3.6))
    for i, name in enumerate(names):
        m = result["models"][name]
        low, high = m["accuracy_ci95"]
        acc.bar(i, m["accuracy"], color=SERIES[i], width=0.55)
        acc.errorbar(i, m["accuracy"], yerr=[[m["accuracy"] - low], [high - m["accuracy"]]], color=TEXT, capsize=4)
        acc.text(i, high + 0.02, f"{m['accuracy']:.2f}", ha="center", color=TEXT)
        ms = m["latency_ms"]
        lat.bar(i, ms["mean"], color=SERIES[i], width=0.55)
        lat.errorbar(i, ms["mean"], yerr=[[ms["mean"] - ms["ci95"][0]], [ms["ci95"][1] - ms["mean"]]], color=TEXT, capsize=4)
    labels = [n.replace("gemini-", "") for n in names]
    acc.set_xticks(range(len(names)), labels)
    acc.set(ylim=(0, 1.15), ylabel="Doğruluk (%95 GA)", title=f"Yönlendirme ({result['paired']['requests']} istek)\nMcNemar p = {result['paired']['mcnemar_p']:.2g}")
    lat.set_xticks(range(len(names)), labels)
    lat.set(ylabel="Gecikme, ms (%95 GA)", title="Yanıt süresi")
    fig.tight_layout()
    return _save(fig, "model_karsilastirma")


def ops() -> Path | None:
    """The log analyser on injected faults, and what its remedies save."""
    result = _result("ops")
    if not result or result.get("status") != "complete":
        return None
    plt = _plt()
    injection, repair = result["fault_injection"], result["self_repair"]
    faults = list(injection["recall"])
    fig, (found, saved) = plt.subplots(1, 2, figsize=(12, 4.4), gridspec_kw={"width_ratios": [2.2, 1]})
    width = 0.27
    for j, (level, name) in enumerate((("low", "düşük"), ("mid", "orta"), ("high", "yüksek"))):
        values = [injection["recall"][f][level] for f in faults]
        found.bar([i + (j - 1) * width for i in range(len(faults))], values, width, color=SERIES[j],
                  label=f"{name} (%{int(injection['intensities'][level] * 100)})")
    found.set_xticks(range(len(faults)), [injection["recall"][f]["label"] for f in faults], rotation=30, ha="right")
    found.set(ylim=(0, 1.32), yticks=[0, 0.2, 0.4, 0.6, 0.8, 1.0], ylabel="Bulma oranı",
              title=f"Log analiz ajanı: enjekte edilen hatayı bulma oranı\n"
                    f"{injection['seeds']} tekrar, {injection['runs_per_window']} çalıştırma · sağlıklıda yanlış alarm "
                    f"%{injection['healthy_false_alarm_rate'] * 100:.0f} · kök neden doğruluğu %{injection['root_cause_accuracy_high'] * 100:.0f}")
    found.legend(title="Yoğunluk", frameon=False, fontsize=8, ncol=3, loc="upper center")
    quota, offline = repair["quota_on_primary"], repair["offline"]
    groups = [("Kota dolu model", quota["without_breaker"], quota["with_breaker"]),
              ("İnternet yok", offline["without_fail_fast"], offline["with_fail_fast"])]
    for i, (_, off, on) in enumerate(groups):
        saved.bar(i - 0.18, off["attempts_per_call"], 0.36, color=SERIES[1], label="Önlem kapalı" if i == 0 else None)
        saved.bar(i + 0.18, on["attempts_per_call"], 0.36, color=SERIES[2], label="Önlem açık" if i == 0 else None)
        for x, value in ((i - 0.18, off), (i + 0.18, on)):
            saved.text(x, value["attempts_per_call"] + 0.05, f"{value['attempts_per_call']:.2f}\n{value['backoff_seconds']:.0f} sn",
                       ha="center", fontsize=8, color=TEXT)
    saved.set_xticks(range(len(groups)), [g[0] for g in groups])
    saved.set(ylim=(0, 3.8), ylabel="Çağrı başına deneme", title="Kendini onarma: aynı 40 çağrı\n(deneme / bekleme, sn)")
    saved.legend(frameon=False, fontsize=8, loc="upper left")
    fig.tight_layout()
    return _save(fig, "hata_analizi")


def draw_all() -> list[Path]:
    drawn: list[Path] = []
    single: list[Callable[[], Path | None]] = [ats_validity, generalisation, retrieval, router, learning_gates, models, ops]
    for draw in single:
        if path := draw():
            drawn.append(path)
    drawn += writer()
    drawn += memory()
    return drawn
