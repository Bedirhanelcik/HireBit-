/**
 * Guards `lib/db/generated.ts` against going stale.
 *
 * The types are generated from the live schema, so they cannot drift from the
 * DATABASE. They can still drift from the MIGRATIONS, in exactly one way: a
 * new migration is written and applied, and nobody re-runs `npm run db:types`.
 * This catches that without needing a connection.
 *
 * (That the live database matches the migrations is a separate claim, checked
 * against the real catalog in `tests/db/schema.test.ts`.)
 */

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { AI_CAPABILITIES, APPLICATION_STATUSES, Constants } from "@/lib/db/types";

const MIGRATIONS_DIR = path.join(process.cwd(), "supabase", "migrations");

const sql = readdirSync(MIGRATIONS_DIR)
  .filter((f) => f.endsWith(".sql"))
  .sort()
  .map((f) => readFileSync(path.join(MIGRATIONS_DIR, f), "utf8"))
  .join("\n");

function tablesInMigrations(): string[] {
  const names = [...sql.matchAll(/create table public\.([a-z_]+)/g)].map((m) => m[1]);
  return [...new Set(names)].sort();
}

function enumValuesInMigrations(name: string): string[] {
  const match = sql.match(new RegExp(`create type public\\.${name} as enum\\s*\\(([^)]*)\\)`, "i"));
  if (!match) throw new Error(`enum public.${name} not found in the migrations`);
  const added = sql.matchAll(
    new RegExp(`alter type public\\.${name} add value (?:if not exists )?'([^']+)'`, "gi"),
  );
  return [...match[1].matchAll(/'([^']+)'/g), ...added].map((m) => m[1]).sort();
}

describe("generated types are current", () => {
  it("covers every table the migrations create", () => {
    // Table names exist only in the type system at runtime, so the generated
    // FILE is what gets inspected. That is the right artefact anyway: a
    // missing regeneration is a stale file, and this reads the file.
    const generatedSource = readFileSync(
      path.join(process.cwd(), "lib", "db", "generated.ts"),
      "utf8",
    );

    const missing = tablesInMigrations().filter(
      (table) => !new RegExp(`"?${table}"?\\s*:\\s*\\{`).test(generatedSource),
    );

    expect(
      missing,
      `Run \`npm run db:types\`: these tables exist in the migrations but not in the generated types: ${missing.join(", ")}`,
    ).toEqual([]);
  });

  it("keeps the capability registry identical to the migration's enum", () => {
    // Order is preserved from the database, so compare sorted: the registry's
    // display order is a UI concern, the membership is the contract.
    expect([...AI_CAPABILITIES].sort()).toEqual(enumValuesInMigrations("ai_capability"));
  });

  it("keeps application statuses identical to the migration's enum", () => {
    expect([...APPLICATION_STATUSES].sort()).toEqual(enumValuesInMigrations("application_status"));
  });

  it("exposes the capability list at runtime, not just as a type", () => {
    // The orchestrator UI renders this list; a type alone would leave it to be
    // retyped by hand somewhere, which is how the two fall out of step.
    expect(Constants.public.Enums.ai_capability.length).toBe(12);
    expect(AI_CAPABILITIES).toContain("skill_matching");
  });

  it("enables row level security on every table the migrations create", () => {
    const rlsEnabled = new Set(
      [...sql.matchAll(/alter table public\.([a-z_]+)\s+enable row level security/g)].map(
        (m) => m[1],
      ),
    );
    // A public table without RLS is readable by anyone holding the publishable
    // key, which ships in the browser bundle. No acceptable exception.
    expect(tablesInMigrations().filter((t) => !rlsEnabled.has(t))).toEqual([]);
  });

  it("grants table privileges to the API roles", () => {
    // RLS decides which rows; GRANT decides whether the role may touch the
    // table at all. Omitting the grants once produced a schema that passed
    // every structural check while being unusable for every real user.
    expect(sql).toMatch(/grant usage on schema public to anon, authenticated/);
    expect(sql).toMatch(/grant select, insert, update, delete on public\.resumes to authenticated/);
    // guest_sessions must remain service-role only.
    expect(sql).not.toMatch(/grant [a-z, ]+ on public\.guest_sessions to (anon|authenticated)/);
  });
});
