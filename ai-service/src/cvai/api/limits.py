"""Daily limits on AI work, for a public deployment.

Off by default (both limits 0), so a local run or a class demo is never
blocked. A public deployment sets them, because the free Gemini tier allows
only a few hundred calls a day and one busy visitor could otherwise spend them
for everyone.

The Next.js server names the visitor in the `x-hirebit-visitor` header (the
anonymous session id, or the address when there is none). The key is hashed
before it is kept, it lives only in memory and it is never logged.
"""

from __future__ import annotations

import hashlib
import threading
from collections.abc import Callable
from datetime import date

from fastapi import HTTPException, Request

VISITOR_HEADER = "x-hirebit-visitor"


class DailyLimiter:
    def __init__(self, per_visitor: int, total: int, today: Callable[[], date] = date.today) -> None:
        self.per_visitor = per_visitor
        self.total = total
        self._today = today
        self._day: date | None = None
        self._counts: dict[str, int] = {}
        self._all = 0
        self._lock = threading.Lock()

    @property
    def enabled(self) -> bool:
        return self.per_visitor > 0 or self.total > 0

    def take(self, visitor: str) -> str | None:
        """Counts one AI request. Returns the limit that refused it, or None."""
        key = hashlib.sha256(visitor.encode("utf-8")).hexdigest()[:24]
        with self._lock:
            today = self._today()
            if today != self._day:
                self._day, self._counts, self._all = today, {}, 0
            if self.total and self._all >= self.total:
                return "daily_limit"
            if self.per_visitor and self._counts.get(key, 0) >= self.per_visitor:
                return "visitor_limit"
            self._counts[key] = self._counts.get(key, 0) + 1
            self._all += 1
            return None


_MESSAGES = {
    "visitor_limit": "You have used today's AI requests for this site. Please come back tomorrow.",
    "daily_limit": "The site has used today's free AI quota. Please come back tomorrow.",
}


def require_ai_allowance(request: Request) -> None:
    limiter: DailyLimiter | None = getattr(request.app.state, "limiter", None)
    if limiter is None or not limiter.enabled:
        return
    refused = limiter.take(request.headers.get(VISITOR_HEADER) or "unknown")
    if refused:
        raise HTTPException(
            status_code=429,
            detail={"code": refused, "message": _MESSAGES[refused]},
            headers={"Retry-After": "3600"},
        )
