/**
 * Log analiz ajanının raporu: tipler ve savunmacı okuma.
 *
 * Rapor iki yerden gelebilir: çalışan servisin `/v1/ops/report` ucundan (canlı)
 * ya da `ai-service/eval/results/ops_report.json` dosyasından (anlık görüntü).
 * Her alan ayrı ayrı doğrulanır; beklenmeyen bir alan sayfayı düşürmez, o alan
 * boş görünür. Hiçbir sayı burada üretilmez.
 */

export type OpsState = "healthy" | "degraded" | "down";
export type Severity = "critical" | "warning" | "info";

export interface OpsCheck {
  name: string;
  status: string;
  detail: string;
  latencyMs: number | null;
}

export interface OpsFinding {
  id: string;
  severity: Severity;
  title: string;
  evidence: string;
  cause: string;
  action: string;
  remedy: string | null;
}

export interface OpsAction {
  id: string;
  kind: string;
  description: string;
  appliedAt: string;
  status: string;
  automatic: boolean;
  verdict: string | null;
  before: number | null;
  after: number | null;
}

export interface OpsAgent {
  agent: string;
  steps: number;
  failed: number;
  retries: number;
  p50: number | null;
  p95: number | null;
}

export interface OpsEvent {
  ts: string;
  level: string;
  logger: string;
  message: string;
}

export interface OpsReport {
  generatedAt: string;
  windowHours: number;
  source: string;
  state: OpsState;
  summary: { text: string; rootCause: string | null; priorities: string[]; source: string };
  checks: OpsCheck[];
  findings: OpsFinding[];
  actions: OpsAction[];
  stats: {
    runs: number;
    errorRate: number;
    p50: number | null;
    p95: number | null;
    llmCallsPerRun: number;
    retries: number;
    errorsByCode: { code: string; label: string; count: number }[];
    /** Kullanıcının gönderdiğinden kaynaklanan sonuçlar; hata oranına girmez. */
    inputIssues: { code: string; label: string; count: number }[];
    agents: OpsAgent[];
    hourly: { hour: string; runs: number; errors: number }[];
  };
  quality: {
    writerRuns: number;
    criticCatchShare: number;
    meanWritingGain: number | null;
    routerFallbackShare: number;
    emptyStepShare: number;
  };
  events: OpsEvent[];
  economyMode: boolean;
}

type Json = Record<string, unknown>;

function obj(value: unknown): Json {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : {};
}
function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}
function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}
function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

const STATES: OpsState[] = ["healthy", "degraded", "down"];
const SEVERITIES: Severity[] = ["critical", "warning", "info"];

export function readOpsReport(raw: unknown): OpsReport | null {
  const r = obj(raw);
  const state = str(r.state) as OpsState;
  if (!STATES.includes(state)) return null;
  const stats = obj(r.stats);
  const quality = obj(r.quality);
  const summary = obj(r.summary);

  return {
    generatedAt: str(r.generated_at),
    windowHours: num(r.window_hours) ?? 0,
    source: str(r.source, "?"),
    state,
    summary: {
      text: str(summary.text),
      rootCause: typeof summary.root_cause === "string" ? summary.root_cause : null,
      priorities: arr(summary.priorities).filter((p): p is string => typeof p === "string"),
      source: str(summary.source, "rules"),
    },
    checks: arr(r.checks).map((c) => {
      const o = obj(c);
      return { name: str(o.name), status: str(o.status), detail: str(o.detail), latencyMs: num(o.latency_ms) };
    }),
    findings: arr(r.findings)
      .map((f) => obj(f))
      .filter((f) => SEVERITIES.includes(str(f.severity) as Severity))
      .map((f) => ({
        id: str(f.id),
        severity: str(f.severity) as Severity,
        title: str(f.title),
        evidence: str(f.evidence),
        cause: str(f.cause),
        action: str(f.action),
        remedy: typeof f.remedy === "string" ? f.remedy : null,
      })),
    actions: arr(r.actions).map((a) => {
      const o = obj(a);
      const v = obj(o.verification);
      return {
        id: str(o.id),
        kind: str(o.kind),
        description: str(o.description),
        appliedAt: str(o.applied_at),
        status: str(o.status),
        automatic: o.automatic !== false,
        verdict: typeof v.verdict === "string" ? v.verdict : null,
        before: num(v.error_rate_before),
        after: num(v.error_rate_after),
      };
    }),
    stats: {
      runs: num(stats.runs) ?? 0,
      errorRate: num(stats.error_rate) ?? 0,
      p50: num(stats.p50_ms),
      p95: num(stats.p95_ms),
      llmCallsPerRun: num(stats.llm_calls_per_run) ?? 0,
      retries: num(stats.retries) ?? 0,
      errorsByCode: arr(stats.errors_by_code).map((e) => {
        const o = obj(e);
        return { code: str(o.code), label: str(o.label, str(o.code)), count: num(o.count) ?? 0 };
      }),
      inputIssues: arr(stats.input_issues).map((e) => {
        const o = obj(e);
        return { code: str(o.code), label: str(o.label, str(o.code)), count: num(o.count) ?? 0 };
      }),
      agents: arr(stats.agents).map((a) => {
        const o = obj(a);
        return {
          agent: str(o.agent),
          steps: num(o.steps) ?? 0,
          failed: num(o.failed) ?? 0,
          retries: num(o.retries) ?? 0,
          p50: num(o.p50_ms),
          p95: num(o.p95_ms),
        };
      }),
      hourly: arr(stats.hourly).map((h) => {
        const o = obj(h);
        return { hour: str(o.hour), runs: num(o.runs) ?? 0, errors: num(o.errors) ?? 0 };
      }),
    },
    quality: {
      writerRuns: num(quality.writer_runs) ?? 0,
      criticCatchShare: num(quality.critic_catch_share) ?? 0,
      meanWritingGain: num(quality.mean_writing_gain),
      routerFallbackShare: num(quality.router_fallback_share) ?? 0,
      emptyStepShare: num(quality.empty_step_share) ?? 0,
    },
    events: arr(r.events).map((e) => {
      const o = obj(e);
      return { ts: str(o.ts), level: str(o.level), logger: str(o.logger), message: str(o.message) };
    }),
    economyMode: r.economy_mode === true,
  };
}

export const STATE_LABELS: Record<OpsState, string> = {
  healthy: "Sağlıklı",
  degraded: "Sorunlu",
  down: "Kritik",
};

export const SEVERITY_LABELS: Record<Severity, string> = {
  critical: "Kritik",
  warning: "Uyarı",
  info: "Bilgi",
};

export const CHECK_LABELS: Record<string, string> = {
  internet: "İnternet",
  gemini: "Gemini",
  database: "Veritabanı",
  log_file: "Log dosyası",
};

export const VERDICT_LABELS: Record<string, string> = {
  effective: "İşe yaradı",
  not_effective: "İşe yaramadı",
  waiting: "Ölçülüyor",
};

/** Yüzde, tek ondalık. */
export function percent(value: number | null): string {
  return value === null ? "—" : `%${Math.round(value * 1000) / 10}`;
}

/** Milisaniyeyi okunur süreye çevirir. */
export function duration(ms: number | null): string {
  if (ms === null) return "—";
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} sn` : `${ms} ms`;
}
