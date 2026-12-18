import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { runAgents } from "@/lib/ai/client";
import { fail } from "@/lib/ats/http";
import { getLocale } from "@/lib/i18n/server";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

const Body = z.object({
  jobId: z.string().uuid(),
  structured: z.record(z.string(), z.unknown()),
  text: z.string().max(200_000).nullable().optional(),
  threadId: z.string().max(128).nullable().optional(),
  applicationId: z.string().uuid().nullable().optional(),
});

const QUESTION = {
  tr: "Bu ilana başvurdum. Sonucumu kısaca yorumla ve ne yapmam gerektiğini söyle.",
  en: "I applied to this post. Briefly comment on my result and tell me what to do next.",
} as const;

/**
 * The Advisor's short comment on one application. The score is not asked
 * of the model: it is recomputed by code from the stored resume structure.
 */
// Agent runs take 20–60 s; without this a host such as Vercel stops the function early.
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_request", "Geçersiz istek.");
  const { jobId, structured, text, threadId, applicationId } = parsed.data;
  const [user, language] = await Promise.all([getCurrentUser(), getLocale()]);

  const result = await runAgents({
    // The question is in the site language too: the model tends to answer in the question's language.
    question: QUESTION[language],
    language,
    user_id: user?.id ?? null,
    thread_id: threadId ?? null,
    resume: { structured, text: text ?? null },
    job: { job_id: jobId },
    capabilities: ["career_recommendation"],
  });
  if (!result.ok) return fail(502, result.code, result.message);
  const advice = result.outputs.career_recommendation as
    | { summary: string; next_steps: string[]; skills_to_learn: string[]; verdict: string | null }
    | undefined;
  if (!advice) {
    return fail(502, "no_advice", result.outcomes.career_recommendation?.message ?? "Yorum yazılamadı.");
  }

  if (user && applicationId && advice.summary) {
    const supabase = await createClient();
    await supabase
      .from("applications")
      .update({ advisor_comment: advice.summary.slice(0, 4000) })
      .eq("id", applicationId)
      .eq("user_id", user.id);
  }
  return NextResponse.json({ ok: true, runId: result.run_id, advice });
}
