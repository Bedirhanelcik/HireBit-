/**
 * Applies `supabase/migrations/*.sql` in order, over a direct Postgres
 * connection, and records what it applied.
 *
 * Why this exists alongside `supabase db push`: the CLI path needs both a
 * Supabase access token (an interactive browser login, or a PAT) and the
 * database password. This needs only the connection string, which makes it
 * usable from CI and from a machine that cannot run the Docker-backed local
 * stack. It keeps the same contract as the CLI — a `supabase_migrations`
 * bookkeeping table, applied in filename order, each file in its own
 * transaction — so the two can be used interchangeably.
 *
 * Usage:
 *   SUPABASE_DB_URL="postgresql://postgres.<ref>:<password>@<host>:5432/postgres" \
 *     node scripts/apply-migrations.mjs [--dry-run]
 *
 * The connection string comes from the Supabase dashboard under
 * Project Settings -> Database -> Connection string -> URI. Use the DIRECT
 * connection (port 5432), not the transaction pooler on 6543: DDL and
 * advisory locks need a session-mode connection.
 */

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import process from "node:process";

import dotenv from "dotenv";
import pg from "pg";

/**
 * Next.js loads `.env.local` itself, but a plain `node` invocation does not,
 * so it is loaded explicitly here. `override: false` means a variable already
 * present in the real environment wins, which is what lets CI point this at a
 * different database without editing the file.
 */
dotenv.config({ path: path.join(import.meta.dirname, "..", ".env.local"), override: false });

const MIGRATIONS_DIR = path.join(import.meta.dirname, "..", "supabase", "migrations");
const DRY_RUN = process.argv.includes("--dry-run");

/** Matches the CLI's bookkeeping table so both tools agree on what is applied. */
const BOOKKEEPING = `
  create schema if not exists supabase_migrations;
  create table if not exists supabase_migrations.schema_migrations (
    version text primary key,
    inserted_at timestamptz not null default now(),
    name text,
    statements text[]
  );
`;

function connectionString() {
  const url = process.env.SUPABASE_DB_URL?.trim();
  if (!url) {
    console.error(
      [
        "SUPABASE_DB_URL is not set.",
        "",
        "Get it from the Supabase dashboard:",
        "  Project Settings -> Database -> Connection string -> URI",
        "",
        "Use the DIRECT connection on port 5432 (not the pooler on 6543):",
        "DDL needs a session-mode connection.",
        "",
        'Example:  SUPABASE_DB_URL="postgresql://postgres.abcdefgh:PASSWORD@aws-0-eu-central-1.pooler.supabase.com:5432/postgres"',
      ].join("\n"),
    );
    process.exit(2);
  }
  return url;
}

function migrationFiles() {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => ({
      name,
      // The CLI keys on a leading numeric version; our files are 0001_, 0002_…
      version: name.split("_")[0],
      sql: readFileSync(path.join(MIGRATIONS_DIR, name), "utf8"),
    }));
}

async function main() {
  const files = migrationFiles();
  if (files.length === 0) {
    console.error(`No .sql files found in ${MIGRATIONS_DIR}`);
    process.exit(2);
  }

  const client = new pg.Client({
    connectionString: connectionString(),
    // Supabase terminates plaintext connections; the certificate chain is not
    // pinned here because the host is addressed by name over TLS and this is a
    // migration tool, not a request path.
    ssl: { rejectUnauthorized: false },
    // A long migration must not be killed mid-DDL.
    statement_timeout: 120_000,
  });

  await client.connect();

  try {
    await client.query(BOOKKEEPING);

    const { rows } = await client.query(
      "select version from supabase_migrations.schema_migrations",
    );
    const applied = new Set(rows.map((r) => r.version));

    let appliedCount = 0;

    for (const file of files) {
      if (applied.has(file.version)) {
        console.log(`  skip  ${file.name} (already applied)`);
        continue;
      }

      if (DRY_RUN) {
        console.log(`  would apply  ${file.name}`);
        appliedCount += 1;
        continue;
      }

      // One transaction per file: a failure leaves the database at the last
      // complete migration rather than halfway through this one.
      await client.query("begin");
      try {
        await client.query(file.sql);
        await client.query(
          "insert into supabase_migrations.schema_migrations (version, name) values ($1, $2)",
          [file.version, file.name],
        );
        await client.query("commit");
        console.log(`  ok    ${file.name}`);
        appliedCount += 1;
      } catch (error) {
        await client.query("rollback");
        console.error(`\nFAILED ${file.name}\n`);
        console.error(error.message);
        if (error.position) {
          // Turn the byte offset Postgres reports into something findable.
          const upto = file.sql.slice(0, Number(error.position));
          const line = upto.split("\n").length;
          console.error(`\n  at ${file.name}:${line}`);
          console.error(`  ${file.sql.split("\n")[line - 1]?.trim() ?? ""}`);
        }
        process.exit(1);
      }
    }

    console.log(
      `\n${DRY_RUN ? "Dry run: " : ""}${appliedCount} migration(s) ${DRY_RUN ? "pending" : "applied"}, ${files.length} total.`,
    );
  } finally {
    await client.end();
  }
}

await main();
