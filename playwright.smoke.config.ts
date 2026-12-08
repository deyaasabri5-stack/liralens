import { defineConfig, devices } from "@playwright/test";
import { siteConfig } from "./site.config.ts";

// With SMOKE_EXPECT_UMAMI=0 (a rehearsal) the browser cannot resolve the Umami host at all, so a
// rehearsal never sends a pageview to the real Umami.
const UMAMI_BLOCK = process.env.SMOKE_EXPECT_UMAMI === "0" ? [`--host-resolver-rules=MAP ${new URL(siteConfig.umami.origin).hostname} ~NOTFOUND`] : [];

// Story 8.11: the go-live smoke run (tests/smoke/production.spec.ts) against a deployed site, by hand:
//   SMOKE_BASE_URL=https://<domain> npm run smoke:prod
// No web server: it tests whatever SMOKE_BASE_URL serves. Never part of `npm run test:e2e`, CI or
// deploy (docs/launch/go-live.md). SMOKE_EXPECT_UMAMI=0 skips the Umami pageview check (e.g. for a
// rehearsal against a local preview, where the beacon cannot reach Umami).
export default defineConfig({
  testDir: "tests/smoke",
  retries: 0,
  reporter: "list",
  timeout: 120_000,
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], launchOptions: { args: UMAMI_BLOCK } } }],
});
