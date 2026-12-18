import { NextResponse, type NextRequest } from "next/server";

import { runAgents } from "@/lib/ai/client";
import { fail } from "@/lib/ats/http";
import { getVersion } from "@/lib/ats/server";
import type { RankedJob, ResumeAnalysis } from "@/lib/ats/types";
import { validateUpload } from "@/lib/resume/upload";
import { getCurrentUser } from "@/lib/supabase/server";

/**
 * Read a resume and rank every simulated posting against it, in one agent
 * run (resume_analysis, then job_search). A saved resume is sent as its
 * stored structure, so it is not read by the model again.
 */
// Agent runs take 20–60 s; without this a host such as Vercel stops the function early.
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const user = await getCurrentUser();
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "invalid_request", "Gönderilen dosya okunamadı.");
  }

  const versionId = form.get("versionId");
  const threadId = typeof form.get("threadId") === "string" ? (form.get("threadId") as string) : null;
  let resume: Record<string, unknown>;
  let fileName: string | null = null;

  if (typeof versionId === "string" && versionId) {
    const version = user ? await getVersion(versionId) : null;
    if (!version) return fail(404, "not_found", "Bu CV bulunamadı.");
    resume = { structured: version.structured, text: version.text };
  } else {
    const file = form.get("file");
    const checked = validateUpload(file instanceof File ? file : null);
    if (!checked.ok) return fail(400, checked.code, checked.message);
    const upload = file as File;
    fileName = upload.name;
    resume = {
      filename: checked.safeName,
      content_base64: Buffer.from(await upload.arrayBuffer()).toString("base64"),
    };
  }

  const result = await runAgents({
    question: "CV'mi mevcut ilanlarla eşleştir.",
    user_id: user?.id ?? null,
    thread_id: threadId,
    resume,
    capabilities: ["resume_analysis", "job_search"],
  });
  if (!result.ok) return fail(502, result.code, result.message);

  const analysisOutcome = result.outcomes.resume_analysis;
  if (analysisOutcome?.status !== "ok") {
    const message =
      analysisOutcome?.code === "not_a_resume"
        ? "Bu belge bir CV'ye benzemiyor. Başka bir dosya dener misin?"
        : (analysisOutcome?.message ?? "CV okunamadı.");
    return fail(422, analysisOutcome?.code ?? "unreadable", message);
  }

  const analysis = result.outputs.resume_analysis as ResumeAnalysis;
  const search = result.outputs.job_search as { jobs: RankedJob[] } | undefined;
  const jobs = (search?.jobs ?? []).filter((job) => job.match);
  return NextResponse.json({
    ok: true,
    runId: result.run_id,
    threadId: result.thread_id,
    fileName,
    analysis: {
      structured: analysis.structured,
      text: analysis.text,
      pageCount: analysis.page_count ?? null,
      quality: analysis.ats.score,
    },
    jobs: jobs.sort((a, b) => b.match.score - a.match.score),
  });
}
