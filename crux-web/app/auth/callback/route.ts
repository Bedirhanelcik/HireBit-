import { NextResponse, type NextRequest } from "next/server";

import { safeNext } from "@/lib/auth/next-url";
import { createClient } from "@/lib/supabase/server";

/**
 * Where OAuth providers and email-confirmation links return to.
 *
 * Exchanges the one-time code for a session and sets the auth cookies. The
 * code is single-use and short-lived, so a replayed callback URL fails here
 * rather than producing a second valid session.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = safeNext(searchParams.get("next"));

  // The provider reports a refusal (a user pressing "cancel" among them) in
  // the query string, not as a missing code.
  const providerError = searchParams.get("error_description") ?? searchParams.get("error");
  if (providerError) {
    return NextResponse.redirect(`${origin}/auth/auth-error?reason=provider`);
  }

  if (!code) {
    return NextResponse.redirect(`${origin}/auth/auth-error?reason=missing_code`);
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.exchangeCodeForSession(code);

  if (error) {
    return NextResponse.redirect(`${origin}/auth/auth-error?reason=exchange_failed`);
  }

  return NextResponse.redirect(`${origin}${next}`);
}
