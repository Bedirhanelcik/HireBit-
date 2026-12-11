import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { fail, NO_SESSION } from "@/lib/ats/http";
import { countWords } from "@/lib/ats/chatbot-rules";
import { draftToStructured, draftToText } from "@/lib/cv/draft";
import type { DraftResume } from "@/lib/cv/types";
import { contactFromResume, saveProfile } from "@/lib/identity/profile";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

const Body = z.object({
  draft: z.record(z.string(), z.unknown()),
  contact: z.object({
    full_name: z.string().max(120).nullable(),
    email: z.string().max(254).nullable(),
    phone: z.string().max(40).nullable(),
    location: z.string().max(120).nullable(),
  }),
  source: z.enum(["created", "uploaded", "tailored"]),
  title: z.string().min(1).max(120),
  targetJobId: z.string().uuid().nullable().optional(),
  consent: z.boolean().optional(),
});

const ORIGIN = { created: "created", uploaded: "optimization", tailored: "tailored" } as const;

/** Store a written resume as a new resume with its first version. */
export async function POST(request: NextRequest) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_request", "Geçersiz kayıt.");
  const user = await getCurrentUser();
  if (!user) return fail(401, "no_session", NO_SESSION);
  const body = parsed.data;
  const draft = body.draft as unknown as DraftResume;

  if (body.consent) await saveProfile(contactFromResume(body.contact), true);

  const supabase = await createClient();
  const { data: resume, error } = await supabase
    .from("resumes")
    .insert({ user_id: user.id, title: body.title, source: body.source })
    .select("id")
    .single();
  if (error || !resume) return fail(500, "not_saved", "CV kaydedilemedi.");

  const text = draftToText(draft, body.contact);
  const { data: version, error: versionError } = await supabase
    .from("resume_versions")
    .insert({
      resume_id: resume.id,
      version_no: 1,
      origin: ORIGIN[body.source],
      target_job_id: body.targetJobId ?? null,
      extracted_text: text,
      structured: draftToStructured(draft, body.contact) as never,
      word_count: countWords(text),
      page_count: 1,
    })
    .select("id")
    .single();
  if (versionError || !version) {
    await supabase.from("resumes").delete().eq("id", resume.id);
    return fail(500, "not_saved", "CV kaydedilemedi.");
  }
  await supabase.from("resumes").update({ current_version_id: version.id }).eq("id", resume.id);
  return NextResponse.json({ ok: true, resumeId: resume.id, versionId: version.id });
}
