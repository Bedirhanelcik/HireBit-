/**
 * Regenerates `lib/db/generated.ts` from the live schema.
 *
 * Runs the CLI from a temporary directory on purpose: invoked inside the
 * project it tries to auto-load `.env.local` and fails with
 * `DbConfigLoadError: failed to parse environment file`, even though
 * `gen types --db-url` needs no project context at all.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import process from "node:process";

import dotenv from "dotenv";

const root = path.join(import.meta.dirname, "..");
dotenv.config({ path: path.join(root, ".env.local"), override: false });

const dbUrl = process.env.SUPABASE_DB_URL?.trim();
if (!dbUrl) {
  console.error("SUPABASE_DB_URL is not set; cannot generate types from the live schema.");
  process.exit(2);
}

/**
 * The package's bin entry is a Node script, so it is run with the current
 * interpreter rather than through `node_modules/.bin`.
 *
 * Two reasons. Node 22 refuses to spawn a `.cmd` shim without `shell: true`
 * (EINVAL), and `shell: true` is the wrong fix here: the connection string
 * carries the database password, and routing it through cmd.exe adds a
 * quoting layer for a secret with nothing to gain.
 */
const cli = path.join(root, "node_modules", "supabase", "dist", "supabase.js");
const out = path.join(root, "lib", "db", "generated.ts");

const output = execFileSync(
  process.execPath,
  [cli, "gen", "types", "typescript", "--db-url", dbUrl],
  {
    cwd: mkdtempSync(path.join(tmpdir(), "ic-gen-")),
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  },
);

// The CLI reports failures as a JSON object on stdout with exit code 0, so a
// successful-looking run can still have written an error document.
if (output.trimStart().startsWith("{")) {
  console.error("Type generation failed:\n" + output.slice(0, 500));
  process.exit(1);
}

const banner = `// GENERATED FILE -- do not edit by hand.
// Produced by \`npm run db:types\` from the live database schema.
// Regenerate after every migration.

`;

writeFileSync(out, banner + output, "utf8");
const lines = readFileSync(out, "utf8").split("\n").length;
console.log(`wrote lib/db/generated.ts (${lines} lines)`);
