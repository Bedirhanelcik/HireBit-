/**
 * Database side of the simulation. Every query runs with the visitor's own
 * (anonymous) session, so RLS decides what they can read and change.
 */

import type { ApplicationBreakdown, ApplicationSummary, SavedResume, StructuredResume } from "@/lib/ats/types";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

export const RESUME_BUCKET = "resumes";

export async function listSavedResumes(): Promise<SavedResume[]> {
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("resumes")
    .select("id, title, created_at, current_version_id, source")
    .eq("user_id", user.id)
    .eq("is_archived", false)
    .order("created_at", { ascending: false })
    .limit(20);
  return (data ?? []).map((row) => ({
    id: row.id,
    title: row.title,
    createdAt: row.created_at,
    versionId: row.current_version_id,
    source: row.source as SavedResume["source"],
  }));
}

export async function listApplications(): Promise<ApplicationSummary[]> {
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("applications")
    .select("id, job_id, ats_score, created_at, advisor_comment, breakdown, jobs(title, companies(name))")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(30);
  return (data ?? []).map((row) => {
    const job = row.jobs as unknown as { title: string; companies: { name: string } | null } | null;
    return {
      id: row.id,
      jobId: row.job_id,
      title: job?.title ?? "İlan",
      company: job?.companies?.name ?? "",
      score: row.ats_score,
      createdAt: row.created_at,
      advisorComment: row.advisor_comment,
      breakdown: (row.breakdown ?? {}) as ApplicationBreakdown,
    };
  });
}

export async function getVersion(
  versionId: string,
): Promise<{ structured: StructuredResume; text: string; pageCount: number | null; resumeId: string } | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("resume_versions")
    .select("structured, extracted_text, page_count, resume_id")
    .eq("id", versionId)
    .maybeSingle();
  if (!data) return null;
  return {
    structured: data.structured as unknown as StructuredResume,
    text: data.extracted_text,
    pageCount: data.page_count,
    resumeId: data.resume_id,
  };
}
