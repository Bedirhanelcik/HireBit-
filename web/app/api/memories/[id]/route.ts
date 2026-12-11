import { NextResponse, type NextRequest } from "next/server";

import { deleteMemory } from "@/lib/ai/memory";
import { fail, NO_SESSION } from "@/lib/ats/http";
import { getCurrentUser } from "@/lib/supabase/server";

export async function DELETE(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return fail(401, "no_session", NO_SESSION);
  if (!(await deleteMemory(user.id, id))) return fail(404, "not_found", "Bu madde bulunamadı.");
  return NextResponse.json({ ok: true });
}
