/**
 * Supabase client for Client Components.
 *
 * Carries the anon key only. Everything it can reach is governed by RLS; it
 * is used for auth actions (sign in/up/out, OAuth redirects) and for realtime,
 * never as a way to pull product data around the server layer.
 */

import { createBrowserClient } from "@supabase/ssr";

import type { Database } from "@/lib/db/types";
import { publicEnv } from "@/lib/env";

export function createClient() {
  const env = publicEnv();
  return createBrowserClient<Database>(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}
