import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { siteConfig } from "../../site.config.ts";

// Story 8.11: the go-live smoke run against a deployed site (docs/launch/go-live.md). Run by hand with
// `SMOKE_BASE_URL=https://<domain> npm run smoke:prod` right after the production deploy. It is not
// part of `npm run test:e2e` (testDir tests/e2e), CI or deploy, because it reaches the live site.
//
// For every enabled locale it opens one page of every indexed template (read from the live sitemap)
// plus the root and a not-found address, and checks: the HTTP status, `<html lang>`, the Disclaimer is
// the last element of the footer and the footer the last element of the body, and that no cookie is
// set. It also converts USD/TRY on Home (result, Rate Date and Data Source in the caption), waits for
// the USD History Chart to draw, opens the first Event Summary from the Events list, and (unless
// SMOKE_EXPECT_UMAMI=0) waits for the Umami pageview request to be accepted with a 2xx answer.

const BASE = (process.env.SMOKE_BASE_URL ?? "").replace(/\/+$/, "");
const EXPECT_UMAMI = process.env.SMOKE_EXPECT_UMAMI !== "0";
const LANGS: readonly string[] = siteConfig.locales.enabled;
const NOT_FOUND = "smoke-check-not-found";

const url = (path: string) => `${BASE}${path}`;

/** The template of a site path: `home`, `currency/*`, `events`, `events/*`, …; null for the root. */
function templateOf(path: string): { lang: string; template: string } | null {
  const parts = path.split("/").filter((p) => p !== "");
  const [lang, section, slug] = parts;
  if (lang === undefined) return null;
  if (section === undefined) return { lang, template: "home" };
  return { lang, template: slug === undefined ? section : `${section}/*` };
}

/** Every page path in the live sitemap (the `<loc>` hosts are ignored: paths are read against BASE). */
async function sitemapPaths(request: APIRequestContext): Promise<string[]> {
  const index = await request.get(url("/sitemap-index.xml"));
  expect(index.status(), "sitemap-index.xml").toBe(200);
  const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1] ?? "").pathname);
  const paths: string[] = [];
  for (const sitemap of locs(await index.text())) {
    const res = await request.get(url(sitemap));
    expect(res.status(), sitemap).toBe(200);
    paths.push(...locs(await res.text()));
  }
  return paths;
}

/** One path per (enabled locale, template), in sitemap order. */
function onePerTemplate(paths: readonly string[]): string[] {
  const seen = new Map<string, string>();
  for (const p of paths) {
    const t = templateOf(p);
    if (t === null || !LANGS.includes(t.lang)) continue;
    const key = `${t.lang} ${t.template}`;
    if (!seen.has(key)) seen.set(key, p);
  }
  return [...seen.values()];
}

/** The shell checks every page must pass. */
async function expectShell(page: Page, lang: string | null): Promise<void> {
  if (lang !== null) await expect(page.locator("html")).toHaveAttribute("lang", lang);
  await expect(page.locator("[data-disclaimer]")).toHaveCount(1);
  const last = await page.evaluate(() => {
    const footer = document.querySelector("body > footer");
    const disclaimer = document.querySelector("[data-disclaimer]");
    // Scripts and the consent banner (a fixed overlay, present only with ads on) may follow the footer.
    const bodyChildren = [...document.body.children].filter((el) => el.tagName !== "SCRIPT" && !el.classList.contains("consent-banner"));
    return footer !== null && disclaimer !== null && footer.lastElementChild === disclaimer && bodyChildren.at(-1) === footer;
  });
  expect(last, "the Disclaimer is the last element of the footer, and the footer the last of the body").toBe(true);
}

test.describe(`production smoke run on ${BASE || "(SMOKE_BASE_URL not set)"}`, () => {
  test.beforeAll(() => {
    if (!/^https?:\/\/[^/]+$/.test(BASE)) throw new Error("Set SMOKE_BASE_URL to the site origin, e.g. SMOKE_BASE_URL=https://<domain> npm run smoke:prod");
  });

  test("every template in every enabled locale: status, lang, Disclaimer last, zero cookies", async ({ page, request, context }) => {
    const paths = onePerTemplate(await sitemapPaths(request));
    for (const lang of LANGS) expect(paths, `the sitemap lists /${lang}/`).toContain(`/${lang}/`);
    for (const path of paths) {
      const res = await page.goto(url(path));
      expect(res?.status(), path).toBe(200);
      await expectShell(page, templateOf(path)?.lang ?? null);
    }
    const root = await page.goto(url("/"));
    expect(root?.status(), "/").toBe(200);
    for (const lang of LANGS) {
      const res = await page.goto(url(`/${lang}/${NOT_FOUND}/`));
      expect(res?.status(), `/${lang}/${NOT_FOUND}/`).toBe(404);
      await expectShell(page, lang);
    }
    expect(await context.cookies(), "cookies set by the site").toEqual([]);
  });

  for (const lang of LANGS) {
    test(`/${lang}/: the Converter shows USD/TRY with its Rate Date and Data Source`, async ({ page }) => {
      const res = await page.goto(url(`/${lang}/`));
      expect(res?.status()).toBe(200);
      await expect(page.locator("[data-converter] [data-result]")).toHaveText(/USD\s*=\s*[\d.,]+\s*TRY/);
      const caption = page.locator("[data-converter] [data-caption]");
      await expect(caption).toContainText(/TCMB EVDS|ECB/);
      await expect(caption).toContainText(/\b20\d\d\b/);
    });

    test(`/${lang}/currency/usd/: the History Chart draws`, async ({ page }) => {
      const res = await page.goto(url(`/${lang}/currency/usd/`));
      expect(res?.status()).toBe(200);
      const chart = page.locator("[data-rate-chart]");
      await chart.scrollIntoViewIfNeeded();
      await expect(chart).toHaveAttribute("data-drawn-range", /.+/, { timeout: 15_000 });
    });

    test(`/${lang}/events/: an Event Summary opens`, async ({ page }) => {
      const res = await page.goto(url(`/${lang}/events/`));
      expect(res?.status()).toBe(200);
      const first = page.locator(".events-list__link").first();
      await expect(first).toBeVisible();
      await first.click();
      await expect(page).toHaveURL(new RegExp(`/${lang}/events/[^/]+/$`));
      await expect(page.locator("h1")).toBeVisible();
      await expect(page.locator("[data-event-body]")).toBeVisible();
    });
  }

  test("the Umami pageview is sent and accepted", async ({ page }) => {
    test.skip(!EXPECT_UMAMI, "SMOKE_EXPECT_UMAMI=0");
    const accepted = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/api/send") && r.request().method() === "POST", { timeout: 20_000 });
    await page.goto(url(`/${LANGS[0] ?? "tr"}/`));
    const res = await accepted;
    expect(res.status(), `${res.url()} answered`).toBeGreaterThanOrEqual(200);
    expect(res.status()).toBeLessThan(300);
  });
});
