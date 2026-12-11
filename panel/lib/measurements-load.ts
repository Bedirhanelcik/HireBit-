/**
 * `ai-service/eval/results/*.json` dosyalarını okur. Yalnızca sunucu tarafında.
 * Panel servisle aynı depodan çalışmıyorsa dosyalar bulunmaz ve kartlar
 * "henüz koşulmadı" der.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { MEASURE_IDS, summarizeMeasurements, type MeasureCard } from "@/lib/measurements";

export const MEASUREMENTS_RELATIVE_DIR = "ai-service/eval/results";

export function loadMeasurements(directory?: string): MeasureCard[] {
  const base = directory ?? path.join(process.cwd(), "..", "ai-service", "eval", "results");
  const results: Record<string, unknown> = {};
  for (const id of MEASURE_IDS) {
    try {
      results[id] = JSON.parse(readFileSync(/* turbopackIgnore: true */ path.join(base, `${id}.json`), "utf8"));
    } catch {
      results[id] = null;
    }
  }
  return summarizeMeasurements(results);
}
