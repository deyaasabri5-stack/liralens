import { defineConfig, devices } from "@playwright/test";

// Not 4321, so e2e never silently reuses a running `npm run dev` server.
const PORT = 4322;
// `wrangler dev` serving dist/ locally with wrangler.jsonc's `not_found_handling: "404-page"`, so
// tests/e2e/seo.spec.ts can check the HTTP 404 statuses (Story 1.12). Local mode: no login, no
// network; metrics are off. Keep in sync with WRANGLER_ORIGIN in seo.spec.ts.
const WRANGLER_PORT = 8788;

// Serves the already-built dist/ (run `npm run build` first).
export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      // --ignore-lock keeps the server in the foreground: Astro otherwise
      // auto-backgrounds preview when it detects an AI agent, and Playwright
      // would see the process exit early.
      command: `npx astro preview --port ${PORT} --ignore-lock`,
      url: `http://localhost:${PORT}/tr/`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: `npx wrangler dev --port ${WRANGLER_PORT} --ip 127.0.0.1 --show-interactive-dev-session=false`,
      url: `http://127.0.0.1:${WRANGLER_PORT}/tr/`,
      env: { WRANGLER_SEND_METRICS: "false" },
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
  ],
});
