import { defineConfig, devices } from "@playwright/test";

// Not 4321, so e2e never silently reuses a running `npm run dev` server.
const PORT = 4322;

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
  webServer: {
    // --ignore-lock keeps the server in the foreground: Astro otherwise
    // auto-backgrounds preview when it detects an AI agent, and Playwright
    // would see the process exit early.
    command: `npx astro preview --port ${PORT} --ignore-lock`,
    url: `http://localhost:${PORT}/tr/`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
