"use client";

/** Calls /api/cv/run from the browser. */

import type { InterviewResult, WrittenResume } from "@/lib/cv/types";
import { errorText } from "@/lib/i18n/errors";

export interface CvRunResult {
  ok: true;
  runId: string;
  threadId: string;
  written: WrittenResume | null;
  interview: InterviewResult | null;
  job: { title: string; company: string | null; required_skills: string[]; preferred_skills: string[] } | null;
}

export async function runCv(
  fields: Record<string, string | Blob | null | undefined>,
): Promise<CvRunResult | { ok: false; message: string; code?: string }> {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) if (value !== null && value !== undefined && value !== "") form.append(key, value);
  try {
    const response = await fetch("/api/cv/run", { method: "POST", body: form });
    const body = await response.json();
    return body.ok ? body : { ...body, message: errorText(body) };
  } catch {
    return { ok: false, message: errorText({ code: "network" }) };
  }
}
