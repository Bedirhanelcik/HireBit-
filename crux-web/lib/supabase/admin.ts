/**
 * Service-role client. BYPASSES ROW LEVEL SECURITY.
 *
 * Legitimate uses are narrow and each one must do its own authorisation check
 * before touching a row:
 *
 *   1. guest sessions   - a guest has no JWT, so RLS has no identity to match.
 *   2. ai_runs/agent_steps writes - observability rows the user may read but
 *      must not be able to forge.
 *   3. seed and maintenance scripts.
 *
 * It must never be reachable from a Client Component, and no request-supplied
 * identifier may be used here without first proving the caller owns it.
 */

import { createClient as createSupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/lib/db/types";
import { publicEnv, serverEnv } from "@/lib/env";

export function createAdminClient() {
  if (typeof window !== "undefined") {
    throw new Error("createAdminClient() was called in the browser. The service role key must never ship to a client.");
  }
  return createSupabaseClient<Database>(
    publicEnv().NEXT_PUBLIC_SUPABASE_URL,
    serverEnv().SUPABASE_SECRET_KEY,
    { auth: { autoRefreshToken: false, persistSession: false } },
  );
}
