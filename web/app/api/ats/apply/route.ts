import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { fail, NO_SESSION } from "@/lib/ats/http";
import { listApplications } from "@/lib/ats/server";
import { contactSchema, saveProfile } from "@/lib/identity/profile";
import { createClient, getCurrentUser } from "@/lib/supabase/server";

const Body = z.object({
  jobId: z.string().uuid(),
  versionId: z.string().uuid().nullable().optional(),
  score: z.number().int().min(0).max(100),
  matched: z.array(z.string().max(120)).max(60),
  missing: z.array(z.string().max(120)).max(60),
  factors: z.array(z.object({ key: z.string().max(40), points: z.number(), weight: z.number() })).max(12),
  consent: z.boolean().optional(),
  contact: contactSchema.optional(),
});

/** Record a simulated application: the score and skill lists, no resume text. */
export async function POST(request: NextRequest) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(400, "invalid_request", "Geçersiz başvuru.");
  const user = await getCurrentUser();
  if (!user) return fail(401, "no_session", NO_SESSION);
  const body = parsed.data;

  if (body.consent && body.contact) await saveProfile(body.contact, true);

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("applications")
    .insert({
      user_id: user.id,
      job_id: body.jobId,
      resume_version_id: body.versionId ?? null,
      ats_score: body.score,
      breakdown: { matched: body.matched, missing: body.missing, factors: body.factors },
    })
    .select("id")
    .single();
  if (error || !data) return fail(500, "not_saved", "Başvuru kaydedilemedi.");
  return NextResponse.json({ ok: true, id: data.id, applications: await listApplications() });
}
