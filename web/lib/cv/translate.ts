"use client";

/**
 * Translating a resume's sentences into another language. Headings and dates
 * are switched by code; the sentences need the Writer, so this runs only when
 * the visitor presses the button, and the Critic checks the result as usual.
 */

import { draftToStructured, draftToText } from "@/lib/cv/draft";
import { withoutPhoto } from "@/lib/cv/photo";
import { runCv } from "@/lib/cv/run";
import { RESUME_LANGUAGES } from "@/lib/cv/templates";
import type { Contact, WrittenResume } from "@/lib/cv/types";

export async function translateResume(
  written: WrittenResume,
  contact: Contact,
  code: string,
  threadId: string | null,
): Promise<{ ok: true; written: WrittenResume; threadId: string } | { ok: false; message: string }> {
  const name = RESUME_LANGUAGES.find((l) => l.code === code)?.name ?? code;
  const merged = withoutPhoto({ ...written.contact, ...contact });
  const result = await runCv({
    mode: "improve",
    question:
      `Translate every line of this resume into ${name} (${code}). ` +
      "Change nothing else: keep every fact, name, number, section and order.",
    threadId,
    resumeStructured: JSON.stringify(draftToStructured(written.resume, merged)),
    resumeText: draftToText(written.resume, merged),
  });
  if (!result.ok) return { ok: false, message: result.message };
  if (!result.written) return { ok: false, message: "" };
  return { ok: true, written: { ...result.written, contact: written.contact }, threadId: result.threadId };
}
