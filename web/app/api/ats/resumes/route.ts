import { NextResponse, type NextRequest } from "next/server";

import { fail, NO_SESSION } from "@/lib/ats/http";
import { RESUME_BUCKET } from "@/lib/ats/server";
import { countWords } from "@/lib/ats/chatbot-rules";
import { contactSchema, saveProfile } from "@/lib/identity/profile";
import { buildStoragePath, validateUpload } from "@/lib/resume/upload";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

/**
 * Save a resume the visitor matched: the file in private storage, and the
 * parsed structure as its first version. Done with their own session, so RLS
 * applies to every write.
 */
export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return fail(401, "no_session", NO_SESSION);
  const form = await request.formData().catch(() => null);
  if (!form) return fail(400, "invalid_request", "Gönderilen veri okunamadı.");

  let structured: Record<string, unknown>;
  try {
    structured = JSON.parse(String(form.get("structured") ?? "{}"));
  } catch {
    return fail(400, "invalid_request", "CV yapısı okunamadı.");
  }
  const text = String(form.get("text") ?? "");
  const pageCount = Number(form.get("pageCount")) || null;
  const title = String(form.get("title") ?? "CV'm").slice(0, 120) || "CV'm";

  if (form.get("consent") === "true") {
    const contact = contactSchema.safeParse(JSON.parse(String(form.get("contact") ?? "{}")));
    if (contact.success) await saveProfile(contact.data, true);
  }

  const supabase = await createClient();
  let storagePath: string | null = null;
  let fileName: string | null = null;
  const file = form.get("file");
  if (file instanceof File && file.size > 0) {
    const checked = validateUpload(file);
    if (!checked.ok) return fail(400, checked.code, checked.message);
    storagePath = buildStoragePath(user.id, checked.safeName);
    fileName = file.name.slice(0, 255);
    const { error } = await supabase.storage
      .from(RESUME_BUCKET)
      .upload(storagePath, file, { contentType: file.type || undefined, upsert: false });
    if (error) storagePath = null; // the structure is still worth keeping
  }

  const { data: resume, error } = await supabase
    .from("resumes")
    .insert({ user_id: user.id, title, source: "uploaded", source_file_name: fileName, storage_path: storagePath })
    .select("id")
    .single();
  if (error || !resume) return fail(500, "not_saved", "CV kaydedilemedi.");

  const { data: version, error: versionError } = await supabase
    .from("resume_versions")
    .insert({
      resume_id: resume.id,
      version_no: 1,
      origin: "upload",
      extracted_text: text,
      structured: structured as never,
      page_count: pageCount,
      word_count: countWords(text),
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
