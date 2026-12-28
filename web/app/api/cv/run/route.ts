import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { runAgents } from "@/lib/ai/client";
import { fail } from "@/lib/ats/http";
import { getVersion } from "@/lib/ats/server";
import { validateJobUpload, validateUpload } from "@/lib/resume/upload";
import { getCurrentUser } from "@/lib/supabase/server";

/**
 * The resume-writing modes of plan 2.2, each mapped to fixed capabilities so
 * the browser cannot ask the agents for anything else:
 *
 *   tailor    -> resume_optimization with a posting (C)
 *   improve   -> resume_optimization, posting optional (B, with a resume)
 *   interview -> competency_interview (A, and B before there is a resume)
 *   create    -> resume_creation from answers and confirmed competencies
 *   job       -> job_analysis alone, to lock the posting before tailoring
 */
const MODES = {
  tailor: ["resume_optimization"],
  improve: ["resume_optimization"],
  interview: ["competency_interview"],
  create: ["resume_creation"],
  job: ["job_analysis"],
} as const;

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const Answers = z.array(z.object({ question: z.string().max(500), answer: z.string().min(1).max(4000), kind: z.enum(["fact", "scenario"]) })).max(40);
const Competencies = z.array(z.object({ competency: z.string(), evidence: z.string().min(1).max(500) })).max(5);
const ContactShape = z.object({
  full_name: z.string().max(120).nullable(),
  email: z.string().max(254).nullable(),
  phone: z.string().max(40).nullable(),
  location: z.string().max(120).nullable(),
});

function json<T>(form: FormData, key: string, schema: z.ZodType<T>): T | undefined {
  const raw = form.get(key);
  if (typeof raw !== "string" || !raw) return undefined;
  const parsed = schema.safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data : undefined;
}

async function asFile(value: FormDataEntryValue | null) {
  if (!(value instanceof File) || value.size === 0) return null;
  return { name: value.name, type: value.type, base64: Buffer.from(await value.arrayBuffer()).toString("base64"), size: value.size };
}

// Agent runs take 20–60 s; without this a host such as Vercel stops the function early.
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const form = await request.formData().catch(() => null);
  if (!form) return fail(400, "invalid_request", "Gönderilen veri okunamadı.");
  const mode = String(form.get("mode")) as keyof typeof MODES;
  if (!(mode in MODES)) return fail(400, "invalid_request", "Geçersiz istek.");
  const user = await getCurrentUser();
  const question = String(form.get("question") ?? "").slice(0, 4000).trim() || "CV'mi hazırla.";

  // The resume: a saved version, a parsed structure, a file, or text.
  let resume: Record<string, unknown> | undefined;
  const versionId = form.get("versionId");
  const structured = form.get("resumeStructured");
  const resumeFile = await asFile(form.get("resumeFile"));
  const resumeText = String(form.get("resumeText") ?? "").trim();
  if (typeof versionId === "string" && versionId && user) {
    const version = await getVersion(versionId);
    if (version) resume = { structured: version.structured, text: version.text };
  } else if (typeof structured === "string" && structured) {
    resume = { structured: JSON.parse(structured), text: resumeText || null };
  } else if (resumeFile && IMAGE_TYPES.has(resumeFile.type)) {
    // A photo or screenshot of a resume; the service reads it with the model.
    if (resumeFile.size > 8 * 1024 * 1024) return fail(400, "file_too_large", "Görsel en fazla 8 MB olabilir.");
    const extension = resumeFile.type.split("/")[1].replace("jpeg", "jpg");
    resume = { filename: `cv.${extension}`, content_base64: resumeFile.base64 };
  } else if (resumeFile) {
    const checked = validateUpload(resumeFile);
    if (!checked.ok) return fail(400, checked.code, checked.message);
    resume = { filename: checked.safeName, content_base64: resumeFile.base64 };
  } else if (resumeText) {
    resume = { text: resumeText };
  }

  // The posting: a simulated one, an image, a file, or text.
  let job: Record<string, unknown> | undefined;
  const jobId = form.get("jobId");
  const jobFile = await asFile(form.get("jobFile"));
  const jobText = String(form.get("jobText") ?? "").trim();
  const jobStructured = form.get("jobStructured");
  if (typeof jobStructured === "string" && jobStructured) job = { structured: JSON.parse(jobStructured) };
  else if (typeof jobId === "string" && jobId) job = { job_id: jobId };
  else if (jobFile && IMAGE_TYPES.has(jobFile.type)) {
    if (jobFile.size > 8 * 1024 * 1024) return fail(400, "file_too_large", "Görsel en fazla 8 MB olabilir.");
    job = { image_type: jobFile.type, content_base64: jobFile.base64 };
  } else if (jobFile) {
    const checked = validateJobUpload(jobFile);
    if (!checked.ok) return fail(400, checked.code, checked.message);
    job = { filename: checked.safeName, content_base64: jobFile.base64 };
  } else if (jobText) job = { text: jobText };

  if ((mode === "tailor" || mode === "improve") && !resume) return fail(400, "no_resume", "Önce CV'ni ekle.");
  if ((mode === "tailor" || mode === "job") && !job) return fail(400, "no_job", "Önce ilanı ekle.");

  const answers = json(form, "answers", Answers) ?? [];
  if ((mode === "interview" || mode === "create") && !answers.length) {
    return fail(400, "no_answers", "Önce birkaç soruyu cevapla.");
  }
  const contact = json(form, "contact", ContactShape);
  const threadId = form.get("threadId");

  const result = await runAgents({
    question,
    user_id: user?.id ?? null,
    thread_id: typeof threadId === "string" && threadId ? threadId : null,
    resume,
    job,
    interview_answers: answers,
    confirmed_competencies: json(form, "competencies", Competencies) ?? [],
    contact: contact ?? undefined,
    capabilities: [...MODES[mode]],
  });
  if (!result.ok) return fail(502, result.code, result.message);

  const wanted = MODES[mode][0];
  const outcome = result.outcomes[wanted];
  if (outcome?.status !== "ok") {
    const blocker = Object.entries(result.outcomes).find(([, o]) => o.status === "failed" || o.status === "empty");
    const code = blocker?.[1].code ?? outcome?.code ?? "failed";
    const message =
      code === "not_a_resume"
        ? "Bu belge bir CV'ye benzemiyor."
        : code === "not_a_job_posting"
          ? "Bu bir iş ilanına benzemiyor."
          : (blocker?.[1].message ?? outcome?.message ?? "Bu adım tamamlanamadı.");
    return fail(422, code, message);
  }

  return NextResponse.json({
    ok: true,
    runId: result.run_id,
    threadId: result.thread_id,
    written: result.outputs.resume_optimization ?? result.outputs.resume_creation ?? null,
    interview: result.outputs.competency_interview ?? null,
    job: result.outputs.job_analysis ?? null,
    resume: result.outputs.resume_analysis ?? null,
    steps: result.steps.length,
  });
}
