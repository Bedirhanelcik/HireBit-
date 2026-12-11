import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

/**
 * Database and RLS suites, kept separate from the unit run.
 *
 * They need a real Postgres and they must never be skipped, so they live
 * behind their own command (`npm run test:db`) rather than being conditionally
 * skipped inside the default suite — a skipped security test looks exactly
 * like a passing one in a summary line.
 */
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: {
    environment: "node",
    include: ["tests/db/**/*.test.ts"],
    setupFiles: ["tests/db/setup.ts"],
    // Policy assertions share one scenario and one connection; running files
    // in parallel would interleave their transactions.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
