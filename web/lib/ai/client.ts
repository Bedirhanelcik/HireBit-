/**
 * Client for the FastAPI AI service. SERVER ONLY.
 *
 * The browser never sees `AI_SERVICE_URL` or `AI_SERVICE_TOKEN`, never learns
 * where the service lives, and cannot call it. Every request from a page goes
 * through a route handler that verifies the session first and then calls this.
 *
 * Nothing here throws. Every outcome is a discriminated union, so a caller
 * cannot forget to handle quota exhaustion or an unreadable document, and the
 * UI always has a specific sentence to show instead of "something went wrong".
 */

import { createHash } from "node:crypto";
import { headers } from "next/headers";

import { aiServiceConfigured, serverEnv } from "@/lib/env";
import { getLocale } from "@/lib/i18n/server";
import { getCurrentUser } from "@/lib/supabase/server";

/** Mirrors the error codes the service is documented to return. */
export const AI_ERROR_CODES = [
  "not_configured",
  "unauthorized",
  "quota_exhausted",
  "daily_limit",
  "provider_unavailable",
  "provider_misconfigured",
  "invalid_model_output",
  "document_rejected",
  "invalid_request",
  "timeout",
  "network",
  "unexpected",
] as const;

export type AiErrorCode = (typeof AI_ERROR_CODES)[number];

export interface AiFailure {
  ok: false;
  code: AiErrorCode;
  /** Safe to render. Never contains provider internals. */
  message: string;
  /** Extraction codes such as `no_text_layer`, when the document was the problem. */
  documentCode?: string;
  retryAfterSeconds?: number;
}

export type AiResult<T> = ({ ok: true } & T) | AiFailure;

export interface AtsFactor {
  key: string;
  label: string;
  weight: number;
  raw_score: number;
  weighted_points: number;
  detail: string;
}

export interface AgentStepPayload {
  seq: number;
  agent: string;
  action: string;
  status: string;
  capability: string | null;
  tool: string | null;
  detail: string | null;
  duration_ms: number | null;
}

export interface ResumeAnalysisPayload {
  is_resume: boolean;
  reason: string | null;
  detected_kind: string | null;
  extracted_text: string | null;
  page_count: number | null;
  word_count: number | null;
  structured: Record<string, unknown> | null;
  ats: { score: number; scoring_version: string; factors: AtsFactor[] } | null;
  narrative: {
    strengths: string[];
    weaknesses: string[];
    recommendations: string[];
    missing_keywords: string[];
  } | null;
  steps: AgentStepPayload[];
  usage: {
    llm_call_count: number;
    input_tokens: number;
    output_tokens: number;
    retry_count: number;
    models: string[];
  };
}

const USER_MESSAGES: Record<AiErrorCode, string> = {
  not_configured: "AI analizi bu kurulumda henüz ayarlanmamış.",
  unauthorized: "Analiz servisi bu isteği reddetti.",
  quota_exhausted:
    "AI servisi şimdilik kullanım sınırına ulaştı. Ücretsiz katmanda bu olabilir; birazdan tekrar dene.",
  daily_limit: "Bugünkü yapay zekâ kullanım hakkın doldu. Yarın tekrar deneyebilirsin.",
  provider_unavailable: "AI servisine şu an ulaşılamıyor. Tekrar denemek genelde işe yarar.",
  provider_misconfigured: "AI servisi doğru ayarlanmamış.",
  invalid_model_output: "Analiz beklenmedik bir biçimde döndü. Tekrar denemek genelde işe yarar.",
  document_rejected: "Bu belge analiz edilemedi.",
  invalid_request: "Bu istek geçerli değil.",
  timeout: "Analiz çok uzun sürdü ve durduruldu.",
  network: "Analiz servisine ulaşılamadı.",
  unexpected: "Analiz sırasında bir şeyler ters gitti.",
};

/** Maps the service's `detail.code` onto our closed set. */
function mapCode(status: number, body: unknown): { code: AiErrorCode; serviceMessage?: string } {
  const detail = (body as { detail?: { code?: unknown; message?: unknown } } | null)?.detail;
  const raw = typeof detail?.code === "string" ? detail.code : null;
  const serviceMessage = typeof detail?.message === "string" ? detail.message : undefined;

  if (raw) {
    // Extraction codes are the document's fault, not the system's, and their
    // messages are written for the user — so they are passed through.
    const documentCodes = [
      "empty_file",
      "file_too_large",
      "unsupported_file_type",
      "too_many_pages",
      "no_text_layer",
      "unreadable_pdf",
      "unreadable_docx",
      "legacy_doc_format",
      "encrypted_pdf",
      "unreadable_text",
    ];
    if (documentCodes.includes(raw)) return { code: "document_rejected", serviceMessage };

    if ((AI_ERROR_CODES as readonly string[]).includes(raw)) {
      return { code: raw as AiErrorCode, serviceMessage };
    }
    // Only a public deployment sets these limits; see ai-service `api/limits.py`.
    if (raw === "visitor_limit" || raw === "daily_limit") return { code: "daily_limit", serviceMessage };
    if (raw === "service_unconfigured") return { code: "not_configured", serviceMessage };
    if (raw === "invalid_encoding") return { code: "invalid_request", serviceMessage };
  }

  if (status === 429) return { code: "quota_exhausted", serviceMessage };
  if (status === 401) return { code: "unauthorized", serviceMessage };
  if (status === 503) return { code: "provider_unavailable", serviceMessage };
  if (status === 400 || status === 422) return { code: "invalid_request", serviceMessage };
  return { code: "unexpected", serviceMessage };
}

function failure(status: number, body: unknown, headers?: Headers): AiFailure {
  const { code, serviceMessage } = mapCode(status, body);
  const detail = (body as { detail?: { code?: unknown } } | null)?.detail;
  const rawCode = typeof detail?.code === "string" ? detail.code : undefined;

  const retryAfterHeader = headers?.get("retry-after");
  const retryAfter = retryAfterHeader ? Number.parseInt(retryAfterHeader, 10) : NaN;

  return {
    ok: false,
    code,
    // A document rejection carries advice the user can act on ("export a text
    // version"), so it is shown verbatim. Everything else uses our own copy:
    // the service's internal wording is not written for end users.
    message: code === "document_rejected" && serviceMessage ? serviceMessage : USER_MESSAGES[code],
    documentCode: code === "document_rejected" ? rawCode : undefined,
    retryAfterSeconds: Number.isFinite(retryAfter) ? retryAfter : undefined,
  };
}

/**
 * Who is asking, for the service's daily limits on a public deployment: the
 * anonymous session id, or the address when there is none. Hashed here, so the
 * service never receives either one in the clear.
 */
async function visitorKey(): Promise<string> {
  const user = await getCurrentUser().catch(() => null);
  const address = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim();
  const raw = user?.id ?? address ?? "anonymous";
  return createHash("sha256").update(raw).digest("hex").slice(0, 32);
}

async function post<T>(path: string, payload: unknown): Promise<AiResult<T>> {
  if (!aiServiceConfigured()) {
    return { ok: false, code: "not_configured", message: USER_MESSAGES.not_configured };
  }

  const env = serverEnv();

  let response: Response;
  try {
    response = await fetch(`${env.AI_SERVICE_URL.replace(/\/+$/, "")}${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        authorization: `Bearer ${env.AI_SERVICE_TOKEN}`,
        "x-hirebit-visitor": await visitorKey(),
      },
      body: JSON.stringify(payload),
      // An agent run makes several model calls, so the ceiling is generous but
      // never absent: an unbounded request would hold a server worker forever.
      signal: AbortSignal.timeout(env.AI_SERVICE_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (error) {
    const name = (error as { name?: string } | null)?.name;
    if (name === "TimeoutError" || name === "AbortError") {
      return { ok: false, code: "timeout", message: USER_MESSAGES.timeout };
    }
    return { ok: false, code: "network", message: USER_MESSAGES.network };
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) return failure(response.status, body, response.headers);
  return { ok: true, ...(body as T) };
}

/**
 * Analyse a resume: extract, classify, parse, score, explain.
 *
 * `is_resume: false` arrives as a SUCCESS with a reason, not a failure — the
 * document was read and judged, which is an answer rather than an error.
 */
export async function analyzeResume(input: {
  filename?: string;
  contentBase64?: string;
  text?: string;
  jobSkills?: string[];
}): Promise<AiResult<ResumeAnalysisPayload>> {
  return post<ResumeAnalysisPayload>("/v1/resume/analyze", {
    filename: input.filename,
    content_base64: input.contentBase64,
    text: input.text,
    job_skills: input.jobSkills ?? [],
  });
}

export interface RunPayload {
  run_id: string;
  thread_id: string;
  status: "succeeded" | "partial" | "failed";
  outputs: Record<string, unknown>;
  outcomes: Record<string, { status: string; code: string | null; message: string | null }>;
  steps: Record<string, unknown>[];
  usage: Record<string, unknown>;
}

/**
 * One request to the agent team (POST /v1/run). `capabilities` skips the
 * router when the button pressed already says what is wanted.
 */
export async function runAgents(payload: {
  question: string;
  user_id?: string | null;
  thread_id?: string | null;
  resume?: Record<string, unknown>;
  job?: Record<string, unknown>;
  interview_answers?: { question: string; answer: string; kind: string }[];
  confirmed_competencies?: { competency: string; evidence: string }[];
  contact?: Record<string, string | null>;
  capabilities?: string[];
  language?: "tr" | "en";
}): Promise<AiResult<RunPayload>> {
  // The agents answer in the visitor's site language unless a caller says otherwise.
  return post<RunPayload>("/v1/run", { ...payload, language: payload.language ?? (await getLocale()) });
}
