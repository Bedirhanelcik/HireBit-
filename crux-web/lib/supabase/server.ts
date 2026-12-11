/**
 * Supabase client for Server Components, Route Handlers and Server Actions.
 *
 * Every call made through this client carries the signed-in user's JWT, so
 * RLS applies. This is the default client for all product data access --
 * authorisation is enforced by the database, not by remembering to add a
 * `.eq("user_id", me)` filter at every call site.
 */

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

import type { Database } from "@/lib/db/types";
import { publicEnv } from "@/lib/env";

export async function createClient() {
  const cookieStore = await cookies();
  const env = publicEnv();

  return createServerClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            for (const { name, value, options } of cookiesToSet) {
              cookieStore.set(name, value, options);
            }
          } catch {
            // Server Components cannot set cookies. The session refresh that
            // would have written them already happened in middleware, so the
            // request still carries a valid token and swallowing this is safe.
          }
        },
      },
    },
  );
}

/**
 * The authenticated user, or null.
 *
 * Always `getUser()`, never `getSession()`: `getSession` reads the cookie
 * without contacting the auth server, so a forged or stale cookie would be
 * trusted. `getUser` validates the JWT upstream. On the server that
 * distinction is the whole authorisation boundary.
 */
export async function getCurrentUser() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error) return null;
  return data.user ?? null;
}
