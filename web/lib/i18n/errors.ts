"use client";

/**
 * Error sentences in the visitor's language. Route handlers and the AI service
 * answer with a stable `code` and a fallback message (Turkish from the site,
 * English from the service); the browser shows the sentence for the code.
 */

import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, type Locale } from "@/lib/i18n/config";
import { translator, type MessageKey } from "@/lib/i18n/messages";

const KNOWN = new Set([
  "quota_exhausted",
  "daily_limit",
  "provider_unavailable",
  "provider_misconfigured",
  "not_configured",
  "invalid_model_output",
  "timeout",
  "network",
  "unexpected",
  "no_text_layer",
  "unsupported_file_type",
  "file_too_large",
  "empty_file",
  "empty_document",
  "not_a_resume",
  "not_a_job_posting",
  "no_resume",
  "no_job",
  "no_answers",
  "no_session",
]);

function currentLocale(): Locale {
  if (typeof document === "undefined") return DEFAULT_LOCALE;
  const value = document.cookie.match(new RegExp(`(?:^|; )${LOCALE_COOKIE}=([^;]*)`))?.[1];
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

/** The sentence to show for an error body; falls back to its own message. */
export function errorText(body: { code?: unknown; message?: unknown } | null | undefined, fallback?: string): string {
  const t = translator(currentLocale());
  const code = typeof body?.code === "string" ? body.code : "";
  if (KNOWN.has(code)) return t(`err.${code}` as MessageKey);
  const message = typeof body?.message === "string" ? body.message : "";
  // A message from the service is English; in Turkish show the general sentence instead.
  if (message && (currentLocale() === "en" || !/^[A-Z][a-z].* (the|a|an|is|was|could|not) /.test(message))) return message;
  return fallback ?? t("err.unexpected");
}
