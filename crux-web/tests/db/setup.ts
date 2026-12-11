/**
 * Loads `.env.local` for the database suites.
 *
 * Vitest does not put arbitrary `.env.local` values on `process.env`, and the
 * harness deliberately reads `SUPABASE_DB_URL` from there rather than taking a
 * connection string as a parameter -- a test file holding a credential is a
 * test file that eventually gets committed with one.
 *
 * `override: false` keeps a real environment variable authoritative, so CI can
 * target its own database.
 */
import path from "node:path";

import dotenv from "dotenv";

dotenv.config({
  path: path.join(process.cwd(), ".env.local"),
  override: false,
});
