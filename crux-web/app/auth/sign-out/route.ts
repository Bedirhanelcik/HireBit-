import { NextResponse, type NextRequest } from "next/server";

import { createClient } from "@/lib/supabase/server";

/**
 * POST-only, deliberately.
 *
 * A sign-out reachable by GET can be triggered by any `<img>` tag or link
 * prefetch on a page the user happens to visit, logging them out without their
 * involvement. Requiring POST means the request has to come from a form on
 * this site.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  // 303 so the browser follows with GET rather than re-POSTing to the target.
  return NextResponse.redirect(new URL("/", request.nextUrl.origin), { status: 303 });
}
