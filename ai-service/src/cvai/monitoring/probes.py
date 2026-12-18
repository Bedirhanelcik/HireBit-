"""Live checks of what the service depends on.

Each check answers one question in a couple of seconds and never raises:
is there a network, does Gemini have a usable key, is the database reachable.
They let the analyser tell "Gemini is down" from "we are offline" from "the
database is gone", which the error codes alone cannot.
"""

from __future__ import annotations

import socket
import time
from collections.abc import Callable
from dataclasses import asdict, dataclass
from typing import Any

GEMINI_HOST = "generativelanguage.googleapis.com"


@dataclass(frozen=True)
class Check:
    name: str
    status: str  # ok | degraded | down | off
    detail: str
    latency_ms: int | None = None

    def as_dict(self) -> dict[str, Any]:
        return asdict(self)


def _timed(fn: Callable[[], Any]) -> tuple[Any, int]:
    started = time.perf_counter()
    value = fn()
    return value, int((time.perf_counter() - started) * 1000)


def internet(host: str = GEMINI_HOST, *, timeout: float = 3.0) -> Check:
    """DNS plus a TCP handshake to Gemini's endpoint. No request is sent."""
    try:
        _, ms = _timed(lambda: socket.create_connection((host, 443), timeout=timeout).close())
    except socket.gaierror:
        return Check("internet", "down", "DNS çözümlenemedi: internet bağlantısı yok.")
    except OSError as exc:
        return Check("internet", "down", f"Gemini sunucusuna bağlanılamadı ({type(exc).__name__}).")
    status = "degraded" if ms > 1500 else "ok"
    detail = "Bağlantı yavaş." if status == "degraded" else "Gemini sunucusuna ulaşılıyor."
    return Check("internet", status, detail, ms)


def gemini(provider: Any | None) -> Check:
    if provider is None:
        return Check("gemini", "down", "API anahtarı tanımlı değil; AI uçları kapalı.")
    stats = provider._pool.stats()  # noqa: SLF001 - the pool's reporting surface
    breaker = provider.breaker.snapshot() if getattr(provider, "breaker", None) else {"offline": False, "models": []}
    if breaker["offline"]:
        return Check("gemini", "down", "Son çağrılar ağa ulaşamadı; hızlı hata modunda.")
    if stats.available_keys == 0:
        return Check("gemini", "down", f"{stats.total_keys} anahtarın hiçbiri şu an kullanılamıyor (kota).")
    paused = [m["model"] for m in breaker["models"] if m["paused"]]
    if paused:
        return Check("gemini", "degraded", f"Duraklatılan model: {', '.join(paused)}; yedek model cevap veriyor.")
    if stats.available_keys < stats.total_keys:
        return Check("gemini", "degraded", f"{stats.available_keys}/{stats.total_keys} anahtar kullanılabilir.")
    return Check("gemini", "ok", f"{stats.total_keys} anahtar hazır.")


def database(dsn: str | None, *, connect: Any | None = None) -> Check:
    if not dsn:
        return Check("database", "off", "Veritabanı tanımlı değil; kayıtlar yalnızca bellekte.")
    try:
        if connect is None:
            import psycopg

            connect = psycopg.connect

        def ping() -> None:
            with connect(dsn, connect_timeout=5, prepare_threshold=None) as connection:
                connection.execute("select 1")

        _, ms = _timed(ping)
    except Exception as exc:  # noqa: BLE001 - a check reports, it does not raise
        return Check("database", "down", f"Veritabanına ulaşılamadı ({type(exc).__name__}); bellek ve kayıt kapalı.")
    status = "degraded" if ms > 2000 else "ok"
    return Check("database", status, "Yavaş cevap veriyor." if status == "degraded" else "Bağlı.", ms)


def log_file(path: str = "logs/service.jsonl") -> Check:
    import os

    if os.path.exists(path):
        return Check("log_file", "ok", f"Olaylar {path} dosyasına yazılıyor.")
    return Check("log_file", "degraded", "Log dosyası henüz oluşmadı; olaylar yalnızca bellekte.")


def run_all(*, provider: Any | None, dsn: str | None, network: bool = True) -> list[Check]:
    checks = [gemini(provider), database(dsn), log_file()]
    if network:
        checks.insert(0, internet())
    return checks
