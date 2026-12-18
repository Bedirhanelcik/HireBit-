"""Does the log analyser find the right problem, and do the remedies help?

Two experiments, no API key and no network needed.

1. Fault injection. Windows of 30 runs are generated with one injected fault
   (or none) at three intensities, on top of random background noise: a few
   scattered errors and latency jitter that should NOT raise an alarm. The
   ground truth is the fault that was injected, not what the rules would say,
   so a fault too weak to cross a threshold counts as a miss. Measured: recall
   per fault and intensity, false alarms on healthy windows, and whether the
   top finding names the injected fault (root cause).

2. Self-repair. The real `AIProvider` runs against a fake Gemini client:
   a) the primary model's quota is spent; calls with the breaker off and on;
   b) the network is down; calls with fail-fast off and on.
   Measured: model attempts per call and seconds spent waiting in backoff.
"""

from __future__ import annotations

import random
from datetime import datetime, timedelta, timezone
from typing import Any

from cvai.monitoring.analyzer import compute_quality, compute_stats, diagnose
from cvai.monitoring.probes import Check
from cvai.monitoring.samples import RunSample, StepSample

NOW = datetime(2026, 12, 18, 12, 0, tzinfo=timezone.utc)
RUNS_PER_WINDOW = 30
SEEDS = 10
INTENSITIES = {"low": 0.05, "mid": 0.15, "high": 0.4}

#: Fault -> the finding id (prefix) that names it.
FAULTS = {
    "quota": "quota",
    "offline": "offline",
    "provider_down": "provider_down",
    "invalid_output": "invalid_output:resume_analysis",
    "slow_agent": "slow_agent:writer",
    "writer_invents": "writer_invents",
    "database_down": "database_down",
    "misconfigured": "misconfigured",
    "tool_unavailable": "tool_unavailable",
}
LABELS_TR = {
    "quota": "Kota",
    "offline": "İnternet yok",
    "provider_down": "Gemini 5xx",
    "invalid_output": "Şema dışı çıktı",
    "slow_agent": "Yavaş ajan",
    "writer_invents": "Uydurma eğilimi",
    "database_down": "Veritabanı yok",
    "misconfigured": "Hatalı anahtar",
    "tool_unavailable": "MCP aracı",
}
#: Findings that may accompany a fault without being a false alarm.
CONSEQUENCES = {"error_rate", "error_spike", "retries", "slow_runs", "empty_results", "no_traffic"}


def _window(fault: str | None, intensity: float, rng: random.Random):
    runs: list[RunSample] = []
    checks = {"internet": Check("internet", "ok", "ok"), "gemini": Check("gemini", "ok", "ok"),
              "database": Check("database", "ok", "ok")}
    for i in range(RUNS_PER_WINDOW):
        hit = fault is not None and rng.random() < intensity
        codes: dict[str, str] = {}
        writer_ms = int(rng.gauss(6000, 1500))
        quality = {"critic_rounds": 1, "removed_claims": 0, "writing_before": 60.0,
                   "writing_after": 60.0 + rng.uniform(0, 12)}
        if rng.random() < 0.03:  # background noise: a rare transient error
            codes["job_analysis"] = rng.choice(["provider_unavailable", "quota_exhausted", "unexpected"])
        if hit:
            if fault == "quota":
                codes["job_analysis"] = "quota_exhausted"
            elif fault in ("offline", "provider_down"):
                codes["job_analysis"] = "provider_unavailable"
            elif fault == "invalid_output":
                codes["resume_analysis"] = "invalid_model_output"
            elif fault == "slow_agent":
                writer_ms = int(rng.uniform(20_000, 40_000))
            elif fault == "writer_invents":
                quality.update(critic_rounds=2, removed_claims=rng.randint(1, 3))
            elif fault == "misconfigured":
                codes["job_analysis"] = "provider_misconfigured"
            elif fault == "tool_unavailable":
                codes["skill_matching"] = "tool_unavailable"
        steps = (StepSample("orchestrator", "plan", "ok", int(rng.gauss(900, 200))),
                 StepSample("writer", "revise_resume", "ok", writer_ms))
        runs.append(RunSample(
            run_id=f"r{i}", created_at=NOW - timedelta(minutes=rng.uniform(0, 600)), status="succeeded",
            duration_ms=sum(s.duration_ms for s in steps) + int(rng.gauss(1500, 300)),
            error_codes=tuple(codes.values()), failed_agents=codes, llm_calls=4, steps=steps, quality=quality,
        ))
    if fault == "offline":
        checks["internet"] = Check("internet", "down", "DNS çözümlenemedi")
    if fault == "database_down":
        checks["database"] = Check("database", "down", "ulaşılamadı")
    if fault == "misconfigured" and intensity >= INTENSITIES["high"]:
        checks["gemini"] = Check("gemini", "down", "API anahtarı tanımlı değil")
    return runs, list(checks.values())


def _diagnose(runs, checks) -> list[dict[str, Any]]:
    stats = compute_stats(runs, now=NOW, window_hours=24)
    return [f.as_dict() for f in diagnose(stats, compute_quality(runs), checks)]


def _named(findings: list[dict[str, Any]], fault: str) -> bool:
    return any(f["id"].startswith(FAULTS[fault]) for f in findings)


def _false_alarms(findings: list[dict[str, Any]], fault: str | None) -> list[str]:
    expected = FAULTS[fault] if fault else None
    return [f["id"] for f in findings
            if f["severity"] != "info" and f["id"] not in CONSEQUENCES
            and not (expected and f["id"].startswith(expected))]


def fault_injection(seeds: int = SEEDS) -> dict[str, Any]:
    per_fault: dict[str, dict[str, Any]] = {}
    root_hits = root_total = 0
    alarms_total = windows_total = 0
    for fault in FAULTS:
        row: dict[str, Any] = {"label": LABELS_TR[fault]}
        for level, intensity in INTENSITIES.items():
            hits = 0
            for seed in range(seeds):
                rng = random.Random(f"{fault}-{level}-{seed}")
                findings = _diagnose(*_window(fault, intensity, rng))
                hits += _named(findings, fault)
                alarms_total += bool(_false_alarms(findings, fault))
                windows_total += 1
                if level == "high":
                    root_total += 1
                    top = next((f for f in findings if f["id"] not in CONSEQUENCES), None)
                    root_hits += bool(top and top["id"].startswith(FAULTS[fault]))
            row[level] = round(hits / seeds, 3)
        per_fault[fault] = row

    healthy_alarms = 0
    for seed in range(seeds * 3):
        findings = _diagnose(*_window(None, 0.0, random.Random(f"healthy-{seed}")))
        healthy_alarms += any(f["severity"] != "info" for f in findings)

    return {
        "runs_per_window": RUNS_PER_WINDOW,
        "seeds": seeds,
        "intensities": INTENSITIES,
        "recall": per_fault,
        "mean_recall": {level: round(sum(r[level] for r in per_fault.values()) / len(per_fault), 3)
                        for level in INTENSITIES},
        "root_cause_accuracy_high": round(root_hits / root_total, 3),
        "healthy_windows": seeds * 3,
        "healthy_false_alarm_rate": round(healthy_alarms / (seeds * 3), 3),
        "faulty_windows_with_unrelated_alarm": round(alarms_total / windows_total, 3),
    }


# --- self-repair ---------------------------------------------------------------


def _provider(behaviour: str, breaker, sleeps: list[float]):
    from google.genai import errors as genai_errors

    from cvai.provider.gemini import AIProvider
    from cvai.provider.keypool import KeyPool

    calls: list[str] = []

    class Response:
        text = '{"ok": true}'
        parsed = None
        usage_metadata = None

    class Models:
        def generate_content(self, *, model, contents, config):
            calls.append(model)
            if behaviour == "offline":
                raise ConnectionError("no route to host")
            if model == "main":
                raise genai_errors.ClientError(429, {"error": {"code": 429, "message": "q", "status": "RESOURCE_EXHAUSTED"}})
            return Response()

    class Client:
        models = Models()

    provider = AIProvider(
        KeyPool(["fake-key-value"], clock=lambda: 0.0),
        client_factory=lambda key: Client(),
        default_model="main",
        fallback_models=("lite",),
        max_attempts=3,
        sleep=sleeps.append,
        breaker=breaker,
    )
    return provider, calls


def self_repair(calls_per_condition: int = 40) -> dict[str, Any]:
    from pydantic import BaseModel

    from cvai.provider.breaker import ProviderBreaker

    class Answer(BaseModel):
        ok: bool

    def run(behaviour: str, breaker) -> dict[str, Any]:
        random.seed(0)  # the backoff jitter
        sleeps: list[float] = []
        provider, calls = _provider(behaviour, breaker, sleeps)
        answered = 0
        for _ in range(calls_per_condition):
            try:
                provider.structured(system="s", prompt="p", schema=Answer)
                answered += 1
            except Exception:  # noqa: BLE001 - counted
                pass
        return {
            "calls": calls_per_condition,
            "answered": answered,
            "attempts_per_call": round(len(calls) / calls_per_condition, 3),
            "wasted_attempts": len(calls) - answered,
            "backoff_seconds": round(sum(sleeps), 1),
        }

    frozen = {"clock": lambda: 0.0}
    never = dict(failure_threshold=10**9, offline_threshold=10**9, **frozen)
    return {
        "quota_on_primary": {
            "without_breaker": run("quota", ProviderBreaker(**never)),
            "with_breaker": run("quota", ProviderBreaker(**frozen)),
        },
        "offline": {
            "without_fail_fast": run("offline", ProviderBreaker(**never)),
            "with_fail_fast": run("offline", ProviderBreaker(**frozen)),
        },
    }


def ops() -> dict[str, Any]:
    return {"status": "complete", "fault_injection": fault_injection(), "self_repair": self_repair()}
