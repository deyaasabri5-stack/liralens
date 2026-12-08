import { defineConfig, devices } from "@playwright/test";
import { siteConfig } from "./site.config";

// Not 4321, so e2e never silently reuses a running `npm run dev` server.
const PORT = 4322;
// `wrangler dev` serving dist/ locally with wrangler.jsonc's `not_found_handling: "404-page"`, so
// tests/e2e/seo.spec.ts can check the HTTP 404 statuses (Story 1.12). Local mode: no login, no
// network; metrics are off. Keep in sync with WRANGLER_ORIGIN in seo.spec.ts.
const WRANGLER_PORT = 8788;
// A second build from synthetic data (tests/fixtures/site-data) into dist-fixtures/, previewed here,
// so tests/e2e/currency.spec.ts can check Rate headers without real rates (Story 1.13). Keep in
// sync with FIXTURE_ORIGIN in currency.spec.ts.
const FIXTURE_PORT = 4323;
// LL_BUILD_NOW pins the build's clock (Mon 30 Nov 2026 09:00 Istanbul) so the build-time Stale
// banner state is fixed: every fixture pair is built fresh except AED/TRY (27 Oct), which is built
// stale. tests/e2e/stale.spec.ts fixes the browser clock with page.clock.
// LL_EVENTS_DIR (Story 2.6) points the Event collections at synthetic published Events, so the
// fixture build has Event pages (tests/e2e/event-page.spec.ts); the real build has none yet.
// LL_PAGES_DIR (Story 3.1) points the trust-page collections at reviewed fixture pages, so the fixture
// build has About & İletişim in TR and EN (tests/e2e/about.spec.ts); the real build's drafts are unpublished.
// LL_UPCOMING_DIR (Story 4.3) points the Upcoming note collections at synthetic reviewed notes, joined to
// tests/fixtures/site-data/calendar/events.json, so the fixture build has What's Ahead and its nav tab
// (tests/e2e/ahead.spec.ts); the real build's notes are drafts, so it has neither.
// LL_FIXED_DIR (Story 5.5) overlays reviewed copies of chosen fixed texts (tests/fixtures/site-fixed): the
// Outlook explanation, so the fixture build has the Outlook pages (tests/e2e/outlook.spec.ts); the real
// build's explanation is a draft, so it has none.
// LL_LEARN_DIR (Story 6.1) points the Learn collections at synthetic reviewed Articles
// (tests/fixtures/site-learn/learn), so the fixture build has Learn Article pages
// (tests/e2e/learn-article.spec.ts); the real build has none yet. Story 6.8: the copy of
// official-vs-street-rates there adds `legalReviewed: true`, so the legal-reviewed path is built.
// PUBLIC_LL_FIXTURE_LOCALES (Story 7.2) switches Arabic and Russian on in this build only (site.config.ts),
// so every Content Page, 404 page and lang/dir is tested under /ar/ and /ru/
// (tests/e2e/locales-ar-ru.spec.ts). The real build keeps tr,en; scripts/check-locales.ts fails
// `npm run lint`/`npm run build` whenever it is set. Content without AR/RU text falls back (resolveTranslation).
// PUBLIC_LL_FIXTURE_ANALYTICS (Story 8.2) turns analytics on in this build only, so every fixture page
// carries the deferred Umami beacon (tests/e2e/analytics.spec.ts stubs it); the real build keeps
// `analytics: "none"`, and scripts/check-locales.ts fails lint/build whenever this is set too.
// PUBLIC_LL_FIXTURE_ADS and PUBLIC_LL_FIXTURE_DONATIONS (Story 8.3) each turn on only their own
// monetization flag in this build, so the Ad slots and the footer donation link (fake
// https://donate.example URL) are tested (tests/e2e/monetization.spec.ts); no ad script loads. The
// real build keeps both off, and scripts/check-locales.ts fails lint/build whenever either is set.
// Story 8.4: PUBLIC_LL_FIXTURE_ADS=on also selects the test-only fake consent adapter and a stub ad
// script on https://ads.example (consent origin https://consent.example). The fake adapter stays
// unarmed (no banner, no ad) unless a test sets window.__llFakeConsent (tests/e2e/consent.spec.ts).
const FIXTURE_ENV = {
  LL_DATA_DIR: "tests/fixtures/site-data",
  LL_EVENTS_DIR: "tests/fixtures/site-events/events",
  LL_PAGES_DIR: "tests/fixtures/site-pages",
  LL_UPCOMING_DIR: "tests/fixtures/site-upcoming/upcoming",
  LL_FIXED_DIR: "tests/fixtures/site-fixed",
  LL_LEARN_DIR: "tests/fixtures/site-learn/learn",
  LL_OUT_DIR: "dist-fixtures",
  LL_BUILD_NOW: "2026-11-30T09:00:00+03:00",
  PUBLIC_LL_FIXTURE_LOCALES: "ar,ru",
  PUBLIC_LL_FIXTURE_ANALYTICS: "umami",
  PUBLIC_LL_FIXTURE_ADS: "on",
  PUBLIC_LL_FIXTURE_DONATIONS: "on",
};

// Story 8.2 (D9): no test may ever reach the real Umami: the browser cannot resolve its host at all.
// tests/e2e/analytics.spec.ts serves a stub beacon with page.route, which answers before any lookup.
const UMAMI_HOST = new URL(siteConfig.umami.origin).hostname;
// Story 8.4: nor the fixture's reserved ad and consent hosts (tests/e2e/consent.spec.ts stubs them).
const BLOCKED_HOSTS = [UMAMI_HOST, "ads.example", "consent.example"];
const HOST_RESOLVER_RULES = BLOCKED_HOSTS.map((host) => `MAP ${host} ~NOTFOUND`).join(", ");

// Serves the already-built dist/ (run `npm run build` first); the fixture server builds its own.
export default defineConfig({
  testDir: "tests/e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], launchOptions: { args: [`--host-resolver-rules=${HOST_RESOLVER_RULES}`] } },
    },
  ],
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
    {
      // Checks the fixture Events, Upcoming notes and Learn Articles (as `npm run build` checks the real ones), builds (with the post-build
      // checks) then previews the fixture build. The env sets astro.config.mjs's outDir, the data dir
      // and the Events dir; check-upcoming reads LL_UPCOMING_DIR, LL_DATA_DIR and LL_BUILD_NOW from it; check-events, check-learn, check-dist and check-budgets get their dirs explicitly.
      // check-learn also gets EVENTS_DIR explicitly, for its linked-Event check (Story 6.7).
      // check-translations (Story 7.8) reads the LL_* dirs from the env, so it checks the fixture AR/RU files
      // (sources, reviewedAgainst hashes) and skips the review-log binding.
      // check-monetization (Story 8.3) checks the effective fixture donation URL.
      command: `EVENTS_DIR=${FIXTURE_ENV.LL_EVENTS_DIR} node scripts/check-events.ts && node scripts/check-upcoming.ts && LEARN_DIR=${FIXTURE_ENV.LL_LEARN_DIR} EVENTS_DIR=${FIXTURE_ENV.LL_EVENTS_DIR} node scripts/check-learn.ts && node scripts/check-translations.ts && node scripts/check-monetization.ts && npx astro build && node scripts/check-dist.mjs ${FIXTURE_ENV.LL_OUT_DIR} && node scripts/check-budgets.ts ${FIXTURE_ENV.LL_OUT_DIR} && npx astro preview --port ${FIXTURE_PORT} --ignore-lock`,
      url: `http://localhost:${FIXTURE_PORT}/tr/`,
      env: FIXTURE_ENV,
      // Always rebuild: a reused server could be serving a stale fixture build.
      reuseExistingServer: false,
      timeout: 240_000,
    },
  ],
});
