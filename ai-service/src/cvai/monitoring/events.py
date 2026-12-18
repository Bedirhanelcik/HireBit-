"""Where an error goes, so nothing about the service is a black box.

Three destinations, set up once by `configure`:

* the console, as before;
* `logs/service.jsonl`: one JSON object per line, rotated at 2 MB, so a
  problem can be read after the fact and by a program;
* an in-memory buffer of recent warnings and errors that the log analyser
  reads without touching the disk.

Every request also leaves one line: method, route template (`/v1/run`, never a
query string), status and duration, with a warning when it is slow or fails.

Personal data stays out. The codebase already logs exception types rather than
messages; `scrub` is the second line of defence and masks anything shaped like
an e-mail address, a phone number or a long digit run before a line is kept.
"""

from __future__ import annotations

import json
import logging
import re
import threading
import time
import uuid
from collections import deque
from datetime import datetime, timezone
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any

#: A request slower than this is logged as a warning.
SLOW_REQUEST_MS = 20_000
BUFFER_SIZE = 500

_EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
_PHONE = re.compile(r"\+?\d[\d ()-]{8,}\d")
_SECRET = re.compile(r"(AIza[\w-]{20,}|sk-[\w-]{20,}|eyJ[\w-]{20,}\.[\w-]+\.[\w-]+)")
_MAX_MESSAGE = 400


def scrub(text: str) -> str:
    text = _SECRET.sub("[secret]", text)
    text = _EMAIL.sub("[email]", text)
    text = _PHONE.sub("[number]", text)
    return text if len(text) <= _MAX_MESSAGE else text[: _MAX_MESSAGE - 1] + "…"


def _event(record: logging.LogRecord) -> dict[str, Any]:
    event: dict[str, Any] = {
        "ts": datetime.fromtimestamp(record.created, timezone.utc).isoformat(timespec="seconds"),
        "level": record.levelname.lower(),
        "logger": record.name,
        "message": scrub(record.getMessage()),
    }
    for key in ("route", "method", "status", "duration_ms", "request_id"):
        value = getattr(record, key, None)
        if value is not None:
            event[key] = value
    if record.exc_info and record.exc_info[0] is not None:
        # The type only: a traceback's text can quote what the user sent.
        event["exception"] = record.exc_info[0].__name__
    return event


class RecentEvents(logging.Handler):
    """The last warnings and errors, newest last."""

    def __init__(self, size: int = BUFFER_SIZE) -> None:
        super().__init__(level=logging.WARNING)
        self._events: deque[dict[str, Any]] = deque(maxlen=size)
        self._lock_events = threading.Lock()

    def emit(self, record: logging.LogRecord) -> None:
        try:
            event = _event(record)
        except Exception:  # noqa: BLE001 - logging must never raise
            return
        with self._lock_events:
            self._events.append(event)

    def list(self, *, limit: int = 50, level: str | None = None) -> list[dict[str, Any]]:
        with self._lock_events:
            events = list(self._events)
        if level:
            events = [e for e in events if e["level"] == level]
        return events[-limit:]

    def clear(self) -> None:
        with self._lock_events:
            self._events.clear()


class JsonLines(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        return json.dumps(_event(record), ensure_ascii=False)


_configured: RecentEvents | None = None
_configure_lock = threading.Lock()


def configure(log_dir: str | Path | None = "logs") -> RecentEvents:
    """Attach the file and buffer handlers to the `cvai` logger, once."""
    global _configured
    with _configure_lock:
        if _configured is not None:
            return _configured
        root = logging.getLogger("cvai")
        if root.level == logging.NOTSET or root.level > logging.INFO:
            root.setLevel(logging.INFO)
        recent = RecentEvents()
        root.addHandler(recent)
        if not logging.getLogger().handlers:
            # Python prints warnings to stderr only while no handler exists
            # anywhere above a logger; adding ours would silence the console.
            console = logging.StreamHandler()
            console.setLevel(logging.WARNING)
            console.setFormatter(logging.Formatter("%(levelname)s:%(name)s:%(message)s"))
            root.addHandler(console)
        if log_dir:
            try:
                directory = Path(log_dir)
                directory.mkdir(parents=True, exist_ok=True)
                handler = RotatingFileHandler(
                    directory / "service.jsonl", maxBytes=2_000_000, backupCount=3, encoding="utf-8"
                )
                handler.setLevel(logging.INFO)
                handler.setFormatter(JsonLines())
                root.addHandler(handler)
            except OSError as exc:
                logging.getLogger(__name__).warning("Log file unavailable: %s", type(exc).__name__)
        _configured = recent
        return recent


def recent_events() -> RecentEvents:
    return _configured if _configured is not None else configure(None)


request_logger = logging.getLogger("cvai.http")


def install_request_logging(app: Any, *, slow_ms: int = SLOW_REQUEST_MS) -> None:
    """One line per request; a warning when it fails or is slow."""

    @app.middleware("http")
    async def _log_request(request, call_next):  # type: ignore[no-untyped-def]
        request_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:12]
        started = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception:
            duration = int((time.perf_counter() - started) * 1000)
            request_logger.error(
                "Unhandled error on %s %s", request.method, _route_of(request),
                exc_info=True,
                extra={"route": _route_of(request), "method": request.method, "status": 500,
                       "duration_ms": duration, "request_id": request_id},
            )
            raise
        duration = int((time.perf_counter() - started) * 1000)
        route = _route_of(request)
        extra = {"route": route, "method": request.method, "status": response.status_code,
                 "duration_ms": duration, "request_id": request_id}
        if response.status_code >= 500:
            request_logger.error("%s %s failed with %s", request.method, route, response.status_code, extra=extra)
        elif duration >= slow_ms:
            request_logger.warning("%s %s was slow: %s ms", request.method, route, duration, extra=extra)
        else:
            request_logger.info("%s %s %s", request.method, route, response.status_code, extra=extra)
        response.headers["X-Request-ID"] = request_id
        return response


def _route_of(request: Any) -> str:
    route = request.scope.get("route")
    return getattr(route, "path", None) or "unmatched"
