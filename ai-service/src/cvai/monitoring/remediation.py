"""What the service does about its own findings, and whether it worked.

The loop: error -> log -> analysis -> remedy -> measured again.

Remedies the service applies by itself, all temporary and all reversible:

* `economy_mode`: when the free quota runs out, the conversation summary and
  the memory update (two model calls the user does not wait for) are skipped
  for 15 minutes, so what quota is left goes to answers.
* `model_pause` and `fail_fast`: done live by the provider's breaker; the
  remediator records them so they show in the report like any other action.
* `memory_buffer`: with the database down, runs are still sampled in memory,
  so the analysis keeps working.

One remedy is a ticket, because changing a prompt must pass the same
statistical gate as any other prompt change (learning/gate.py):

* `prompt_review`: an agent whose output keeps failing its schema, or a Writer
  whose claims the Critic keeps removing, gets an open improvement item.

Each action is verified: the error rate of the runs before it is compared
with the runs after it, once enough runs have happened.
"""

from __future__ import annotations

import logging
import threading
import uuid
from dataclasses import asdict, dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

from cvai.monitoring.samples import RunSample, has_system_error

logger = logging.getLogger(__name__)

ECONOMY_MINUTES = 15
#: Runs needed after an action before it is judged.
MIN_RUNS_TO_VERIFY = 3
#: How far back "before" reaches when an action is judged.
VERIFY_LOOKBACK = timedelta(hours=1)

_DESCRIPTIONS = {
    "economy_mode": "Tasarruf modu: sohbet özeti ve bellek güncelleme {minutes} dk durduruldu.",
    "model_pause": "Devre kesici {target} modelini duraklattı; çağrılar yedek modele gidiyor.",
    "fail_fast": "Hızlı hata modu: ağ yokken çağrılar beklemeden açık bir hatayla dönüyor.",
    "memory_buffer": "Veritabanı yokken çalıştırmalar bellekte örnekleniyor; analiz devam ediyor.",
    "prompt_review": "{target} için iyileştirme kaydı: yeni prompt sürümü test kapısından geçirilmeli.",
}


@dataclass
class Action:
    id: str
    kind: str
    finding: str
    description: str
    applied_at: datetime
    target: str | None = None
    until: datetime | None = None
    automatic: bool = True
    status: str = "active"  # active | expired | open (ticket) | resolved
    verification: dict[str, Any] | None = None

    def as_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["applied_at"] = self.applied_at.isoformat(timespec="seconds")
        data["until"] = self.until.isoformat(timespec="seconds") if self.until else None
        return data


def _error_rate(runs: list[RunSample]) -> float | None:
    if not runs:
        return None
    return round(sum(map(has_system_error, runs)) / len(runs), 4)


@dataclass
class Remediator:
    actions: list[Action] = field(default_factory=list)
    _lock: threading.Lock = field(default_factory=threading.Lock, repr=False)

    # -- applying ----------------------------------------------------------

    def apply(self, findings: list[dict[str, Any]], *, now: datetime | None = None,
              breaker: dict[str, Any] | None = None) -> list[Action]:
        """Start the remedies the findings call for. Returns the new actions."""
        now = now or datetime.now(timezone.utc)
        new: list[Action] = []
        with self._lock:
            self._expire(now)
            for finding in findings:
                kind = finding.get("remedy")
                if not kind:
                    continue
                target = finding.get("target")
                if kind == "model_pause":
                    paused = [m["model"] for m in (breaker or {}).get("models", []) if m.get("paused")]
                    if not paused:
                        continue
                    target = ", ".join(paused)
                if self._active(kind, target):
                    continue
                until = now + timedelta(minutes=ECONOMY_MINUTES) if kind == "economy_mode" else None
                action = Action(
                    id=uuid.uuid4().hex[:10],
                    kind=kind,
                    finding=finding["id"],
                    description=_DESCRIPTIONS[kind].format(minutes=ECONOMY_MINUTES, target=target or "ajan"),
                    applied_at=now,
                    target=target,
                    until=until,
                    automatic=kind != "prompt_review",
                    status="open" if kind == "prompt_review" else "active",
                )
                self.actions.append(action)
                new.append(action)
                logger.warning("Remedy applied: %s (%s)", kind, finding["id"])
        return new

    def economy_active(self, now: datetime | None = None) -> bool:
        now = now or datetime.now(timezone.utc)
        with self._lock:
            return any(a.kind == "economy_mode" and a.until and a.until > now for a in self.actions)

    def resolve(self, action_id: str) -> bool:
        with self._lock:
            for action in self.actions:
                if action.id == action_id and action.status in ("open", "active"):
                    action.status = "resolved"
                    return True
        return False

    def _active(self, kind: str, target: str | None) -> bool:
        return any(a.kind == kind and a.target == target and a.status in ("active", "open") for a in self.actions)

    def _expire(self, now: datetime) -> None:
        for action in self.actions:
            if action.status == "active" and action.until and action.until <= now:
                action.status = "expired"

    # -- verifying ---------------------------------------------------------

    def verify(self, runs: list[RunSample], *, now: datetime | None = None) -> None:
        """Compare the error rate before and after each action."""
        now = now or datetime.now(timezone.utc)
        with self._lock:
            self._expire(now)
            for action in self.actions:
                before = [r for r in runs if action.applied_at - VERIFY_LOOKBACK <= r.created_at < action.applied_at]
                after = [r for r in runs if r.created_at >= action.applied_at]
                if action.until:
                    after = [r for r in after if r.created_at < action.until]
                rate_before, rate_after = _error_rate(before), _error_rate(after)
                verdict = "waiting"
                if len(after) >= MIN_RUNS_TO_VERIFY and rate_before is not None:
                    verdict = "effective" if rate_after < rate_before or rate_after == 0 else "not_effective"
                action.verification = {
                    "runs_before": len(before), "error_rate_before": rate_before,
                    "runs_after": len(after), "error_rate_after": rate_after,
                    "verdict": verdict,
                }

    def as_dicts(self) -> list[dict[str, Any]]:
        with self._lock:
            return [a.as_dict() for a in reversed(self.actions)]
