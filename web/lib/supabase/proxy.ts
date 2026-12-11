/**
 * Session refresh + route protection, called from `proxy.ts`.
 *
 * Two jobs, in this order:
 *
 *   1. Refresh the auth cookie. Server Components cannot write cookies, so if
 *      this does not happen here a user with an expired access token is
 *      silently signed out mid-session.
 *   2. Gate protected routes BEFORE any page renders. The previous generation
 *      of this product checked auth in a `useEffect`, which meant the server
 *      rendered protected pages for anyone and only the browser redirected.
 */

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import type { Database } from "@/lib/db/types";
import { publicEnv } from "@/lib/env";

/** Requires a signed-in user. */
const PROTECTED_PREFIXES = ["/dashboard", "/studio", "/assistant", "/employer", "/applications", "/saved"];

/** Signed-in users are bounced away from these. */
const AUTH_ONLY_PREFIXES = ["/auth/sign-in", "/auth/sign-up"];

function matches(pathname: string, prefixes: string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });
  const env = publicEnv();

  const supabase = createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    },
  );

  // Do not remove or reorder: this call is what refreshes the token, and it
  // must happen between creating the client and returning the response.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname, search } = request.nextUrl;

  if (!user && matches(pathname, PROTECTED_PREFIXES)) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/sign-in";
    // Round-trip the intended destination so sign-in returns the user to it.
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  if (user && matches(pathname, AUTH_ONLY_PREFIXES)) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}
