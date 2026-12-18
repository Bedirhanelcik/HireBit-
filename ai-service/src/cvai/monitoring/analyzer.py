"""The log analyser agent: reads what the service did and says what is wrong.

Three steps, the first two by code:

1. **Measure.** From anonymous run samples: error rate, error codes, latency
   per agent, retries, and the quality signals runs already carry (Critic
   removals, writing-score change, router fallbacks, empty results).
2. **Diagnose.** Fixed rules turn the numbers, the live dependency checks and
   the recent log events into findings. Each finding says what was seen
   (evidence), why it probably happened (cause), what to do (action), and
   which automatic remedy, if any, applies. Rules, not a model, because a
   diagnosis has to be repeatable and testable, and the project's rule is no
   AI where code will do.
3. **Explain (optional).** When asked, the model reads the findings, never the
   raw data, and writes a short root-cause summary and a priority order. It
   may not add findings. If the model is unreachable, which is exactly when
   this report matters, the rule-written summary stands in.
"""

from __future__ import annotations

import json
import logging
import re
from collections import Counter, defaultdict
from collections.abc import Iterable
from dataclasses import asdict, dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

from pydantic import BaseModel, Field

from cvai.monitoring.probes import Check
from cvai.monitoring.samples import INPUT_CODES, RunSample, has_system_error

logger = logging.getLogger(__name__)

SEVERITY_ORDER = {"critical": 0, "warning": 1, "info": 2}

#: Thresholds, in one place so the report can quote them.
THRESHOLDS = {
    "error_rate_warning": 0.10,
    "error_rate_critical": 0.30,
    "slow_agent_p95_ms": 15_000,
    "slow_run_p95_ms": 30_000,
    "min_steps_for_latency": 3,
    "invalid_output_per_agent": 2,
    "spike_factor": 2.0,
    "spike_min_errors": 3,
    "retry_per_run": 0.3,
    "critic_removal_share": 0.2,
    "critic_removal_min_runs": 3,
    #: One transient error is a note; this many of the same code is a problem.
    "recurring_errors": 2,
    "provider_errors": 3,
    "router_fallback_share": 0.10,
    "empty_step_share": 0.30,
    "recurring_log_event": 3,
}

#: Error codes, as the agents report them, in words the panel can show.
CODE_LABELS = {
    "quota_exhausted": "Kota doldu",
    "provider_unavailable": "Gemini'ye ulaşılamadı",
    "provider_misconfigured": "API anahtarı hatalı",
    "invalid_model_output": "Model şemaya uymayan çıktı verdi",
    "tool_unavailable": "MCP aracı çalışmadı",
    "unexpected": "Beklenmeyen hata",
    "not_usable": "Girdi kullanılamadı",
    "retrieval_failed": "Bilgi tabanı araması çalışmadı",
    "dependency_unavailable": "Önceki adımın sonucu yok",
    "no_text_layer": "PDF'te metin katmanı yok (girdi)",
    "empty_document": "Boş belge (girdi)",
    "not_a_resume": "Belge CV değil (girdi)",
    "not_a_job_posting": "Metin iş ilanı değil (girdi)",
    "not_enough_information": "Bilgi yetersiz (girdi)",
    "job_not_found": "İlan bulunamadı (girdi)",
    "no_jobs_found": "Uygun ilan yok (girdi)",
}


@dataclass(frozen=True)
class Finding:
    id: str
    severity: str  # critical | warning | info
    title: str
    evidence: str
    cause: str
    action: str
    #: The automatic remedy this finding triggers, if any (see remediation.py).
    remedy: str | None = None
    #: The agent or capability the finding is about, when it is about one.
    target: str | None = None

    def as_dict(self) -> dict[str, Any]:
        return asdict(self)


# --- measure -----------------------------------------------------------------


def _percentile(values: list[int], q: float) -> int | None:
    if not values:
        return None
    ordered = sorted(values)
    index = min(len(ordered) - 1, max(0, round(q * (len(ordered) - 1))))
    return int(ordered[index])


def _rate(part: int, whole: int) -> float:
    return round(part / whole, 4) if whole else 0.0


def _has_error(run: RunSample) -> bool:
    """A system error. What the user sent (a scanned PDF) is counted apart."""
    return has_system_error(run)


def compute_stats(runs: list[RunSample], *, now: datetime, window_hours: float) -> dict[str, Any]:
    total = len(runs)
    erroneous = [r for r in runs if _has_error(r)]
    durations = [r.duration_ms for r in runs if r.duration_ms is not None]
    codes = Counter(code for r in runs for code in r.error_codes if code not in INPUT_CODES)
    input_issues = Counter(code for r in runs for code in r.error_codes if code in INPUT_CODES)

    by_agent: dict[str, dict[str, Any]] = defaultdict(lambda: {"steps": 0, "failed": 0, "retries": 0, "durations": []})
    for run in runs:
        for step in run.steps:
            entry = by_agent[step.agent]
            entry["steps"] += 1
            entry["failed"] += step.status == "failed"
            entry["retries"] += step.action == "retry"
            if step.duration_ms is not None:
                entry["durations"].append(step.duration_ms)
    agents = sorted(
        (
            {
                "agent": name,
                "steps": e["steps"],
                "failed": e["failed"],
                "retries": e["retries"],
                "p50_ms": _percentile(e["durations"], 0.5),
                "p95_ms": _percentile(e["durations"], 0.95),
            }
            for name, e in by_agent.items()
        ),
        key=lambda a: -(a["p95_ms"] or 0),
    )

    failed_capabilities = Counter(
        (capability, code) for r in runs for capability, code in r.failed_agents.items()
    )

    hours = max(1, int(round(window_hours)))
    start = now - timedelta(hours=hours)
    buckets = [{"hour": (start + timedelta(hours=i)).isoformat(timespec="minutes"), "runs": 0, "errors": 0}
               for i in range(hours)]
    for run in runs:
        index = int((run.created_at - start).total_seconds() // 3600)
        if 0 <= index < hours:
            buckets[index]["runs"] += 1
            buckets[index]["errors"] += _has_error(run)

    last_hour = [r for r in runs if r.created_at >= now - timedelta(hours=1)]
    earlier = [r for r in runs if r.created_at < now - timedelta(hours=1)]

    return {
        "runs": total,
        "failed_runs": sum(r.status == "failed" for r in runs),
        "runs_with_errors": len(erroneous),
        "error_rate": _rate(len(erroneous), total),
        "p50_ms": _percentile(durations, 0.5),
        "p95_ms": _percentile(durations, 0.95),
        "max_ms": max(durations) if durations else None,
        "llm_calls": sum(r.llm_calls for r in runs),
        "llm_calls_per_run": round(sum(r.llm_calls for r in runs) / total, 2) if total else 0.0,
        "input_tokens": sum(r.input_tokens for r in runs),
        "output_tokens": sum(r.output_tokens for r in runs),
        "errors_by_code": [
            {"code": code, "label": CODE_LABELS.get(code, code), "count": n} for code, n in codes.most_common()
        ],
        "input_issues": [
            {"code": code, "label": CODE_LABELS.get(code, code), "count": n} for code, n in input_issues.most_common()
        ],
        "failures_by_capability": [
            {"capability": c, "code": code, "count": n} for (c, code), n in failed_capabilities.most_common()
        ],
        "agents": agents,
        "retries": sum(a["retries"] for a in agents),
        "hourly": buckets,
        "last_hour": {"runs": len(last_hour), "error_rate": _rate(sum(map(_has_error, last_hour)), len(last_hour))},
        "earlier": {"runs": len(earlier), "error_rate": _rate(sum(map(_has_error, earlier)), len(earlier))},
    }


def compute_quality(runs: list[RunSample]) -> dict[str, Any]:
    """Quality signals every run already produces; no extra model call."""
    writer = [r.quality for r in runs if "critic_rounds" in r.quality]
    gains = [q["writing_after"] - q["writing_before"] for q in writer
             if isinstance(q.get("writing_after"), (int, float)) and isinstance(q.get("writing_before"), (int, float))]
    steps = [s for r in runs for s in r.steps]
    return {
        "writer_runs": len(writer),
        "critic_catch_share": _rate(sum(q.get("removed_claims", 0) > 0 for q in writer), len(writer)),
        "removed_claims": sum(q.get("removed_claims", 0) for q in writer),
        "revision_share": _rate(sum(q.get("critic_rounds", 0) > 1 for q in writer), len(writer)),
        "mean_writing_gain": round(sum(gains) / len(gains), 2) if gains else None,
        "router_fallback_share": _rate(sum(bool(r.quality.get("router_fallback")) for r in runs), len(runs)),
        "empty_step_share": _rate(sum(s.status == "empty" for s in steps), len(steps)),
        "skipped_step_share": _rate(sum(s.status == "skipped" for s in steps), len(steps)),
    }


_NUMBERS = re.compile(r"\d+")


def recurring_events(events: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Warnings and errors grouped by their message with numbers removed."""
    groups: dict[tuple[str, str], dict[str, Any]] = {}
    for event in events:
        key = (event["level"], _NUMBERS.sub("#", event["message"]))
        group = groups.setdefault(key, {"level": event["level"], "pattern": key[1], "count": 0, "last": event["ts"]})
        group["count"] += 1
        group["last"] = event["ts"]
    return sorted(groups.values(), key=lambda g: (SEVERITY_ORDER.get(g["level"], 3), -g["count"]))


# --- diagnose ----------------------------------------------------------------


def _count(stats: dict[str, Any], code: str) -> int:
    return next((e["count"] for e in stats["errors_by_code"] if e["code"] == code), 0)


def _check(checks: list[Check], name: str) -> Check | None:
    return next((c for c in checks if c.name == name), None)


def diagnose(
    stats: dict[str, Any],
    quality: dict[str, Any],
    checks: list[Check],
    *,
    breaker: dict[str, Any] | None = None,
    events: list[dict[str, Any]] = (),
) -> list[Finding]:
    t = THRESHOLDS
    findings: list[Finding] = []
    runs = stats["runs"]
    breaker = breaker or {"offline": False, "models": [], "offline_events": 0}
    internet = _check(checks, "internet")
    offline = (internet is not None and internet.status == "down") or breaker.get("offline")

    # Dependencies first: they explain most of what follows.
    if offline:
        findings.append(Finding(
            "offline", "critical", "İnternet bağlantısı yok",
            internet.detail if internet and internet.status == "down" else "Son Gemini çağrıları ağa ulaşamadı.",
            "Sunucu Gemini'ye ulaşamıyor: ağ, DNS veya güvenlik duvarı.",
            "Ağ bağlantısını kontrol et. Bu sürede sistem hızlı hata modunda: kullanıcı dakikalarca beklemek yerine hemen açık bir mesaj alıyor; deterministik ATS puanı çalışmaya devam ediyor.",
            remedy="fail_fast",
        ))

    gemini_check = _check(checks, "gemini")
    misconfigured = _count(stats, "provider_misconfigured")
    if misconfigured or (gemini_check and gemini_check.status == "down" and "anahtar" in gemini_check.detail
                         and "kota" not in gemini_check.detail):
        findings.append(Finding(
            "misconfigured", "critical", "Gemini API anahtarı kullanılamıyor",
            f"{misconfigured} çalıştırma anahtar hatasıyla bitti." if misconfigured else gemini_check.detail,
            "Anahtar tanımlı değil, iptal edilmiş ya da yanlış projeye ait.",
            "Bunu yalnızca bir insan düzeltebilir: .env içindeki GEMINI_API_KEYS değerini kontrol et. Sistem tekrar denemiyor, çünkü denemek kotayı harcar ama sonucu değiştirmez.",
        ))

    database_check = _check(checks, "database")
    if database_check and database_check.status == "down":
        findings.append(Finding(
            "database_down", "critical", "Veritabanına ulaşılamıyor",
            database_check.detail,
            "Supabase erişilemez durumda ya da bağlantı dizesi hatalı.",
            "Kullanıcı yine cevap alıyor; ama bellek ve çalıştırma kayıtları bu sürede yazılamıyor. Analiz bellekteki son çalıştırmalardan yapılıyor.",
            remedy="memory_buffer",
        ))

    quota = _count(stats, "quota_exhausted")
    if quota:
        share = quota / runs if runs else 1.0
        severity = ("critical" if share >= t["error_rate_critical"]
                    else "warning" if quota >= t["recurring_errors"] else "info")
        findings.append(Finding(
            "quota", severity,
            "Ücretsiz kota doluyor",
            f"{quota} ajan çağrısı kota hatasıyla bitti ({runs} çalıştırmada).",
            "Gemini ücretsiz katmanının dakikalık veya günlük sınırı aşıldı.",
            "Yedek model devrede. Tasarruf modu açıldı: bellek güncelleme ve sohbet özeti çağrıları geçici olarak durduruldu, böylece kalan kota asıl cevaplara kalıyor."
            if severity != "info" else "Tek seferlik; tekrar ederse tasarruf modu açılır.",
            remedy="economy_mode" if severity != "info" else None,
        ))

    unavailable = _count(stats, "provider_unavailable")
    if unavailable and not offline:
        paused = [m["model"] for m in breaker.get("models", []) if m.get("paused")]
        share = unavailable / runs if runs else 1.0
        findings.append(Finding(
            "provider_down",
            "critical" if share >= t["error_rate_critical"]
            else "warning" if unavailable >= t["provider_errors"] or share >= t["error_rate_warning"] else "info",
            "Gemini hata veriyor",
            f"{unavailable} çağrı 5xx veya zaman aşımıyla bitti; internet bağlantısı sağlam.",
            "Sorun bizde değil, Gemini tarafında (geçici kesinti veya yoğunluk).",
            (f"Devre kesici {', '.join(paused)} modelini duraklattı; çağrılar yedek modele gidiyor."
             if paused else "Her çağrı üstel bekleme ile yeniden deneniyor; aynı model 3 kez üst üste düşerse otomatik olarak duraklatılır."),
            remedy="model_pause",
        ))

    invalid_by_capability = Counter(
        e["capability"] for e in stats["failures_by_capability"] for _ in range(e["count"])
        if e["code"] == "invalid_model_output"
    )
    for capability, n in invalid_by_capability.items():
        if n >= t["invalid_output_per_agent"]:
            findings.append(Finding(
                f"invalid_output:{capability}", "warning", "Model beklenen yapıda cevap vermiyor",
                f"{capability} {n} kez şemaya uymayan çıktı üretti.",
                "Prompt ile Pydantic şeması arasında uyumsuzluk ya da cevap token sınırında kesiliyor.",
                "Bu ajanın prompt'u için yeni sürüm yazılmalı ve test kapısından (Wilcoxon, p < 0.05) geçerse etkinleştirilmeli. Bir iyileştirme kaydı açıldı.",
                remedy="prompt_review", target=capability,
            ))

    tool = _count(stats, "tool_unavailable")
    if tool >= t["recurring_errors"]:
        findings.append(Finding(
            "tool_unavailable", "warning", "MCP araçları cevap vermiyor",
            f"{tool} çağrı araç hatasıyla bitti.",
            "MCP sunucu süreci başlamadı ya da çöktü.",
            "`python -m cvai.mcp_server` sürecini ve log'daki hata türünü kontrol et.",
        ))

    unexpected = _count(stats, "unexpected")
    if unexpected:
        findings.append(Finding(
            "unexpected", "warning" if unexpected >= t["recurring_errors"] else "info", "Yakalanmamış hata",
            f"{unexpected} çağrı beklenmeyen bir hatayla bitti.",
            "Kodda öngörülmemiş bir durum.",
            "Aşağıdaki son olaylarda hata türü ve ajan adı yazıyor; o ajan için bir test yazıp düzelt.",
        ))

    if runs and stats["error_rate"] >= t["error_rate_warning"]:
        critical = stats["error_rate"] >= t["error_rate_critical"]
        findings.append(Finding(
            "error_rate", "critical" if critical else "warning", "Hata oranı yüksek",
            f"Çalıştırmaların %{stats['error_rate'] * 100:.0f}'inde en az bir ajan başarısız ({stats['runs_with_errors']}/{runs}).",
            "Yukarıdaki bulgulardan biri; en sık hata kodu: "
            + (stats["errors_by_code"][0]["label"] if stats["errors_by_code"] else "yok") + ".",
            "Önce kritik bulguyu çöz; oran bir sonraki analizde yeniden ölçülür.",
        ))

    last, earlier = stats["last_hour"], stats["earlier"]
    last_errors = round(last["error_rate"] * last["runs"])
    if (last_errors >= t["spike_min_errors"] and earlier["runs"]
            and last["error_rate"] >= t["spike_factor"] * max(earlier["error_rate"], 0.02)):
        findings.append(Finding(
            "error_spike", "warning", "Son bir saatte hata artışı",
            f"Son saat %{last['error_rate'] * 100:.0f}, önceki saatler %{earlier['error_rate'] * 100:.0f}.",
            "Yeni bir dağıtım, kota sıfırlanmasından önceki yoğunluk ya da dış servis kesintisi.",
            "Son değişiklikleri ve son olayları kontrol et.",
        ))

    for agent in stats["agents"]:
        if agent["steps"] >= t["min_steps_for_latency"] and (agent["p95_ms"] or 0) > t["slow_agent_p95_ms"]:
            findings.append(Finding(
                f"slow_agent:{agent['agent']}", "warning", f"{agent['agent']} ajanı yavaş",
                f"p95 {agent['p95_ms'] / 1000:.1f} sn ({agent['steps']} adım).",
                "Uzun prompt, yüksek düşünme bütçesi, yeniden denemeler ya da yavaş model.",
                "Bu ajanın prompt uzunluğunu ve CVAI_THINKING_BUDGET değerini düşür; yeniden deneme sayısına bak.",
                target=agent["agent"],
            ))
    if runs >= t["min_steps_for_latency"] and (stats["p95_ms"] or 0) > t["slow_run_p95_ms"]:
        findings.append(Finding(
            "slow_runs", "warning", "Cevaplar yavaş",
            f"Çalıştırmaların %5'i {stats['p95_ms'] / 1000:.1f} sn'den uzun sürdü.",
            "Ajan zinciri uzun ya da yeniden denemeler süreyi uzatıyor.",
            "En yavaş ajandan başla (ajan tablosu p95'e göre sıralı).",
        ))

    if runs and stats["retries"] / runs >= t["retry_per_run"]:
        findings.append(Finding(
            "retries", "info", "Sık yeniden deneme",
            f"{stats['retries']} yeniden deneme / {runs} çalıştırma.",
            "Geçici hatalar; kullanıcıya yansımadan tolere ediliyor.",
            "İzlemeye devam; oran artarsa sağlayıcı hatalarına bak.",
        ))

    # Quality: the answer came back, but was it good?
    caught = round(quality["critic_catch_share"] * quality["writer_runs"])
    if caught >= t["critic_removal_min_runs"] and quality["critic_catch_share"] >= t["critic_removal_share"]:
        findings.append(Finding(
            "writer_invents", "warning", "Writer kaynaksız iddia üretmeye yatkın",
            f"Writer çalıştırmalarının %{quality['critic_catch_share'] * 100:.0f}'inde Critic iddia sildi ({quality['removed_claims']} iddia).",
            "Kullanıcıya uydurma ulaşmıyor (Critic siliyor), ama Writer prompt'u yeterince sıkı değil.",
            "Writer için yeni prompt sürümü test kapısından geçirilmeli. Bir iyileştirme kaydı açıldı.",
            remedy="prompt_review", target="resume_optimization",
        ))
    if quality["mean_writing_gain"] is not None and quality["mean_writing_gain"] < 0:
        findings.append(Finding(
            "writing_regression", "warning", "Yeniden yazım CV'yi kötüleştiriyor",
            f"Yazım puanı ortalama {quality['mean_writing_gain']:+.1f} değişti.",
            "Writer'ın stratejileri bu ilan türünde işe yaramıyor.",
            "Epizodik bellekteki başarısız stratejileri incele; prompt'u test kapısından geçir.",
            remedy="prompt_review", target="resume_optimization",
        ))
    if runs >= 5 and quality["router_fallback_share"] >= t["router_fallback_share"]:
        findings.append(Finding(
            "router_fallback", "warning", "Yönlendirici yedek kurala düşüyor",
            f"İsteklerin %{quality['router_fallback_share'] * 100:.0f}'inde model kararı kullanılamadı.",
            "Yönlendirici çıktısı şemaya uymuyor ya da model ulaşılamıyor.",
            "Yanlış yönlendirilen örnekler etiketlenip yönlendirme örneklerine eklenmeli.",
            remedy="prompt_review", target="router",
        ))
    if quality["empty_step_share"] >= t["empty_step_share"]:
        findings.append(Finding(
            "empty_results", "info", "Boş sonuç dönen adımlar çok",
            f"Adımların %{quality['empty_step_share'] * 100:.0f}'i boş döndü.",
            "Bilgi tabanında karşılığı olmayan sorular ya da eksik girdi.",
            "Boş dönen sorular için korpusa doküman eklemeyi düşün.",
        ))

    for group in recurring_events(events):
        if group["level"] in ("error", "critical") and group["count"] >= t["recurring_log_event"]:
            findings.append(Finding(
                "recurring_log:" + group["pattern"][:40], "warning", "Log'da tekrar eden hata",
                f"{group['count']} kez: {group['pattern']}",
                "Aynı hata tekrar ediyor; tek seferlik değil.",
                "Mesajdaki modül adından başlayarak incele.",
            ))

    if runs == 0:
        findings.append(Finding(
            "no_traffic", "info", "Bu pencerede çalıştırma yok",
            "Analiz edilecek çalıştırma bulunamadı.",
            "Trafik yok ya da kayıt tutulmuyor.",
            "Veritabanı bağlantısını ve run_store yapılandırmasını kontrol et.",
        ))

    return sorted(findings, key=lambda f: SEVERITY_ORDER[f.severity])


def state_of(findings: list[Finding]) -> str:
    if any(f.severity == "critical" for f in findings):
        return "down"
    if any(f.severity == "warning" for f in findings):
        return "degraded"
    return "healthy"


def rule_summary(findings: list[Finding], stats: dict[str, Any]) -> str:
    serious = [f for f in findings if f.severity != "info"]
    if not serious:
        return (f"Sistem sağlıklı: {stats['runs']} çalıştırma, hata oranı %{stats['error_rate'] * 100:.0f}, "
                f"p95 süre {((stats['p95_ms'] or 0) / 1000):.1f} sn.")
    first = serious[0]
    rest = len(serious) - 1
    text = f"En önemli sorun: {first.title.lower()}. {first.cause} {first.action}"
    if rest:
        text += f" Ayrıca {rest} bulgu daha var."
    return text


# --- explain -----------------------------------------------------------------


class OpsExplanation(BaseModel):
    summary: str = Field(description="2-3 cümlelik Türkçe özet: sistemin durumu ve kök neden.")
    root_cause: str = Field(description="Tek cümlelik en olası kök neden.")
    priorities: list[str] = Field(description="En fazla 3 madde, yapılacak işler, önem sırasına göre.")


EXPLAIN_SYSTEM = """Sen HireBit'in log analiz ajanısın.
Sana yalnızca anonim sayılar, bağımlılık kontrolleri ve kurallarla bulunmuş bulgular veriliyor.
Görevin: bulguları birbirine bağlayıp en olası kök nedeni ve yapılacak işlerin sırasını Türkçe yazmak.
Kurallar:
- Verilmeyen bir bulgu, sayı veya hata uydurma.
- Birden fazla bulgu aynı nedenden geliyorsa (örneğin internet yokken Gemini hataları) bunu söyle.
- Kısa yaz: özet en fazla 3 cümle, en fazla 3 öncelik."""


def _explain_input(stats: dict[str, Any], quality: dict[str, Any], checks: list[Check],
                   findings: list[Finding], breaker: dict[str, Any]) -> str:
    compact = {
        "runs": stats["runs"], "error_rate": stats["error_rate"], "p95_ms": stats["p95_ms"],
        "errors_by_code": stats["errors_by_code"][:5],
        "slowest_agents": stats["agents"][:3],
        "quality": quality,
        "checks": [c.as_dict() for c in checks],
        "breaker": breaker,
        "findings": [{k: f.as_dict()[k] for k in ("id", "severity", "title", "evidence", "cause")} for f in findings],
    }
    return json.dumps(compact, ensure_ascii=False)


# --- the agent ---------------------------------------------------------------


class LogAnalyzerAgent:
    def __init__(self, provider: Any | None = None) -> None:
        self._provider = provider

    def analyze(
        self,
        runs: list[RunSample],
        *,
        checks: list[Check],
        window_hours: float,
        source: str,
        breaker: dict[str, Any] | None = None,
        events: list[dict[str, Any]] = (),
        actions: list[dict[str, Any]] = (),
        explain: bool = False,
        now: datetime | None = None,
    ) -> dict[str, Any]:
        now = now or datetime.now(timezone.utc)
        stats = compute_stats(runs, now=now, window_hours=window_hours)
        quality = compute_quality(runs)
        findings = diagnose(stats, quality, checks, breaker=breaker, events=events)
        summary = {"text": rule_summary(findings, stats), "root_cause": None, "priorities": [], "source": "rules"}
        if explain and any(f.severity != "info" for f in findings):
            summary = self._explain(stats, quality, checks, findings, breaker or {}) or summary
        return {
            "generated_at": now.isoformat(timespec="seconds"),
            "window_hours": window_hours,
            "source": source,
            "state": state_of(findings),
            "checks": [c.as_dict() for c in checks],
            "stats": stats,
            "quality": quality,
            "findings": [f.as_dict() for f in findings],
            "breaker": breaker or {},
            "actions": list(actions),
            "events": list(events)[-20:],
            "recurring_events": recurring_events(events)[:10],
            "summary": summary,
            "thresholds": THRESHOLDS,
        }

    def _explain(self, stats, quality, checks, findings, breaker) -> dict[str, Any] | None:
        provider = self._provider
        live_breaker = getattr(provider, "breaker", None)
        if provider is None or (live_breaker is not None and live_breaker.offline()):
            return None
        try:
            answer = provider.structured(
                system=EXPLAIN_SYSTEM,
                prompt=_explain_input(stats, quality, checks, findings, breaker),
                schema=OpsExplanation,
                model=provider.fast_model,
                max_output_tokens=512,
            )
        except Exception as exc:  # noqa: BLE001 - the rule summary stands in
            logger.warning("Ops explanation unavailable: %s", type(exc).__name__)
            return None
        return {
            "text": answer.summary.strip()[:800],
            "root_cause": answer.root_cause.strip()[:300],
            "priorities": [p.strip()[:200] for p in answer.priorities[:3]],
            "source": "ai",
        }
