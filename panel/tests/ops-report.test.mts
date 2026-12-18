/** Log analiz raporunun okunması ve yüklenmesi. Ağ yok: fetch enjekte edilir. */

import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

import { loadOpsReport } from "../lib/ops-load.ts";
import { duration, percent, readOpsReport } from "../lib/ops-report.ts";

const RAW = {
  generated_at: "2026-12-18T12:00:00+00:00",
  window_hours: 24,
  source: "database",
  state: "degraded",
  summary: { text: "Kota doluyor.", root_cause: null, priorities: [], source: "rules" },
  checks: [{ name: "internet", status: "ok", detail: "ok", latency_ms: 40 }],
  findings: [
    { id: "quota", severity: "warning", title: "Kota", evidence: "3", cause: "c", action: "a", remedy: "economy_mode" },
    { id: "bogus", severity: "panic", title: "x", evidence: "", cause: "", action: "" },
  ],
  actions: [{ id: "a1", kind: "economy_mode", description: "d", applied_at: "t", status: "active", automatic: true,
              verification: { verdict: "effective", error_rate_before: 0.5, error_rate_after: 0.1 } }],
  stats: { runs: 10, error_rate: 0.3, p50_ms: 900, p95_ms: 12000, errors_by_code: [{ code: "quota_exhausted", label: "Kota doldu", count: 3 }],
           agents: [{ agent: "writer", steps: 4, failed: 0, retries: 1, p50_ms: 800, p95_ms: 2000 }], hourly: [] },
  quality: { writer_runs: 2, critic_catch_share: 0.5, mean_writing_gain: 4.2 },
  events: [{ ts: "2026-12-18T11:59:00+00:00", level: "warning", logger: "cvai.x", message: "m" }],
  economy_mode: true,
};

test("reads a report and drops what it does not recognise", () => {
  const report = readOpsReport(RAW);
  assert.ok(report);
  assert.equal(report.state, "degraded");
  assert.deepEqual(report.findings.map((f) => f.id), ["quota"]);
  assert.equal(report.actions[0].verdict, "effective");
  assert.equal(report.stats.agents[0].p95, 2000);
  assert.equal(report.quality.meanWritingGain, 4.2);
  assert.equal(report.economyMode, true);
});

test("a report without a known state is not a report", () => {
  assert.equal(readOpsReport({ state: "fine" }), null);
  assert.equal(readOpsReport(null), null);
});

test("formats without inventing numbers", () => {
  assert.equal(percent(0.2345), "%23.5");
  assert.equal(percent(null), "—");
  assert.equal(duration(12000), "12.0 sn");
  assert.equal(duration(450), "450 ms");
});

test("prefers the live service and sends the token", async () => {
  let seen: { url: string; auth: string | null } | null = null;
  const fetchImpl = (async (url: string, init: RequestInit) => {
    seen = { url, auth: new Headers(init.headers).get("authorization") };
    return new Response(JSON.stringify(RAW), { status: 200 });
  }) as unknown as typeof fetch;
  const loaded = await loadOpsReport({ baseUrl: "http://svc/", token: "t", fetchImpl, snapshotPath: "/nope" });
  assert.equal(loaded.origin, "live");
  assert.deepEqual(seen, { url: "http://svc/v1/ops/report?hours=24", auth: "Bearer t" });
});

test("falls back to the snapshot and says why", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "ops-"));
  const file = path.join(dir, "ops_report.json");
  writeFileSync(file, JSON.stringify(RAW));
  const fetchImpl = (async () => new Response("{}", { status: 503 })) as unknown as typeof fetch;
  const loaded = await loadOpsReport({ baseUrl: "http://svc", token: "t", fetchImpl, snapshotPath: file });
  assert.equal(loaded.origin, "snapshot");
  assert.match(loaded.origin === "snapshot" ? loaded.liveError ?? "" : "", /503/);

  const none = await loadOpsReport({ snapshotPath: path.join(dir, "missing.json") });
  assert.equal(none.origin, "none");
});
