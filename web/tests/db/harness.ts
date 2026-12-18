/**
 * Database test harness.
 *
 * These tests run against a real Postgres. They are kept out of the default
 * vitest run (`vitest.db.config.mts` owns them) and they ERROR rather than
 * skip when no connection is configured: a skipped security test is
 * indistinguishable from a passing one in a summary line, and "RLS is tested"
 * must never be able to mean "RLS was quietly not tested".
 *
 * ## How a user is impersonated
 *
 * Policies are exercised by setting the request role and JWT claims on a
 * transaction, which is exactly what PostgREST does per request:
 *
 *     set local role authenticated;
 *     set local request.jwt.claims = '{"sub": "<uuid>", "role": "authenticated"}';
 *
 * `auth.uid()` reads `request.jwt.claims ->> 'sub'`, so the policy expressions
 * under test are evaluated identically to production. Going through the HTTP
 * API instead would add email confirmation, rate limits and network flake to a
 * suite whose subject is the policy predicates.
 *
 * Every impersonated block runs inside a transaction that is rolled back, so
 * one test cannot leave rows behind for the next.
 */

import { randomUUID } from "node:crypto";

import pg from "pg";

export const SCHEMA_TABLES = [
  "profiles",
  "guest_sessions",
  "companies",
  "employer_members",
  "skills",
  "jobs",
  "job_skills",
  "resumes",
  "resume_versions",
  "resume_skills",
  "resume_analyses",
  "match_analyses",
  "applications",
  "application_events",
  "saved_jobs",
  "documents",
  "document_chunks",
  "ai_runs",
  "agent_steps",
  "feedback",
  "prompt_versions",
  "conversations",
  "messages",
  "run_quality",
  "ops_reports",
] as const;

export function requireDatabaseUrl(): string {
  const url = process.env.SUPABASE_DB_URL?.trim();
  if (!url) {
    throw new Error(
      [
        "SUPABASE_DB_URL is not set, so the database and RLS suites cannot run.",
        "",
        "These tests are deliberately not skippable. Get the direct connection",
        "string (port 5432, not the 6543 pooler) from:",
        "  Supabase dashboard -> Project Settings -> Database -> Connection string -> URI",
        "",
        "Then:  SUPABASE_DB_URL='postgresql://...' npm run test:db",
      ].join("\n"),
    );
  }
  return url;
}

export async function connect(): Promise<pg.Client> {
  const client = new pg.Client({
    connectionString: requireDatabaseUrl(),
    ssl: { rejectUnauthorized: false },
    statement_timeout: 30_000,
  });
  await client.connect();
  return client;
}

/**
 * Creates an auth user directly.
 *
 * Writing to `auth.users` is what signup does, and it fires the
 * `on_auth_user_created` trigger, so this also exercises the profile-creation
 * path the product depends on. The password column is filled with a bcrypt-
 * shaped placeholder: these users never authenticate over HTTP.
 */
export async function createUser(
  client: pg.Client,
  options: { email?: string } = {},
): Promise<string> {
  const id = randomUUID();
  const email = options.email ?? `test-${id}@example.test`;

  await client.query(
    `insert into auth.users (
       id, instance_id, aud, role, email, encrypted_password,
       email_confirmed_at, created_at, updated_at,
       raw_app_meta_data, raw_user_meta_data
     ) values (
       $1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
       $2, '$2a$10$placeholder.not.a.real.hash.value.for.tests.only00',
       now(), now(), now(), '{"provider":"email"}'::jsonb, '{}'::jsonb
     )`,
    [id, email],
  );

  return id;
}

export async function deleteUser(client: pg.Client, userId: string): Promise<void> {
  // Cascades through profiles, resumes, applications and the rest.
  await client.query("delete from auth.users where id = $1", [userId]);
}

export interface AsUser {
  /** Runs a query with this user's identity and RLS applied. */
  query<T extends pg.QueryResultRow = pg.QueryResultRow>(
    sql: string,
    params?: unknown[],
  ): Promise<pg.QueryResult<T>>;
}

/**
 * Runs `body` as `userId`, with RLS in force, inside a rolled-back transaction.
 *
 * Returns whatever `body` returns, so a test can assert on rows the
 * impersonated user could see.
 */
export async function asUser<T>(
  client: pg.Client,
  userId: string | null,
  body: (ctx: AsUser) => Promise<T>,
): Promise<T> {
  await client.query("begin");
  try {
    // `anon` for a signed-out visitor, `authenticated` for a signed-in user --
    // the two roles the policies are written against.
    await client.query(`set local role ${userId ? "authenticated" : "anon"}`);
    if (userId) {
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: userId, role: "authenticated" }),
      ]);
    } else {
      await client.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ role: "anon" }),
      ]);
    }

    return await body({
      query: (sql, params) => client.query(sql, params as never[]),
    });
  } finally {
    // Always roll back: the role reset and any writes go together, and a
    // failed assertion must not leave the session as `authenticated`.
    await client.query("rollback");
  }
}

/** Convenience: how many rows this user can see in a table. */
export async function visibleCount(
  client: pg.Client,
  userId: string | null,
  table: string,
  where = "true",
  params: unknown[] = [],
): Promise<number> {
  return asUser(client, userId, async (ctx) => {
    const result = await ctx.query<{ count: string }>(
      `select count(*)::text as count from public.${table} where ${where}`,
      params,
    );
    return Number(result.rows[0].count);
  });
}

/**
 * Asserts that a write is refused.
 *
 * RLS refuses an INSERT with error 42501 but makes a non-matching UPDATE or
 * DELETE simply affect zero rows, so "it threw" is not the only shape of
 * refusal and a test that only checks for a throw would pass vacuously.
 */
export async function expectWriteRefused(
  client: pg.Client,
  userId: string | null,
  sql: string,
  params: unknown[] = [],
): Promise<{ refused: boolean; reason: string }> {
  return asUser(client, userId, async (ctx) => {
    try {
      const result = await ctx.query(sql, params);
      if ((result.rowCount ?? 0) === 0) {
        return { refused: true, reason: "no rows affected" };
      }
      return { refused: false, reason: `affected ${result.rowCount} row(s)` };
    } catch (error) {
      const code = (error as { code?: string }).code;
      // 42501 insufficient_privilege is the RLS refusal; anything else is a
      // different bug and should not be read as a security pass.
      if (code === "42501") return { refused: true, reason: "insufficient_privilege" };
      return { refused: false, reason: `unexpected error ${code}: ${(error as Error).message}` };
    }
  });
}

/**
 * Asserts a role cannot reach a table at all.
 *
 * Distinct from `visibleCount(...) === 0`, and stronger: that result means RLS
 * evaluated a policy and filtered everything out, whereas this means the role
 * holds no privilege on the table and the refusal happens before any policy
 * runs. `guest_sessions` is deliberately in the second category.
 */
export async function isTableUnreachable(
  client: pg.Client,
  userId: string | null,
  table: string,
): Promise<{ unreachable: boolean; reason: string }> {
  return asUser(client, userId, async (ctx) => {
    try {
      await ctx.query(`select 1 from public.${table} limit 1`);
      return { unreachable: false, reason: "the query succeeded" };
    } catch (error) {
      const code = (error as { code?: string }).code;
      // 42501 is insufficient_privilege, which is what a missing GRANT raises.
      if (code === "42501") return { unreachable: true, reason: "insufficient_privilege" };
      return { unreachable: false, reason: `unexpected error ${code}` };
    }
  });
}
