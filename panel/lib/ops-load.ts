/**
 * Log analiz raporunu yükler. YALNIZCA sunucu tarafında çalışır.
 *
 * Önce çalışan servise sorar (`OPS_API_URL` + `CVAI_SERVICE_TOKEN`; ikisi de
 * sunucu tarafında, tarayıcıya gitmez). Servis yoksa ya da cevap vermezse
 * depodaki son anlık görüntüyü okur ve sayfa bunu açıkça söyler.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { readOpsReport, type OpsReport } from "./ops-report.ts";

export const OPS_SNAPSHOT_RELATIVE_PATH = "ai-service/eval/results/ops_report.json";

export type OpsLoad =
  | { origin: "live"; report: OpsReport }
  | { origin: "snapshot"; report: OpsReport; liveError: string | null }
  | { origin: "none"; liveError: string | null };

export interface LoadOptions {
  baseUrl?: string | null;
  token?: string | null;
  snapshotPath?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

async function fetchLive(options: LoadOptions): Promise<OpsReport | string> {
  const { baseUrl, token } = options;
  if (!baseUrl || !token) return "Canlı servis yapılandırılmamış (OPS_API_URL, CVAI_SERVICE_TOKEN).";
  try {
    const response = await (options.fetchImpl ?? fetch)(
      `${baseUrl.replace(/\/+$/u, "")}/v1/ops/report?hours=24`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
      },
    );
    if (!response.ok) return `Servis ${response.status} döndürdü.`;
    return readOpsReport(await response.json()) ?? "Servisin cevabı beklenen biçimde değil.";
  } catch {
    return "Servise ulaşılamadı.";
  }
}

function readSnapshot(filePath?: string): OpsReport | null {
  const target = filePath ?? path.join(process.cwd(), "..", "ai-service", "eval", "results", "ops_report.json");
  try {
    return readOpsReport(JSON.parse(readFileSync(/* turbopackIgnore: true */ target, "utf8")));
  } catch {
    return null;
  }
}

export async function loadOpsReport(options: LoadOptions = {}): Promise<OpsLoad> {
  const live = await fetchLive(options);
  if (typeof live !== "string") return { origin: "live", report: live };
  const snapshot = readSnapshot(options.snapshotPath);
  if (snapshot) return { origin: "snapshot", report: snapshot, liveError: live };
  return { origin: "none", liveError: live };
}
