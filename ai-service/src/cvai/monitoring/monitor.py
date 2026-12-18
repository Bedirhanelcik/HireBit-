"""Ties the pieces together: collect, analyse, remedy, verify, keep.

`OpsMonitor.report()` is one pass of the loop. The API calls it on request,
and a background task calls it every few minutes so remedies start without
anyone opening the panel.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone
from typing import Any

from cvai.monitoring import probes
from cvai.monitoring.analyzer import LogAnalyzerAgent
from cvai.monitoring.events import RecentEvents
from cvai.monitoring.remediation import Remediator
from cvai.monitoring.samples import RecentRuns, RunSample, load_from_database

logger = logging.getLogger(__name__)

_INSERT_REPORT = """
insert into public.ops_reports (state, window_hours, finding_count, report)
values (%s, %s, %s, %s)
"""


class OpsMonitor:
    def __init__(
        self,
        *,
        provider: Any | None,
        dsn: str | None,
        recent: RecentRuns,
        events: RecentEvents,
        network_checks: bool = True,
        keep_reports: bool = True,
        connect: Any | None = None,
    ) -> None:
        self.provider = provider
        self.dsn = dsn
        self.recent = recent
        self.events = events
        self.network_checks = network_checks
        self.keep_reports = keep_reports and bool(dsn)
        self._connect = connect
        self.remediator = Remediator()
        self.agent = LogAnalyzerAgent(provider)
        self.last_report: dict[str, Any] | None = None

    def collect(self, hours: float) -> tuple[list[RunSample], str]:
        if self.dsn:
            try:
                return load_from_database(self.dsn, hours, connect=self._connect), "database"
            except Exception as exc:  # noqa: BLE001 - fall back to what this process saw
                logger.warning("Run history unreadable, using memory: %s", type(exc).__name__)
        start = datetime.now(timezone.utc) - timedelta(hours=hours)
        return self.recent.since(start), "memory"

    def checks(self) -> list[probes.Check]:
        return probes.run_all(provider=self.provider, dsn=self.dsn, network=self.network_checks)

    def report(self, *, hours: float = 24, explain: bool = False) -> dict[str, Any]:
        now = datetime.now(timezone.utc)
        runs, source = self.collect(hours)
        checks = self.checks()
        breaker_of = getattr(self.provider, "breaker", None)
        breaker = breaker_of.snapshot() if breaker_of is not None else {}
        events = self.events.list(limit=200)
        report = self.agent.analyze(
            runs, checks=checks, window_hours=hours, source=source,
            breaker=breaker, events=events, explain=explain, now=now,
        )
        self.remediator.apply(report["findings"], breaker=breaker, now=now)
        self.remediator.verify(runs, now=now)
        report["actions"] = self.remediator.as_dicts()
        report["economy_mode"] = self.remediator.economy_active(now)
        self.last_report = report
        self._keep(report)
        return report

    def economy_active(self) -> bool:
        return self.remediator.economy_active()

    def _keep(self, report: dict[str, Any]) -> None:
        if not self.keep_reports:
            return
        try:
            from psycopg.types.json import Jsonb

            connect = self._connect
            if connect is None:
                import psycopg

                connect = psycopg.connect
            with connect(self.dsn, connect_timeout=5, prepare_threshold=None) as connection:
                connection.execute(
                    _INSERT_REPORT,
                    (report["state"], report["window_hours"], len(report["findings"]), Jsonb(report)),
                )
        except Exception as exc:  # noqa: BLE001 - a report not kept is still a report
            logger.warning("Ops report was not stored: %s", type(exc).__name__)

    async def run_periodically(self, interval_seconds: float) -> None:
        """One pass every `interval_seconds`, until cancelled."""
        while True:
            await asyncio.sleep(interval_seconds)
            try:
                await asyncio.to_thread(self.report, hours=24)
            except Exception as exc:  # noqa: BLE001 - the loop must survive a bad pass
                logger.error("Periodic ops analysis failed: %s", type(exc).__name__)
