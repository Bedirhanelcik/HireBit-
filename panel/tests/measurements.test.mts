/** Ölçüm özetinin testleri. Ağ veya model yok. */

import assert from "node:assert/strict";
import { test } from "node:test";

import { meanStd, pct, summarizeMeasurements, MEASURE_IDS } from "../lib/measurements.ts";

test("every measure gets a card, missing files say so", () => {
  const cards = summarizeMeasurements({});
  assert.equal(cards.length, MEASURE_IDS.length);
  assert.ok(cards.every((c) => c.status === "missing" && c.rows.length === 0));
});

test("formats rates and summaries without inventing numbers", () => {
  assert.equal(pct(0.8125), "%81.3");
  assert.equal(pct(null), "—");
  assert.equal(meanStd({ n: 5, mean: 3, std: 1.58 }), "3.0 ± 1.6 (n=5)");
  assert.equal(meanStd({ n: 0, mean: null, std: null }), "—");
});

test("validity waits for human labels", () => {
  const [card] = summarizeMeasurements({
    ats_validity: {
      status: "awaiting_labels",
      pairs: 60,
      labelled_pairs: 0,
      vs_design_fit: { rho: 0.92, n: 60, status: "ok" },
      vs_human_mean: { status: "awaiting_labels", n: 0 },
    },
  });
  assert.equal(card.status, "awaiting");
  assert.deepEqual(
    card.rows.find((r) => r.label.startsWith("İnsan")),
    { label: "İnsan puanıyla Spearman ρ", value: "Etiket bekleniyor" },
  );
});

test("quota exhaustion is shown, not hidden", () => {
  const card = summarizeMeasurements({ router: { status: "quota_exhausted", answered: 12, requests: 50 } }).find(
    (c) => c.id === "router",
  )!;
  assert.equal(card.status, "quota");
  assert.match(card.note ?? "", /kota/);
  assert.ok(card.rows.some((r) => r.value === "12/50"));
});

test("the shipped results, when present, parse", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const dir = new URL("../../ai-service/eval/results/", import.meta.url);
  let files: string[] = [];
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  } catch {
    return;
  }
  const results = Object.fromEntries(
    files.map((f) => [f.replace(/\.json$/, ""), JSON.parse(readFileSync(new URL(f, dir), "utf8"))]),
  );
  for (const card of summarizeMeasurements(results)) {
    if (card.status !== "missing") assert.ok(card.rows.length > 0, card.id);
  }
});
