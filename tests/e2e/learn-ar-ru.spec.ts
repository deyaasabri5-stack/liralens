import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { siteConfig } from "../../site.config";

// Story 7.11: native Arabic and Russian Learn Articles, proven on the fixture build
// (PUBLIC_LL_FIXTURE_LOCALES=ar,ru in playwright.config.ts). Only the synthetic
// tests/fixtures/site-learn/learn/fixture-both-languages has a reviewed fixture ar.md and ru.md (D5);
// every other fixture Article (the reviewed copies of the real ones, fixture-english-only) has none,
// so its /ar/ and /ru/ pages fall back to English. The real AR/RU drafts are unreviewed and never
// built (the real build is TR/EN: locales-ar-ru.spec.ts). Keep FIXTURE_ORIGIN in sync with
// FIXTURE_PORT in playwright.config.ts.
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
const SITE = siteConfig.siteUrl;

const BOTH = "fixture-both-languages";
/** A fixture Article with no ar.md/ru.md (the reviewed copy of a real one): the fallback case. */
const FALLBACK = "what-moves-a-currency";
const UNPUBLISHED = ["fixture-unpublished", "fixture-legal-pending"];

type Dict = Record<string, string>;
const readDict = (lang: string): Dict =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../src/i18n/${lang}.json`, import.meta.url)), "utf8"));

const FSI = "⁨";
const PDI = "⁩";
const NON_LATIN_DIGITS = /[٠-٩۰-۹]/;
const ISOLATES = /[⁦-⁩]/;

const CASES = [
  {
    lang: "ar",
    dir: "rtl",
    dict: readDict("ar"),
    title: "بيانات اختبار: ما الذي يحرّك العملة",
    bodyText: "هذه مقالة اختبارية مصطنعة",
    section: "ما تُظهره البيانات",
    correction: "أُعيدت صياغة جملة عن التقرير الاختباري.",
    month: "نوفمبر",
    // Source titles and outlets are English: lang="en" plus dir="ltr" on the RTL page.
    sourceAttrs: { titleLang: "en", titleDir: "ltr" },
  },
  {
    lang: "ru",
    dir: "ltr",
    dict: readDict("ru"),
    title: "Тестовые данные: что движет валютой",
    bodyText: "Это синтетическая тестовая статья",
    section: "Что показывают данные",
    correction: "Предложение о тестовом отчёте было переформулировано.",
    month: "нояб",
    sourceAttrs: { titleLang: "en", titleDir: null },
  },
] as const;

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

const cpiChart = (page: Page) => page.locator('[data-series-chart][data-series="cpi-yoy"]');

/** Every `<loc>` in the fixture build's sitemaps. */
async function sitemapLocs(request: APIRequestContext): Promise<string[]> {
  const index = await request.get(fx("/sitemap-index.xml"));
  expect(index.status()).toBe(200);
  const sitemaps = [...(await index.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
  const locs: string[] = [];
  for (const loc of sitemaps) {
    const sitemap = await request.get(fx(new URL(loc).pathname));
    locs.push(...[...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!));
  }
  return locs;
}

for (const c of CASES) {
  const path = `/${c.lang}/learn/${BOTH}/`;

  test.describe(`native ${c.lang} Learn Article (fixture)`, () => {
    test(`${path}: native title, body and correction, no notice, citations, sources with lang`, async ({ page }) => {
      const res = await page.goto(fx(path));
      expect(res?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", c.lang);
      await expect(page.locator("html")).toHaveAttribute("dir", c.dir);
      await expect(page).toHaveTitle(`${c.title} · ${c.dict["Site.name"]}`);
      await expect(page.locator("h1")).toHaveCount(1);
      const h1 = page.getByRole("heading", { level: 1 });
      await expect(h1).toHaveText(c.title);
      expect(await h1.getAttribute("lang")).toBeNull();
      const body = page.locator("[data-learn-body]");
      await expect(body).toContainText(c.bodyText);
      expect(await body.getAttribute("lang")).toBeNull();
      await expect(body.locator("h2")).toHaveText(c.section);
      await expect(page.locator("[data-translation-notice]")).toHaveCount(0);
      await expect(page.locator("[data-correction-notes] li")).toContainText(c.correction);

      // Inline citations: underlined, ↗ hidden from AT, new tab, localized hidden text.
      const cites = page.locator("[data-learn-body] a.cite");
      await expect(cites).toHaveCount(2);
      for (const cite of await cites.all()) {
        await expect(cite).toHaveAttribute("target", "_blank");
        await expect(cite).toHaveAttribute("rel", "noopener noreferrer");
        await expect(cite.locator(".cite__mark")).toHaveText("↗");
        await expect(cite.locator(".cite__mark")).toHaveAttribute("aria-hidden", "true");
        await expect(cite.locator(".visually-hidden")).toHaveText(` (${c.dict["Learn.opensNewTab"]})`);
        expect(await cite.evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain("underline");
      }
      await expect(page.locator('[data-learn-body] a[href^="#src-"]')).toHaveCount(0);

      // Sources: the English titles and outlets carry lang="en" (and dir="ltr" on the Arabic page).
      await expect(page.getByRole("heading", { level: 2, name: c.dict["Learn.sources"] })).toBeVisible();
      const rows = await page.locator("[data-learn-sources] > li").evaluateAll((els) =>
        els.map((li) => {
          const title = li.querySelector(".event-sources__title")!;
          return { titleLang: title.getAttribute("lang"), titleDir: title.getAttribute("dir") };
        }),
      );
      expect(rows).toHaveLength(2);
      for (const r of rows) expect(r).toEqual(c.sourceAttrs);

      // hreflang: all four native languages plus x-default; canonical is the page itself.
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE}${path}`);
      const hreflangs = await page.locator('link[rel="alternate"][hreflang]').evaluateAll((els) => els.map((el) => el.getAttribute("hreflang")));
      expect(hreflangs).toEqual(["tr", "en", "ar", "ru", "x-default"]);
    });

    test(`${path}: localized chart credit, text summary, View as table${c.lang === "ar" ? ", Arabic chart rules" : ""}`, async ({ page }) => {
      await page.goto(fx(path));
      const chart = cpiChart(page);
      await chart.scrollIntoViewIfNeeded();
      await expect(chart).toHaveAttribute("data-series-state", "drawn");
      await expect(chart.getByRole("heading", { level: 2 })).toHaveText(c.dict["SeriesChart.nameCpiYoy"]!);
      const caption = chart.locator("[data-series-caption]");
      await expect(caption).toContainText("TCMB EVDS");
      await expect(caption).toContainText(c.month);
      const summary = chart.locator("[data-series-summary]");
      await expect(summary).toContainText(c.dict["SeriesChart.summaryLatest"]!.split(/\{(?:value|month)\}/)[0]!.trim());
      await expect(summary).toContainText(c.month);
      await expect(summary).not.toHaveText(NON_LATIN_DIGITS);

      const toggle = chart.getByRole("button", { name: c.dict["Chart.viewTable"] });
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      const table = page.locator(`#${await toggle.getAttribute("aria-controls")} table`);
      await expect(table.locator("thead th")).toHaveText([c.dict["SeriesChart.colMonth"]!, c.dict["SeriesChart.colValue"]!]);
      await expect(table.locator("tbody tr")).toHaveCount(12);

      const plot = chart.locator("[data-series-plot]");
      await expect(plot).toHaveAttribute("dir", "ltr");
      if (c.lang === "ar") {
        // Story 7.6: the text parts read RTL with numbers isolated; ticks are Western digits.
        expect(await summary.evaluate((el) => getComputedStyle(el).direction)).toBe("rtl");
        await expect(summary).toHaveText(new RegExp(`${FSI}[^${PDI}]*\\d[^${PDI}]*${PDI}`));
        const ticks = await plot.locator("svg [aria-label$='-axis tick label'] text").allTextContents();
        expect(ticks.length).toBeGreaterThan(1);
        for (const tick of ticks) {
          expect(tick).toMatch(/\d/);
          expect(tick).not.toMatch(NON_LATIN_DIGITS);
          expect(tick).not.toMatch(ISOLATES);
        }
      }
    });

    test(`${path}: axe clean`, async ({ page }) => {
      await page.goto(fx(path));
      await cpiChart(page).scrollIntoViewIfNeeded();
      await expect(cpiChart(page)).toHaveAttribute("data-series-state", "drawn");
      await expectNoAxeViolations(page);
    });
  });

  test.describe(`${c.lang} Learn fallback and index (fixture)`, () => {
    test(`/${c.lang}/learn/${FALLBACK}/: English text with its lang, and the missing-translation notice`, async ({ page }) => {
      const res = await page.goto(fx(`/${c.lang}/learn/${FALLBACK}/`));
      expect(res?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("dir", c.dir);
      const h1 = page.getByRole("heading", { level: 1 });
      await expect(h1).toHaveText("What moves a currency?");
      await expect(h1).toHaveAttribute("lang", "en");
      await expect(page.locator("[data-learn-body]")).toHaveAttribute("lang", "en");
      if (c.lang === "ar") await expect(page.locator("[data-learn-body]")).toHaveAttribute("dir", "ltr");
      await expect(page.locator("[data-translation-notice]")).toBeVisible();
      await expect(page.locator("[data-translation-notice] a")).toHaveAttribute("href", `/tr/learn/${FALLBACK}/`);
    });

    test(`/${c.lang}/learn/: lists every published fixture Article, the translated one with its native title`, async ({ page }) => {
      await page.goto(fx("/en/learn/"));
      const enHrefs = await page.locator("a.learn-card").evaluateAll((els) => els.map((el) => el.getAttribute("href")!));
      expect(enHrefs.length).toBeGreaterThan(2);
      await page.goto(fx(`/${c.lang}/learn/`));
      const hrefs = await page.locator("a.learn-card").evaluateAll((els) => els.map((el) => el.getAttribute("href")!));
      expect(hrefs).toEqual(enHrefs.map((h) => h.replace(/^\/en\//, `/${c.lang}/`)));
      for (const id of UNPUBLISHED) await expect(page.locator(`a[href*="/learn/${id}/"]`)).toHaveCount(0);
      const native = page.locator(`[data-learn-card="${BOTH}"]`);
      await expect(native.locator("h2")).toHaveText(c.title);
      expect(await native.locator("h2").getAttribute("lang")).toBeNull();
      await expect(native.locator("[data-learn-lang-tag]")).toHaveCount(0);
      // Every other card is shown through the fallback, with its language tag.
      const fallback = page.locator(`[data-learn-card="${FALLBACK}"]`);
      await expect(fallback.locator("[data-learn-lang-tag]")).toHaveAttribute("lang", "en");
      await expect(fallback.locator("h2")).toHaveAttribute("lang", "en");
    });
  });
}

test("the sitemap lists the native AR/RU Learn Article and leaves out the fallback ones", async ({ request }) => {
  const locs = await sitemapLocs(request);
  for (const code of ["ar", "ru"]) {
    expect(locs).toContain(`${SITE}/${code}/learn/${BOTH}/`);
    expect(locs).not.toContain(`${SITE}/${code}/learn/${FALLBACK}/`);
  }
  expect(locs.filter((l) => /\/(ar|ru)\/learn\/[^/]+\/$/.test(l)).sort()).toEqual([`${SITE}/ar/learn/${BOTH}/`, `${SITE}/ru/learn/${BOTH}/`]);
});
