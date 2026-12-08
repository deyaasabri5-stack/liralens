import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { siteConfig } from "../../site.config";

// Story 6.1: the Learn Article page. Built only in the fixture build (synthetic Articles from
// tests/fixtures/site-learn/learn, LL_LEARN_DIR in playwright.config.ts, next to the reviewed copies
// of the real ones that learn-real-articles.spec.ts checks); the real build has no
// published Article, so through wrangler dev every Learn address is a 404.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
/** `wrangler dev` serving the real dist/ (playwright.config.ts WRANGLER_PORT). */
const WRANGLER_ORIGIN = "http://127.0.0.1:8788";
/** The public origin the build writes into canonical and hreflang links (site.config.ts). */
const SITE = siteConfig.siteUrl;

const BOTH = "fixture-both-languages";
const EN_ONLY = "fixture-english-only";
const UNPUBLISHED = ["fixture-unpublished", "fixture-legal-pending"];

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

async function noSidewaysScroll(page: Page): Promise<void> {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

async function disclaimerIsLast(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const footer = document.querySelector("body > footer")!;
    const d = document.querySelector("[data-disclaimer]")!;
    return d.parentElement === footer && footer.lastElementChild === d;
  });
}

const CASES = [
  {
    lang: "en",
    title: "Fixture: what moves a currency",
    description: "A synthetic test article about what moves a currency, with sources.",
    sources: "Sources",
    newTab: " (opens in a new tab)",
    accessed: ["Accessed 2 Nov 2026", "Accessed 3 Nov 2026"],
    correction: "Corrected on 20 Nov 2026: A sentence about the fixture report was reworded.",
    section: "What the data shows",
    report: "Report an error",
  },
  {
    lang: "tr",
    title: "Test verisi: Bir para birimini ne etkiler",
    description: "Bir para birimini neyin etkilediğine dair kaynaklı, sentetik bir test makalesi.",
    sources: "Kaynaklar",
    newTab: " (yeni sekmede açılır)",
    accessed: ["Erişim: 2 Kasım 2026", "Erişim: 3 Kasım 2026"],
    correction: "20 Kasım 2026 tarihinde düzeltildi: Test raporuyla ilgili bir cümle yeniden yazıldı.",
    section: "Veriler ne gösteriyor",
    report: "Hata bildir",
  },
] as const;

test.describe("Learn Article page (fixture build)", () => {
  for (const c of CASES) {
    const path = `/${c.lang}/learn/${BOTH}/`;

    test(`${path}: h1, title, correction, citations, Sources rows, Report an error, Disclaimer last`, async ({ page }) => {
      await page.goto(fx(path));
      await expect(page).toHaveTitle(`${c.title} · Lira Lens`);
      await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", c.description);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.title);
      await expect(page.locator("[data-translation-notice]")).toHaveCount(0);

      // The dated correction, directly under the title.
      const notes = page.locator("[data-correction-notes]");
      await expect(notes.locator("li")).toHaveText([c.correction]);
      expect(await notes.evaluate((el) => el.previousElementSibling?.tagName)).toBe("H1");

      // A ## section is an h2 in the body.
      await expect(page.locator("[data-learn-body] h2")).toHaveText(c.section);

      // Inline citations: external, new tab, ↗ hidden from AT, visually hidden text, underlined.
      const cites = page.locator("[data-learn-body] a.cite");
      await expect(cites).toHaveCount(2);
      await expect(cites.first()).toHaveAttribute("href", "https://example.org/fixture/learn-official");
      await expect(cites.nth(1)).toHaveAttribute("href", "https://example.org/fixture/learn-data?a=1&b=2");
      for (const cite of await cites.all()) {
        await expect(cite).toHaveAttribute("target", "_blank");
        await expect(cite).toHaveAttribute("rel", "noopener noreferrer");
        await expect(cite.locator(".cite__mark")).toHaveText("↗");
        await expect(cite.locator(".cite__mark")).toHaveAttribute("aria-hidden", "true");
        await expect(cite.locator(".visually-hidden")).toHaveText(c.newTab);
        expect(await cite.evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain("underline");
      }
      await expect(page.locator('[data-learn-body] a[href^="#src-"]')).toHaveCount(0);

      // Sources: one row per source, title + outlet + accessed date, ≥ 44px, new tab.
      await expect(page.getByRole("heading", { level: 2, name: c.sources })).toBeVisible();
      const rows = page.locator("[data-learn-sources] > li");
      await expect(rows).toHaveCount(2);
      await expect(rows.first()).toContainText("Fixture official report");
      await expect(rows.first()).toContainText("Fixture Central Bank");
      for (const [i, accessed] of c.accessed.entries()) await expect(rows.nth(i)).toContainText(accessed);
      for (const link of await rows.locator("a").all()) {
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link.locator(".visually-hidden")).toHaveText(c.newTab);
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }

      // Report an error: the last element of the page content, naming this address.
      const report = page.locator("[data-report-error]");
      await expect(report).toHaveText(c.report);
      const href = decodeURIComponent((await report.getAttribute("href"))!);
      expect(href.startsWith("mailto:")).toBe(true);
      expect(href).toContain(`${SITE}${path}`);
      expect(await report.evaluate((el) => el.closest(".learn-page")?.lastElementChild === el.parentElement)).toBe(true);
      expect(await disclaimerIsLast(page)).toBe(true);

      // hreflang: every native language plus x-default; canonical is the page itself. Story 7.11:
      // the Article also has reviewed fixture ar.md and ru.md (tests/e2e/learn-ar-ru.spec.ts).
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE}${path}`);
      const hreflangs = await page.locator('link[rel="alternate"][hreflang]').evaluateAll((els) =>
        els.map((el) => `${el.getAttribute("hreflang")} ${el.getAttribute("href")}`),
      );
      expect(hreflangs).toEqual([
        `tr ${SITE}/tr/learn/${BOTH}/`,
        `en ${SITE}/en/learn/${BOTH}/`,
        `ar ${SITE}/ar/learn/${BOTH}/`,
        `ru ${SITE}/ru/learn/${BOTH}/`,
        `x-default ${SITE}/`,
      ]);
    });

    for (const scheme of ["light", "dark"] as const) {
      for (const v of [
        { name: "320px", width: 320, height: 640 },
        { name: "desktop", width: 1280, height: 800 },
      ]) {
        test(`${path}: axe clean at ${v.name} in ${scheme} mode`, async ({ page }) => {
          await page.setViewportSize({ width: v.width, height: v.height });
          await page.emulateMedia({ colorScheme: scheme });
          await page.goto(fx(path));
          await expectNoAxeViolations(page);
        });
      }
    }

    for (const v of [
      { name: "320px", width: 320, height: 640 },
      // 400% zoom of a 1280px viewport: 320 CSS px wide.
      { name: "400% zoom", width: 320, height: 256 },
    ]) {
      test(`${path}: no sideways scroll at ${v.name}`, async ({ page }) => {
        await page.setViewportSize({ width: v.width, height: v.height });
        await page.goto(fx(path));
        await noSidewaysScroll(page);
      });
    }
  }

  test(`/tr/learn/${EN_ONLY}/: EN fallback with the notice, switch link, canonical to EN, no hreflang`, async ({ page }) => {
    await page.goto(fx(`/tr/learn/${EN_ONLY}/`));
    await expect(page.locator("html")).toHaveAttribute("lang", "tr");
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveText("Fixture: an English-only article");
    await expect(page.locator("h1")).toHaveAttribute("lang", "en");
    await expect(page.locator("[data-learn-body]")).toHaveAttribute("lang", "en");
    await expect(page.locator("[data-learn-body]")).toHaveAttribute("dir", "ltr");
    await expect(page.locator("[data-translation-notice]")).toBeVisible();
    await expect(page.locator("[data-translation-notice] a")).toHaveAttribute("href", `/en/learn/${EN_ONLY}/`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE}/en/learn/${EN_ONLY}/`);
    await expect(page.locator('link[rel="alternate"][hreflang]')).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 2, name: "Kaynaklar" })).toBeVisible();
    await expectNoAxeViolations(page);

    const sitemap = await (await page.request.get(fx("/sitemap-0.xml"))).text();
    expect(sitemap).toContain(`<loc>${SITE}/en/learn/${EN_ONLY}/</loc>`);
    expect(sitemap).not.toContain(`/tr/learn/${EN_ONLY}/`);
    expect(sitemap).toContain(`<loc>${SITE}/tr/learn/${BOTH}/</loc>`);
    expect(sitemap).toContain(`<loc>${SITE}/en/learn/${BOTH}/</loc>`);
  });

  test("an Article with no publishable language has no page (404), in either language", async ({ request }) => {
    for (const id of UNPUBLISHED) {
      for (const lang of ["tr", "en"]) {
        expect((await request.get(fx(`/${lang}/learn/${id}/`))).status(), `${lang}/${id}`).toBe(404);
      }
    }
    const sitemap = await (await request.get(fx("/sitemap-0.xml"))).text();
    for (const id of UNPUBLISHED) expect(sitemap).not.toContain(`/learn/${id}/`);
  });
});

test.describe("Learn pages (real build)", () => {
  test("the real build has no Learn Article: the address is the localized Not found (404)", async ({ page }) => {
    const res = await page.goto(`${WRANGLER_ORIGIN}/en/learn/${BOTH}/`);
    expect(res!.status()).toBe(404);
    await expect(page.locator("h1")).toHaveText("Page not found");
    const tr = await page.goto(`${WRANGLER_ORIGIN}/tr/learn/${BOTH}/`);
    expect(tr!.status()).toBe(404);
    await expect(page.locator("h1")).toHaveText("Sayfa bulunamadı");
  });
});
