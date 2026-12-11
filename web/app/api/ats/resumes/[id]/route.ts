import { NextResponse, type NextRequest } from "next/server";

import { fail, NO_SESSION } from "@/lib/ats/http";
import { RESUME_BUCKET } from "@/lib/ats/server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

/**
 * Delete means delete (plan 4.4): the stored file and the row. Applications
 * made with it stay, without the link, so the simulation history survives.
 */
export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return fail(401, "no_session", NO_SESSION);
  const supabase = await createClient();
  const { data: resume } = await supabase
    .from("resumes")
    .select("id, storage_path")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!resume) return fail(404, "not_found", "Bu CV bulunamadı.");
  if (resume.storage_path) await supabase.storage.from(RESUME_BUCKET).remove([resume.storage_path]);
  const { error } = await supabase.from("resumes").delete().eq("id", id).eq("user_id", user.id);
  if (error) return fail(500, "not_deleted", "CV silinemedi.");
  return NextResponse.json({ ok: true });
}
