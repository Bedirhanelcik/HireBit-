import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { runAgents } from "@/lib/ai/client";
import { fail } from "@/lib/ats/http";
import { getLocale } from "@/lib/i18n/server";
import { getCurrentUser } from "@/lib/supabase/server";

const Body = z.object({
  question: z.string().trim().min(2).max(1000),
  threadId: z.string().max(128).nullable().optional(),
});

interface Knowledge {
  answer: string;
  sources?: { source_file: string }[];
}
interface Advice {
  summary: string;
  next_steps?: string[];
}

/**
 * The site assistant. The question goes to the whole agent team with no
 * capability fixed in advance: the Orchestrator decides whether it is a
 * knowledge question (RAG), career advice, or something else.
 */
// Agent runs take 20–60 s; without this a host such as Vercel stops the function early.
export const maxDuration = 60;

export async function POST(request: NextRequest) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_request", "Geçersiz istek.");
  const [user, language] = await Promise.all([getCurrentUser().catch(() => null), getLocale()]);

  const result = await runAgents({
    question: parsed.data.question,
    user_id: user?.id ?? null,
    thread_id: parsed.data.threadId ?? null,
    language,
  });
  if (!result.ok) return fail(502, result.code, result.message);

  const knowledge = result.outputs.rag_search as Knowledge | undefined;
  const advice = result.outputs.career_recommendation as Advice | undefined;
  let answer: string | null = null;
  let sources: string[] = [];
  if (knowledge?.answer) {
    answer = knowledge.answer;
    sources = [...new Set((knowledge.sources ?? []).map((s) => s.source_file))];
  } else if (advice?.summary) {
    answer = [advice.summary, ...(advice.next_steps ?? []).map((step) => `• ${step}`)].join("\n");
  } else {
    const outcome = Object.values(result.outcomes).find((o) => o.message);
    answer = outcome?.message ?? null;
  }
  const plan = Object.keys(result.outputs);
  return NextResponse.json({ ok: true, threadId: result.thread_id, answer, sources, plan });
}
