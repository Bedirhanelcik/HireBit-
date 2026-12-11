import { fileURLToPath } from "node:url";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
  test: {
    // Per-file environment via a docblock comment, so pure-logic tests (the
    // majority) do not pay for a DOM they never touch.
    environment: "node",
    // tests/db/** needs a real database and has its own config and
    // command (`npm run test:db`); excluded here so the unit run stays
    // hermetic and fast.
    include: ["tests/**/*.test.{ts,tsx}"],
    exclude: ["tests/db/**", "node_modules/**"],
    setupFiles: ["tests/setup.ts"],
  },
});
