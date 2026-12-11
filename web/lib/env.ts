/**
 * Validated environment access.
 *
 * Two surfaces, deliberately separated:
 *
 *   `publicEnv`  - values that are safe in the browser bundle. Only values
 *                  prefixed `NEXT_PUBLIC_` may live here, and the Supabase
 *                  anon key is the only credential among them (it is designed
 *                  to be public and is useless without RLS passing).
 *   `serverEnv()`- secrets. Reading it from a Client Component is a build
 *                  error in practice (the module is imported only by server
 *                  code) and a runtime error in development (see the guard).
 *
 * Nothing here is read with a bare `process.env.X!`. A missing variable must
 * fail loudly at the boundary with a message naming the variable, not produce
 * `undefined` that surfaces ten frames later as an opaque Supabase 401.
 */

import { z } from "zod";

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
  NEXT_PUBLIC_SITE_URL: z.string().url().default("http://localhost:3000"),
});

/**
 * Referenced as full literals, never `process.env[name]`: Next.js inlines
 * `NEXT_PUBLIC_*` at build time only when it can see the complete property
 * access, and a computed lookup silently yields undefined in the browser.
 */
const rawPublic = {
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
};

export type PublicEnv = z.infer<typeof publicSchema>;

let cachedPublic: PublicEnv | null = null;

export function publicEnv(): PublicEnv {
  if (cachedPublic) return cachedPublic;
  const parsed = publicSchema.safeParse(rawPublic);
  if (!parsed.success) {
    throw new Error(
      `Missing or invalid public environment variables:\n${formatIssues(parsed.error)}\n` +
        `Copy .env.example to .env.local and fill them in.`,
    );
  }
  cachedPublic = parsed.data;
  return cachedPublic;
}

const serverSchema = z.object({
  /**
   * Bypasses RLS entirely. Used only by: the guest-session path (which has no
   * JWT by definition), migrations/seed scripts, and the AI-run writer. Every
   * such call site carries its own authorisation check.
   */
  SUPABASE_SECRET_KEY: z.string().min(1),
  /** Base URL of the FastAPI AI service. Never `NEXT_PUBLIC_`. */
  AI_SERVICE_URL: z.string().url(),
  /** Shared secret for Next -> AI service calls. Never reaches the browser. */
  AI_SERVICE_TOKEN: z.string().min(1),
  AI_SERVICE_TIMEOUT_MS: z.coerce.number().int().positive().default(180_000),
});

export type ServerEnv = z.infer<typeof serverSchema>;

let cachedServer: ServerEnv | null = null;

export function serverEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("serverEnv() was called in the browser. This is a bug: secrets must stay server-side.");
  }
  if (cachedServer) return cachedServer;
  const parsed = serverSchema.safeParse({
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY,
    AI_SERVICE_URL: process.env.AI_SERVICE_URL,
    AI_SERVICE_TOKEN: process.env.AI_SERVICE_TOKEN,
    AI_SERVICE_TIMEOUT_MS: process.env.AI_SERVICE_TIMEOUT_MS,
  });
  if (!parsed.success) {
    throw new Error(
      `Missing or invalid server environment variables:\n${formatIssues(parsed.error)}`,
    );
  }
  cachedServer = parsed.data;
  return cachedServer;
}

/**
 * True when the AI service is configured. Lets a route degrade to a typed
 * "ai_unavailable" response instead of a 500 when the service is not wired
 * up yet -- the UI then says so honestly rather than showing a fake result.
 */
export function aiServiceConfigured(): boolean {
  return Boolean(process.env.AI_SERVICE_URL && process.env.AI_SERVICE_TOKEN);
}

function formatIssues(error: z.ZodError): string {
  return error.issues.map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`).join("\n");
}
