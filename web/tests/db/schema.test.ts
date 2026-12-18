/**
 * Verifies the REAL database against what the migrations claim.
 *
 * Parsing the SQL proves it is syntactically valid; only this proves it
 * applied, and that what landed is what was intended. Everything here reads
 * the live catalog.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type pg from "pg";

import { SCHEMA_TABLES, connect } from "./harness";

let client: pg.Client;

beforeAll(async () => {
  client = await connect();
});

afterAll(async () => {
  await client?.end();
});

async function rows<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  const result = await client.query<T>(sql, params as never[]);
  return result.rows;
}

describe("extensions", () => {
  it("has pgvector, pg_trgm, unaccent and pgcrypto installed", async () => {
    const installed = await rows<{ extname: string }>(
      "select extname from pg_extension",
    );
    const names = new Set(installed.map((r) => r.extname));
    for (const required of ["vector", "pg_trgm", "unaccent", "pgcrypto"]) {
      expect(names.has(required), `extension ${required} is missing`).toBe(true);
    }
  });
});

describe("tables", () => {
  it("creates every table the migrations declare and nothing unexpected", async () => {
    const present = await rows<{ table_name: string }>(
      `select table_name from information_schema.tables
        where table_schema = 'public' and table_type = 'BASE TABLE'
        order by table_name`,
    );
    expect(present.map((r) => r.table_name)).toEqual([...SCHEMA_TABLES].sort());
  });

  it("enables row level security on all of them", async () => {
    const unprotected = await rows<{ relname: string }>(
      `select c.relname
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public'
          and c.relkind = 'r'
          and c.relrowsecurity = false
        order by c.relname`,
    );
    // A public table without RLS is readable by anyone holding the anon key,
    // and the anon key ships in the browser bundle.
    expect(unprotected.map((r) => r.relname)).toEqual([]);
  });

  it("gives every table at least one policy", async () => {
    // RLS enabled with zero policies denies everything. That is intentional
    // for guest_sessions (service-role only) and wrong anywhere else, because
    // it would mean a feature that silently returns nothing.
    const counts = await rows<{ tablename: string; policies: string }>(
      `select t.tablename, count(p.policyname)::text as policies
         from pg_tables t
         left join pg_policies p
           on p.schemaname = t.schemaname and p.tablename = t.tablename
        where t.schemaname = 'public'
        group by t.tablename
        order by t.tablename`,
    );

    const withoutPolicies = counts.filter((r) => Number(r.policies) === 0).map((r) => r.tablename);
    // All four are read and written by the server only.
    expect(withoutPolicies).toEqual(["guest_sessions", "ops_reports", "prompt_versions", "run_quality"]);
  });
});

describe("enums", () => {
  const expected: Record<string, string[]> = {
    ai_capability: [
      "application_analysis",
      "career_recommendation",
      "company_analysis",
      "competency_interview",
      "document_search",
      "job_analysis",
      "job_search",
      "rag_search",
      "resume_analysis",
      "resume_creation",
      "resume_optimization",
      "skill_matching",
    ],
    application_status: [
      "applied",
      "interview",
      "offer",
      "rejected",
      "reviewing",
      "shortlisted",
      "withdrawn",
    ],
    user_role: ["candidate", "employer"],
    resume_version_origin: ["created", "manual_edit", "optimization", "tailored", "upload"],
    document_kind: ["knowledge", "resume_source", "user_upload"],
  };

  it.each(Object.entries(expected))("%s has exactly the expected values", async (name, values) => {
    const present = await rows<{ label: string }>(
      `select e.enumlabel as label
         from pg_type t join pg_enum e on e.enumtypid = t.oid
        where t.typname = $1
        order by e.enumlabel`,
      [name],
    );
    expect(present.map((r) => r.label)).toEqual(values);
  });
});

describe("retrieval objects", () => {
  it("stores embeddings as vector(768)", async () => {
    // The dimension must match what the embedding model is configured to
    // produce; a mismatch fails at insert time, deep inside ingestion.
    const [column] = await rows<{ formatted: string }>(
      `select format_type(a.atttypid, a.atttypmod) as formatted
         from pg_attribute a
         join pg_class c on c.oid = a.attrelid
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = 'document_chunks'
          and a.attname = 'embedding'`,
    );
    expect(column.formatted).toBe("vector(768)");
  });

  it("indexes the embedding with HNSW and the text with GIN", async () => {
    const indexes = await rows<{ indexdef: string }>(
      "select indexdef from pg_indexes where schemaname = 'public' and tablename = 'document_chunks'",
    );
    const defs = indexes.map((r) => r.indexdef).join("\n");
    expect(defs).toMatch(/using hnsw/i);
    expect(defs).toMatch(/using gin/i);
  });

  it("exposes the two retrieval functions and keeps them off anon and authenticated", async () => {
    for (const fn of ["search_chunks_vector", "search_chunks_keyword"]) {
      const [row] = await rows<{ exists: boolean }>(
        `select exists (
           select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = $1
         ) as exists`,
        [fn],
      );
      expect(row.exists, `${fn} is missing`).toBe(true);

      // These take an owner id as a parameter, so a caller who could invoke
      // them directly could pass somebody else's id and read their documents.
      // Only the service role may call them.
      for (const role of ["anon", "authenticated"]) {
        const [grant] = await rows<{ has: boolean }>(
          `select has_function_privilege($1, p.oid, 'EXECUTE') as has
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname = $2
            limit 1`,
          [role, fn],
        );
        expect(grant.has, `${role} must not be able to execute ${fn}`).toBe(false);
      }
    }
  });
});

describe("table privileges", () => {
  /**
   * The gap that let a completely unusable database pass every structural
   * check. RLS was enabled and the policies were right, but `anon` and
   * `authenticated` held no privileges, so all 22 identity tests failed with
   * `permission denied`. Asserting RLS without asserting grants verifies only
   * half of the access-control story.
   */
  async function privilege(role: string, table: string, priv: string): Promise<boolean> {
    const [row] = await rows<{ has: boolean }>(
      "select has_table_privilege($1, $2, $3) as has",
      [role, `public.${table}`, priv],
    );
    return row.has;
  }

  it("lets authenticated read every table it has a select policy for", async () => {
    const serverOnly: string[] = ["guest_sessions", "prompt_versions", "run_quality", "ops_reports"];
    const needsRead = SCHEMA_TABLES.filter((t) => !serverOnly.includes(t));
    const missing: string[] = [];
    for (const table of needsRead) {
      if (!(await privilege("authenticated", table, "SELECT"))) missing.push(table);
    }
    expect(missing).toEqual([]);
  });

  it("lets anon read exactly the public surface and nothing else", async () => {
    // Anything a signed-out visitor can reach is, in effect, published.
    const publicTables = [
      "companies",
      "skills",
      "jobs",
      "job_skills",
      "documents",
      "document_chunks",
    ];
    const readable: string[] = [];
    for (const table of SCHEMA_TABLES) {
      if (await privilege("anon", table, "SELECT")) readable.push(table);
    }
    expect(readable.sort()).toEqual(publicTables.sort());
  });

  it("keeps candidate data entirely out of anon's reach", async () => {
    for (const table of ["resumes", "resume_versions", "resume_analyses", "applications", "ai_runs", "messages"]) {
      for (const priv of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
        expect(await privilege("anon", table, priv), `anon must not ${priv} ${table}`).toBe(false);
      }
    }
  });

  it("grants nothing at all on guest_sessions", async () => {
    // Service-role only: a guest has no JWT, so the server is the only place
    // these rows can legitimately be touched.
    for (const role of ["anon", "authenticated"]) {
      for (const priv of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
        expect(
          await privilege(role, "guest_sessions", priv),
          `${role} must not ${priv} guest_sessions`,
        ).toBe(false);
      }
    }
  });

  it("keeps resume versions and analyses append-only for users", async () => {
    // Immutability is stated twice on purpose: no policy and no privilege.
    expect(await privilege("authenticated", "resume_versions", "UPDATE")).toBe(false);
    expect(await privilege("authenticated", "resume_analyses", "UPDATE")).toBe(false);
    expect(await privilege("authenticated", "match_analyses", "UPDATE")).toBe(false);
    // A transcript that can be rewritten after the fact is not a transcript.
    expect(await privilege("authenticated", "messages", "UPDATE")).toBe(false);
    expect(await privilege("authenticated", "messages", "DELETE")).toBe(false);
  });

  it("makes observability rows read-only for users", async () => {
    // If a user could write these, the trace would stop being evidence.
    for (const table of ["ai_runs", "agent_steps", "application_events"]) {
      expect(await privilege("authenticated", table, "INSERT"), `${table} INSERT`).toBe(false);
      expect(await privilege("authenticated", table, "UPDATE"), `${table} UPDATE`).toBe(false);
    }
  });

  it("lets a user delete applications, which RLS limits to their own", async () => {
    // A simulated application is the user's own record and the right to
    // erase it outweighs keeping the history.
    expect(await privilege("authenticated", "applications", "DELETE")).toBe(true);
  });

  it("keeps prompt versions away from users", async () => {
    for (const action of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
      expect(await privilege("authenticated", "prompt_versions", action), action).toBe(false);
      expect(await privilege("anon", "prompt_versions", action), action).toBe(false);
    }
  });

  it("keeps the log analyser's tables away from users", async () => {
    for (const table of ["run_quality", "ops_reports"]) {
      for (const action of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
        expect(await privilege("authenticated", table, action), `${table} ${action}`).toBe(false);
        expect(await privilege("anon", table, action), `${table} ${action}`).toBe(false);
      }
    }
  });

  it("gives service_role full access to every table", async () => {
    const missing: string[] = [];
    for (const table of SCHEMA_TABLES) {
      if (!(await privilege("service_role", table, "SELECT"))) missing.push(table);
    }
    expect(missing).toEqual([]);
  });
});

describe("security-definer helpers", () => {
  it("pins search_path on every SECURITY DEFINER function", async () => {
    // A SECURITY DEFINER function without a pinned search_path can be hijacked
    // by a caller who creates a same-named object in a schema earlier on their
    // own search_path. Every one of ours sets it explicitly.
    const unpinned = await rows<{ proname: string }>(
      `select p.proname
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public'
          and p.prosecdef = true
          and (p.proconfig is null or not exists (
                select 1 from unnest(p.proconfig) cfg where cfg like 'search_path=%'
              ))
        order by p.proname`,
    );
    expect(unpinned.map((r) => r.proname)).toEqual([]);
  });
});

describe("constraints that encode product rules", () => {
  it("requires a published job to carry a published_at", async () => {
    const [row] = await rows<{ exists: boolean }>(
      `select exists (
         select 1 from pg_constraint
          where conname = 'jobs_published_has_timestamp'
       ) as exists`,
    );
    expect(row.exists).toBe(true);
  });

  it("forbids a capability being both selected and rejected in one run", async () => {
    const [row] = await rows<{ exists: boolean }>(
      `select exists (
         select 1 from pg_constraint where conname = 'ai_runs_capabilities_disjoint'
       ) as exists`,
    );
    expect(row.exists).toBe(true);
  });

  it("requires a resume to have exactly one owner kind", async () => {
    const [row] = await rows<{ exists: boolean }>(
      `select exists (
         select 1 from pg_constraint where conname = 'resumes_has_owner'
       ) as exists`,
    );
    expect(row.exists).toBe(true);
  });
});

describe("storage", () => {
  it("keeps the resumes bucket private and the branding buckets public", async () => {
    const buckets = await rows<{ id: string; public: boolean }>(
      "select id, public from storage.buckets where id in ('resumes','company-logos','avatars')",
    );
    const byId = new Map(buckets.map((b) => [b.id, b.public]));

    expect(byId.get("resumes"), "the resumes bucket must never be public").toBe(false);
    expect(byId.get("company-logos")).toBe(true);
    expect(byId.get("avatars")).toBe(true);
  });
});
