import { defineConfig, devices } from "@playwright/test";

// Point at a running server (PLAYWRIGHT_BASE_URL) or let the test start one.
const external = process.env.PLAYWRIGHT_BASE_URL;

/**
 * End-to-end tests of the site's flows. The AI routes are answered from
 * fixtures inside each test, so a run needs neither the AI service nor a
 * model quota; the page, the state machine and the animations are real.
 */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  use: {
    baseURL: external ?? "http://localhost:3200",
    trace: "retain-on-failure",
    // Animations still run; reduced motion keeps the timing short and steady.
    reducedMotion: "reduce",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: external
    ? undefined
    : {
        // CI runs the production build; locally the dev server is quicker to start.
        command: process.env.CI ? "npm run start -- --port 3200" : "npm run dev -- --port 3200",
        url: "http://localhost:3200",
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
      },
});
