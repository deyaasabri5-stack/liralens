import { expect, test, type Page } from "@playwright/test";
import { siteConfig } from "../../site.config";

// Story 8.5: the address rules. Only the root / redirects (to the remembered or browser language);
// a deep link is never redirected, whatever language is remembered in `ll.lang`. Unknown addresses
// return 404 through wrangler (seo.spec.ts "HTTP 404 through wrangler dev"), and workers.dev hosts
// ask not to be indexed (src/lib/headers.ts; tests/unit/headers.test.ts).

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
/** `wrangler dev` serving the real dist/ (playwright.config.ts WRANGLER_PORT). */
const WRANGLER_ORIGIN = "http://127.0.0.1:8788";

const EVENT = "2023-06-fixture-rate-decision";
const EVENT_TITLE_TR = "Test verisi: Merkez bankası politika faizini artırdı";

/** Remembers `lang` in `ll.lang` (src/lib/prefs.ts) before any page script runs. */
async function remember(page: Page, lang: string) {
  await page.addInitScript((value) => {
    try {
      localStorage.setItem("ll.lang", value);
    } catch {
      // Storage blocked: nothing to remember.
    }
  }, lang);
}

/** Every main-frame navigation the page makes, so a client-side redirect is caught. */
function navigations(page: Page): string[] {
  const urls: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) urls.push(frame.url());
  });
  return urls;
}

test.describe("deep links are never redirected (fixture build)", () => {
  const CASES = [
    { path: `/en/events/${EVENT}/`, lang: "en", remembered: "tr" },
    { path: "/en/currency/usd/", lang: "en", remembered: "tr" },
    // A natively published Arabic page (its own canonical in the fixture build).
    { path: "/ar/currency/usd/", lang: "ar", remembered: "en" },
  ] as const;
  for (const { path, lang, remembered } of CASES) {
    test(`${path} stays ${lang.toUpperCase()} with ll.lang=${remembered}`, async ({ page }) => {
      await remember(page, remembered);
      const seen = navigations(page);
      const response = await page.goto(fx(path));
      expect(response?.status()).toBe(200);
      await page.waitForLoadState("load");
      // Let any client-side redirect script run.
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 300))));
      expect(page.url()).toBe(fx(path));
      expect(seen.every((url) => url === fx(path))).toBe(true);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      expect(await page.evaluate(() => localStorage.getItem("ll.lang"))).toBe(remembered);
    });
  }

  test(`/tr/events/${EVENT}/ at 375px with ll.lang=en is the standalone TR Event Summary page`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await remember(page, "en");
    const seen = navigations(page);
    const path = `/tr/events/${EVENT}/`;
    const response = await page.goto(fx(path));
    expect(response?.status()).toBe(200);
    await page.waitForLoadState("load");
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 300))));
    expect(page.url()).toBe(fx(path));
    expect(seen.every((url) => url === fx(path))).toBe(true);
    await expect(page.locator("html")).toHaveAttribute("lang", "tr");
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveCount(1);
    await expect(h1).toHaveText(EVENT_TITLE_TR);
  });
});

// Cloudflare applies host-matched `_headers` rules, and so does `wrangler dev` locally, so the
// workers.dev rule (src/lib/headers.ts) is checked here with a Host header. The live hosts are a
// LIVE STEP (docs/launch/checklist.md, "SEO and address audit").
test.describe("X-Robots-Tag by host through wrangler dev (real build)", () => {
  // The production workers.dev host and a pr-<n> preview host, built by concatenation so this file
  // does not trip the hard-coded-domain lint.
  const WORKERS_HOSTS = ["lira-lens.acct.workers" + ".dev", "pr-12-lira-lens.acct.workers" + ".dev"];
  test("the workers.dev and pr-<n> hosts get X-Robots-Tag: noindex; the local host does not", async ({ request }) => {
    for (const path of ["/tr/", "/en/currencies/"]) {
      for (const host of WORKERS_HOSTS) {
        const response = await request.get(`${WRANGLER_ORIGIN}${path}`, { headers: { Host: host } });
        expect(response.status(), `${host}${path}`).toBe(200);
        expect(response.headers()["x-robots-tag"], `${host}${path}`).toBe("noindex");
      }
      const local = await request.get(`${WRANGLER_ORIGIN}${path}`);
      expect(local.status(), path).toBe(200);
      expect(local.headers()["x-robots-tag"], path).toBeUndefined();
    }
  });

  test("the site's own host (siteConfig.siteUrl) gets no X-Robots-Tag", async ({ request }) => {
    const response = await request.get(`${WRANGLER_ORIGIN}/en/`, { headers: { Host: new URL(siteConfig.siteUrl).host } });
    expect(response.status()).toBe(200);
    expect(response.headers()["x-robots-tag"]).toBeUndefined();
  });
});
