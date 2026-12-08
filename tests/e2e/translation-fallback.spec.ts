import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { siteConfig } from "../../site.config";

// Story 7.4: the translation fallback, the not-an-official-translation line and SEO for Arabic and
// Russian. Runs against the fixture build, where PUBLIC_LL_FIXTURE_LOCALES=ar,ru (playwright.config.ts)
// enables both and tests/fixtures/site-fixed/translation-notice gives the line a reviewed English
// text. Only two fixture Events have a reviewed fixture ar.md and ru.md (Stories 7.9 and 7.10:
// 2025-03-fixture-rate-decision and 2024-08-fixture-unclear-move, tested in
// tests/e2e/events-upcoming-ar.spec.ts and events-upcoming-ru.spec.ts); EVENT below has neither, so
// its /ar/ and /ru/ pages fall back to English. The real build's side (TR/EN only) is in
// tests/e2e/seo.spec.ts. Keep FIXTURE_ORIGIN in sync with FIXTURE_PORT in playwright.config.ts.
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
const SITE = siteConfig.siteUrl.replace(/\/+$/, "");

/** A fixture Event with tr.md and en.md only (keep it without ar.md/ru.md: it is the fallback case). */
const EVENT = "2023-06-fixture-rate-decision";

/**
 * The fixture Events with a reviewed fixture ar.md (Story 7.9) and ru.md (Story 7.10); every other
 * AR/RU Event page falls back.
 */
const NATIVE_EVENTS = ["2025-03-fixture-rate-decision", "2024-08-fixture-unclear-move"];

type Dict = Record<string, string>;
const readDict = (lang: string): Dict =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../src/i18n/${lang}.json`, import.meta.url)), "utf8"));

const LANGS = [
  { code: "ar", dir: "rtl", dict: readDict("ar") },
  { code: "ru", dir: "ltr", dict: readDict("ru") },
] as const;

/** One page per template, as a path below `/{lang}/` (as tests/e2e/locales-ar-ru.spec.ts), plus 404. */
const TEMPLATES = [
  "",
  "currencies/",
  "currency/usd/",
  "currency/basket/",
  "lira/",
  "events/",
  `events/${EVENT}/`,
  "learn/",
  "learn/fixture-both-languages/",
  "outlook/usd/",
  "ahead/",
  "about/",
  "privacy/",
  "terms/",
  "sources/",
  "404.html",
] as const;

/** Every `<loc>` in the fixture build's sitemaps. */
async function sitemapLocs(request: APIRequestContext): Promise<string[]> {
  const index = await request.get(fx("/sitemap-index.xml"));
  expect(index.status()).toBe(200);
  const sitemaps = [...(await index.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
  const locs: string[] = [];
  for (const loc of sitemaps) {
    const sitemap = await request.get(fx(new URL(loc).pathname));
    expect(sitemap.status()).toBe(200);
    locs.push(...[...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!));
  }
  return locs;
}

const alternatesOf = (page: Page) =>
  page
    .locator("head link[rel=alternate][hreflang]")
    .evaluateAll((els) => Object.fromEntries(els.map((el) => [el.getAttribute("hreflang"), el.getAttribute("href")])));

/** The site footer's element children, as `line` / `disclaimer` / `other`. */
const footerChildren = (page: Page) =>
  page
    .locator("body > footer")
    .evaluate((footer) =>
      [...footer.children].map((el) =>
        el.hasAttribute("data-unofficial-translation") ? "line" : el.hasAttribute("data-disclaimer") ? "disclaimer" : "other",
      ),
    );

for (const { code, dir, dict } of LANGS) {
  test.describe(`/${code}/ fallback and SEO in the fixture build`, () => {
    test(`untranslated Event /${code}/events/{id}/: English content, ${code} shell, notice links to Turkish`, async ({ page }) => {
      const res = await page.goto(fx(`/${code}/events/${EVENT}/`));
      expect(res?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", code);
      await expect(page.locator("html")).toHaveAttribute("dir", dir);

      // The fallback block is English, left to right, also on the Arabic page.
      const title = page.locator(".event-summary__title");
      await expect(title).toHaveAttribute("lang", "en");
      await expect(title).toHaveAttribute("dir", "ltr");
      await expect(title).toContainText("Fixture: the central bank raises its policy rate");
      const body = page.locator("[data-event-body]");
      await expect(body).toHaveAttribute("lang", "en");
      await expect(body).toHaveAttribute("dir", "ltr");

      // The notice: in the Interface Language, a status, linking to the same Event in Turkish.
      const notice = page.locator("[data-translation-notice]");
      await expect(notice).toHaveCount(1);
      await expect(notice).toHaveAttribute("role", "status");
      await expect(notice).toContainText(dict["TranslationNotice.notYet"]!.replace("{language}", code === "ar" ? `\u2068${dict[`LanguageName.${code}`]!}\u2069` : dict[`LanguageName.${code}`]!));
      await expect(notice).toContainText(dict["TranslationNotice.showOther"]!.replace("{language}", code === "ar" ? `\u2068${dict["LanguageName.en"]!}\u2069` : dict["LanguageName.en"]!));
      const link = notice.locator("a");
      await expect(link).toHaveAttribute("href", `/tr/events/${EVENT}/`);
      await expect(link).toHaveAttribute("hreflang", "tr");
      await expect(link).toHaveAttribute("lang", "tr");
      await expect(link).toHaveText("Türkçe");

      // The shell stays in the Interface Language.
      await expect(page.getByRole("navigation", { name: dict["Nav.main"], exact: true })).toBeVisible();

      // SEO: canonical to the English page, and no hreflang at all.
      await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute("href", `${SITE}/en/events/${EVENT}/`);
      expect(await alternatesOf(page)).toEqual({});
    });

    test(`native /${code}/currency/usd/: own canonical, four hreflang plus x-default`, async ({ page }) => {
      await page.goto(fx(`/${code}/currency/usd/`));
      await expect(page.locator("[data-translation-notice]")).toHaveCount(0);
      await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute("href", `${SITE}/${code}/currency/usd/`);
      expect(await alternatesOf(page)).toEqual({
        tr: `${SITE}/tr/currency/usd/`,
        en: `${SITE}/en/currency/usd/`,
        ar: `${SITE}/ar/currency/usd/`,
        ru: `${SITE}/ru/currency/usd/`,
        "x-default": `${SITE}/`,
      });
      const pageTitle = await page.title();
      expect(pageTitle.endsWith(` · ${dict["Site.name"]}`), pageTitle).toBe(true);
    });

    for (const template of TEMPLATES) {
      test(`/${code}/${template} has the not-an-official-translation line just before the Disclaimer`, async ({ page }) => {
        await page.goto(fx(`/${code}/${template}`));
        await expect(page.locator("html")).toHaveAttribute("lang", code);
        await expect(page.locator("[data-unofficial-translation]")).toHaveCount(1);
        const children = await footerChildren(page);
        expect(children.at(-1)).toBe("disclaimer");
        expect(children.at(-2)).toBe("line");
        expect(children.filter((c) => c === "line")).toHaveLength(1);
        // While the AR/RU drafts are unreviewed, the line shows the English text, marked as such.
        const line = page.locator("[data-unofficial-translation]");
        await expect(line).toHaveAttribute("lang", "en");
        await expect(line).toHaveAttribute("dir", "ltr");
        await expect(line).toContainText("Translations of TCMB data and texts on this site are not official translations.");
        await expect(line).toBeVisible();
      });
    }
  });
}

for (const code of ["tr", "en"] as const) {
  for (const template of TEMPLATES) {
    test(`/${code}/${template} has no not-an-official-translation line`, async ({ page }) => {
      const res = await page.goto(fx(`/${code}/${template}`));
      expect(res?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", code);
      await expect(page.locator("[data-disclaimer]")).toHaveCount(1);
      await expect(page.locator("[data-unofficial-translation]")).toHaveCount(0);
    });
  }
}

for (const path of ["/", "/404.html"]) {
  test(`root ${path} has no not-an-official-translation line`, async ({ page }) => {
    await page.goto(fx(path));
    await expect(page.locator("[data-disclaimer]")).toHaveCount(1);
    await expect(page.locator("[data-unofficial-translation]")).toHaveCount(0);
  });
}

test("the sitemap lists native AR/RU pages and leaves out the fallback Event pages", async ({ request }) => {
  const locs = await sitemapLocs(request);
  for (const code of ["ar", "ru"]) {
    expect(locs).toContain(`${SITE}/${code}/`);
    expect(locs).toContain(`${SITE}/${code}/currency/usd/`);
    expect(locs).not.toContain(`${SITE}/${code}/events/${EVENT}/`);
  }
  expect(locs).toContain(`${SITE}/en/events/${EVENT}/`);
  expect(locs).toContain(`${SITE}/tr/events/${EVENT}/`);
  // No fallback Event page of AR/RU is listed at all: only the natively translated Arabic and
  // Russian ones (Story 7.9 and 7.10 fixture translations).
  expect(locs.filter((l) => /\/(ar|ru)\/events\/[^/]+\/$/.test(l)).sort()).toEqual(
    ["ar", "ru"].flatMap((code) => NATIVE_EVENTS.map((id) => `${SITE}/${code}/events/${id}/`)).sort(),
  );
});

test("the native Arabic Currency page in the sitemap has an Arabic <title>", async ({ page }) => {
  await page.goto(fx("/ar/currency/usd/"));
  // Arabic script in the page part of the title (the wordmark stays Latin).
  expect(await page.title()).toMatch(/[؀-ۿ]/);
});
