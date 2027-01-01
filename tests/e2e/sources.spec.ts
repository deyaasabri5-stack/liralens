import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { launchCurrencies, quotedCurrencies } from "../../src/lib/currencies";
import { SOURCES, localizedSourceText } from "../../src/lib/sources";
import { siteConfig } from "../../site.config";
import { addStyles } from "./add-styles";

// Story 3.4: the Sources & Method page with its Data Sources section, its footer link and the Rate
// caption links to it. The page is built only in the fixture build (tests/fixtures/site-pages/sources:
// TR and EN published natively). The Data Sources prose (src/content/fixed/sources-data) is not
// reviewed yet, so the section shows the Cards only. Story 3.5 adds #calculations: its prose
// (src/content/fixed/sources-calculations) is not reviewed yet either, so it shows the peg and
// ECB-backup tables only. Story 3.6 adds #editorial-rules and #corrections, which render only with
// reviewed prose (src/content/fixed/sources-editorial, sources-corrections): not reviewed yet, so both
// are absent. Story 5.4 adds #outlook-method and #outlook-backtest: their prose
// (src/content/fixed/sources-outlook-method, sources-outlook-backtest) is not reviewed yet, so they show
// their tables only: the band settings, and one backtest table per Outlook pair built from the fixture
// Outlook files (tests/fixtures/site-data/derived/outlook-*.json). Since the fact-check of 2026-12-08 the
// real sources-data, sources-calculations, sources-editorial and sources-corrections texts are published
// in TR and EN (both builds show them); the real build shows no Outlook section while the Outlook is held.

const PEGGED = quotedCurrencies().filter((c) => c.peg !== null);
const OUTLOOK = launchCurrencies().filter((c) => c.outlook).map((c) => c.code);

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
/** The public origin the build writes into canonical and hreflang links (site.config.ts). */
const SITE = siteConfig.siteUrl;

const CASES = [
  {
    lang: "tr",
    h1: "Kaynaklar ve Yöntem",
    title: "Kaynaklar ve Yöntem · Lira Lens",
    h2: "Veri Kaynakları",
    calc: "Rakamlar nasıl hesaplanıyor",
    outlookMethod: "Görünüm bantları",
    outlookMethodH3s: ["Değişmezlik çizgisi", "Tarihsel aralık bantları", "Lira Sepeti"],
    calcH3s: ["Kurlar ve kur tarihleri", "Türetilmiş kurlar", "Kurlar ne zaman güncelliğini yitirmiş sayılır", "Büyük hareketler", "Lira güç endeksi"],
    editorial: "Yayın ilkeleri",
    corrections: "Düzeltmeler",
    outlookBacktest: "Geriye dönük test sonuçları",
    gbpStatuses: ["Geçti", "Uyarıyla gösteriliyor", "Geri tutuldu"],
    outOfRange: "Geçme aralığı dışında",
    pegCaption: "Sabit kura bağlı para birimleri",
    ecbCaption: "TCMB yayımlamadığında yedek",
    notConfirmed: "Henüz doğrulanmadı",
    lead: "rakamların nereden geldiğini ve her kaynağın nasıl kullanıldığını listeler",
    footer: ["Kaynaklar ve yöntem", "Hakkımızda ve iletişim", "Gizlilik", "Kullanım koşulları"],
    terms: (label: string) => `${label} kullanım koşulları`,
    newTab: "yeni sekmede açılır",
  },
  {
    lang: "en",
    h1: "Sources & Method",
    title: "Sources & Method · Lira Lens",
    h2: "Data Sources",
    calc: "How the numbers are calculated",
    outlookMethod: "Outlook bands",
    outlookMethodH3s: ["The No-Change Line", "Historical Range Bands", "The Lira Basket"],
    calcH3s: ["Rates and Rate Dates", "Derived Rates", "When rates count as out of date", "Large Moves", "Lira strength index"],
    editorial: "Editorial rules",
    corrections: "Corrections",
    outlookBacktest: "Backtest results",
    gbpStatuses: ["Passed", "Shown with a caution", "Held back"],
    outOfRange: "Outside pass range",
    pegCaption: "Pegged currencies",
    ecbCaption: "Backup when TCMB has not published",
    notConfirmed: "Not confirmed yet",
    lead: "This page lists where the numbers on Lira Lens come from",
    footer: ["Sources & Method", "About & contact", "Privacy", "Terms of use"],
    terms: (label: string) => `Terms of use of ${label}`,
    newTab: "opens in a new tab",
  },
] as const;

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

for (const c of CASES) {
  test.describe(`/${c.lang}/sources/ (fixture build)`, () => {
    const path = `/${c.lang}/sources/`;

    test("has one h1, its title, landmarks and the intro; canonical and hreflang for TR and EN", async ({ page }) => {
      await page.goto(fx(path));
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("h1")).toHaveText(c.h1);
      await expect(page).toHaveTitle(c.title);
      await expect(page.locator("html")).toHaveAttribute("lang", c.lang);
      await expect(page.getByRole("main")).toHaveCount(1);
      await expect(page.getByRole("contentinfo")).toHaveCount(1);
      await expect(page.locator("[data-sources-page] .content-page__body")).toContainText(c.lead);
      await expect(page.locator("[data-translation-notice]")).toHaveCount(0);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE}${path}`);
      const hreflang = await page
        .locator('link[rel="alternate"][hreflang]')
        .evaluateAll((els) => els.map((el) => `${el.getAttribute("hreflang")} ${el.getAttribute("href")}`));
      // Story 7.7: the fixture build also publishes Sources & Method natively in Arabic and Russian.
      expect(hreflang).toEqual([
        `tr ${SITE}/tr/sources/`,
        `en ${SITE}/en/sources/`,
        `ar ${SITE}/ar/sources/`,
        `ru ${SITE}/ru/sources/`,
        `x-default ${SITE}/`,
      ]);
    });

    test("headings: h1, h2 #data-sources with one h3 per Data Source, h2 #calculations with its h3s, #outlook-method, #outlook-backtest, #editorial-rules, #corrections", async ({ page }) => {
      await page.goto(fx(path));
      const headings = await page
        .locator("main :is(h1, h2, h3, h4)")
        .evaluateAll((els) => els.map((el) => `${el.tagName.toLowerCase()} ${el.textContent?.trim()}`));
      expect(headings).toEqual([
        `h1 ${c.h1}`,
        `h2 ${c.h2}`,
        ...SOURCES.map((s) => `h3 ${localizedSourceText(s.label, c.lang)}`),
        `h2 ${c.calc}`,
        // Published since the fact-check of 2026-12-08 (the real src/content/fixed texts).
        ...c.calcH3s.map((h) => `h3 ${h}`),
        `h2 ${c.outlookMethod}`,
        // Story 7.7 (D4): the reviewed fixture copy of the Outlook bands prose brings its own h3s.
        ...c.outlookMethodH3s.map((h) => `h3 ${h}`),
        `h2 ${c.outlookBacktest}`,
        `h2 ${c.editorial}`,
        `h2 ${c.corrections}`,
      ]);
      expect(await page.locator("main section:has(> h2)").evaluateAll((els) => els.map((el) => el.id))).toEqual([
        "data-sources",
        "calculations",
        "outlook-method",
        "outlook-backtest",
        "editorial-rules",
        "corrections",
      ]);
      await expect(page.locator("section#data-sources > h2")).toHaveText(c.h2);
      await expect(page.locator("section#outlook-method > h2")).toHaveText(c.outlookMethod);
      await expect(page.locator("section#outlook-backtest > h2")).toHaveText(c.outlookBacktest);
      // Story 7.7 (D4): the fixture overlay marks the Outlook bands prose reviewed, so it shows in the
      // page language with no notice; the backtest prose is not reviewed yet: tables only.
      await expect(page.locator("[data-outlook-method-prose] .fixed-text")).toHaveAttribute("lang", c.lang);
      await expect(page.locator("[data-outlook-method-prose] [data-translation-notice]")).toHaveCount(0);
      await expect(page.locator("[data-outlook-method-prose]")).not.toContainText(/[{}]/);
      await expect(page.locator("[data-outlook-backtest-prose]")).toHaveCount(0);
      // Editorial rules and corrections are published (2026-12-08): filled, in the page language.
      for (const id of ["#editorial-rules", "#corrections", "[data-sources-prose]"]) {
        await expect(page.locator(id)).toHaveCount(1);
        await expect(page.locator(id)).not.toContainText(/[{}]/);
      }
      await expect(page.locator("main")).not.toContainText(/coming soon|yakında/i);
      await expect(page.locator("main")).not.toContainText(/cross-check|çapraz kontrol/i);
    });

    test("one Card per Data Source with its facts and an external terms link (icon, hidden text, 44px)", async ({ page }) => {
      await page.goto(fx(path));
      const cards = page.locator("section#data-sources [data-source-card]");
      await expect(cards).toHaveCount(SOURCES.length);
      for (const [i, s] of SOURCES.entries()) {
        const card = cards.nth(i);
        await expect(card).toHaveAttribute("data-source-card", s.id);
        await expect(card.locator("dd")).toHaveCount(4);
        await expect(card.locator("dd").nth(0)).toHaveText(s.usedFor[c.lang]);
        await expect(card.locator("dd").nth(1)).toHaveText(s.attribution[c.lang]);
        await expect(card.locator("dd").nth(2)).toHaveText(s.license[c.lang]);
        await expect(card.locator("dd time")).toHaveAttribute("datetime", s.termsCheckedOn);
        const link = card.locator("a[data-source-terms-link]");
        await expect(link).toHaveAttribute("href", s.termsUrl);
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link).toHaveAttribute("rel", "noopener noreferrer");
        await expect(link).toContainText(c.terms(localizedSourceText(s.label, c.lang)));
        await expect(link.locator("svg.icon--external")).toHaveCount(1);
        await expect(link.locator(".visually-hidden")).toHaveText(` (${c.newTab})`);
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
    });

    test("#calculations: the published prose around the peg table and the ECB-backup table, which equal the registry", async ({ page }) => {
      await page.goto(fx(path));
      const calc = page.locator("section#calculations");
      // The prose (published 2026-12-08) is split around the two tables: three blocks.
      await expect(calc.locator("[data-calculations-prose]")).toHaveCount(3);
      await expect(calc).not.toContainText(/[{}]/);
      const pegTable = calc.locator("[data-peg-table] table");
      await expect(pegTable.locator("caption")).toHaveText(c.pegCaption);
      await expect(pegTable.locator('thead th[scope="col"]')).toHaveCount(4);
      const pegRows = pegTable.locator("tr[data-peg-row]");
      expect(await pegRows.evaluateAll((rows) => rows.map((r) => r.getAttribute("data-peg-row")))).toEqual(PEGGED.map((p) => p.code));
      for (const [i, cur] of PEGGED.entries()) {
        const row = pegRows.nth(i);
        await expect(row.locator('th[scope="row"]')).toHaveText(cur.code);
        if (cur.peg!.verifiedOn === null) await expect(row.locator("td").nth(2)).toHaveText(c.notConfirmed);
        else await expect(row.locator("td time")).toHaveAttribute("datetime", cur.peg!.verifiedOn);
      }
      const ecbTable = calc.locator("[data-ecb-table] table");
      await expect(ecbTable.locator("caption")).toHaveText(c.ecbCaption);
      const ecbRows = ecbTable.locator("tr[data-ecb-row]");
      expect(await ecbRows.evaluateAll((rows) => rows.map((r) => r.getAttribute("data-ecb-row")))).toEqual(
        quotedCurrencies().map((cur) => cur.code),
      );
      // Each table scrolls inside its own focusable, labelled container.
      for (const scroller of [calc.locator("[data-peg-table]"), calc.locator("[data-ecb-table]")]) {
        await expect(scroller).toHaveAttribute("tabindex", "0");
        await expect(scroller).toHaveAttribute("role", "region");
      }
    });

    test("#outlook-method: the band settings table; #outlook-backtest: one captioned table per Outlook pair, statuses in words", async ({ page }) => {
      await page.goto(fx(path));
      const settings = page.locator("section#outlook-method [data-outlook-settings-table]");
      await expect(settings).toHaveAttribute("role", "region");
      await expect(settings).toHaveAttribute("tabindex", "0");
      await expect(settings.locator("caption")).toHaveCount(1);
      await expect(settings.locator('thead th[scope="col"]')).toHaveCount(2);
      expect(await settings.locator('tbody th[scope="row"]').count()).toBeGreaterThanOrEqual(10);
      const scrollers = page.locator("section#outlook-backtest [data-backtest-table]");
      expect(await scrollers.evaluateAll((els) => els.map((el) => el.getAttribute("data-backtest-table")))).toEqual(OUTLOOK);
      for (const [i, code] of OUTLOOK.entries()) {
        const scroller = scrollers.nth(i);
        await expect(scroller).toHaveAttribute("role", "region");
        await expect(scroller).toHaveAttribute("tabindex", "0");
        const table = scroller.locator("table");
        await expect(table.locator("caption")).toContainText(`${code}/TRY`);
        await expect(table.locator('thead th[scope="col"]')).toHaveCount(7);
        await expect(table.locator('th[scope="rowgroup"]')).toHaveCount(3);
        expect(await table.locator('th[scope="row"]').count()).toBeGreaterThanOrEqual(9);
        await expect(table.locator("[data-backtest-status-cell]")).toHaveCount(3);
      }
      const gbp = page.locator('[data-backtest-table="GBP"]');
      await expect(gbp.locator("[data-backtest-status-cell]")).toHaveText(c.gbpStatuses);
      const held2021 = gbp.locator('tbody[data-backtest-horizon="60"] tr[data-backtest-run="reported"]').filter({ has: page.locator('th[scope="row"]', { hasText: "2021" }) });
      await expect(held2021.locator("[data-backtest-result-cell]")).toHaveAttribute("data-backtest-result-cell", "out");
      await expect(held2021.locator("[data-backtest-result-cell]")).toHaveText(c.outOfRange);
    });

    test("the footer starts with Sources & Method (44px), and the Disclaimer stays last", async ({ page }) => {
      await page.goto(fx(path));
      const links = page.getByRole("contentinfo").locator("[data-footer-link]");
      await expect(links).toHaveText([...c.footer]);
      await expect(links.first()).toHaveAttribute("href", path);
      const box = (await links.first().boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
      const last = await page.evaluate(() => {
        const footer = document.querySelector("body > footer")!;
        return footer.lastElementChild === document.querySelector("[data-disclaimer]");
      });
      expect(last).toBe(true);
    });

    for (const scheme of ["light", "dark"] as const) {
      for (const width of [320, 1280]) {
        test(`has no WCAG 2.1 A/AA violations at ${width}px in ${scheme} mode`, async ({ page }) => {
          await page.setViewportSize({ width, height: width === 320 ? 640 : 800 });
          await page.emulateMedia({ colorScheme: scheme });
          await page.goto(fx(path));
          await expectNoAxeViolations(page);
        });
      }
    }

    test("no sideways scroll at 320px, 400% zoom and 200% text", async ({ page }) => {
      for (const height of [640, 256]) {
        await page.setViewportSize({ width: 320, height });
        await page.goto(fx(path));
        await noSidewaysScroll(page);
      }
      await page.setViewportSize({ width: 320, height: 640 });
      await addStyles(page, "html { font-size: 200% !important; }");
      await noSidewaysScroll(page);
    });
  });

  test(`/${c.lang}/currency/usd/: the caption's source name reaches #data-sources (fixture build)`, async ({ page }) => {
    await page.goto(fx(`/${c.lang}/currency/usd/`));
    const link = page.locator("[data-rate-header] [data-rate-source-link]");
    await expect(link).toHaveText("TCMB EVDS");
    await expect(link).toHaveAttribute("href", `/${c.lang}/sources/#data-sources`);
    const box = (await link.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
    await link.click();
    await expect(page).toHaveURL(fx(`/${c.lang}/sources/#data-sources`));
    await expect(page.locator("section#data-sources")).toBeInViewport();
  });
}

test("the sitemap lists /tr/sources/ and /en/sources/ (fixture build)", async ({ request }) => {
  const sitemap = await (await request.get(fx("/sitemap-0.xml"))).text();
  for (const lang of ["tr", "en"]) expect(sitemap).toContain(`<loc>${SITE}/${lang}/sources/</loc>`);
});

test("real build: Home links Sources & Method exactly when its page is built, never a dead link", async ({ page, request }) => {
  // Data-driven: today the drafts are unpublished (no page, no link); once reviewed, the links appear.
  for (const lang of ["tr", "en"]) {
    const built = (await request.get(`/${lang}/sources/`)).status() === 200;
    await page.goto(`/${lang}/`);
    const links = await page.locator(`a[href^="/${lang}/sources/"]`).count();
    if (built) expect(links).toBeGreaterThan(0);
    else expect(links).toBe(0);
    await expect(page.getByRole("contentinfo").locator('[data-footer-link="sources"]')).toHaveCount(built ? 1 : 0);
  }
});

// Fact-check follow-up (2026-12-08): the real build publishes the Sources & Method page and its
// prose in TR and EN; while the Outlook is held, neither Outlook section (settings, backtest tables) shows.
for (const c of CASES) {
  test(`real build /${c.lang}/sources/: published prose and Cards, no Outlook section while the Outlook is held`, async ({ page }) => {
    const response = await page.goto(`/${c.lang}/sources/`);
    expect(response?.status()).toBe(200);
    expect(await page.locator("main section:has(> h2)").evaluateAll((els) => els.map((el) => el.id))).toEqual([
      "data-sources",
      "calculations",
      "editorial-rules",
      "corrections",
    ]);
    await expect(page.locator("#outlook-method, #outlook-backtest, [data-backtest-table], [data-outlook-settings-table]")).toHaveCount(0);
    await expect(page.locator("[data-sources-prose]")).toHaveCount(1);
    await expect(page.locator("main")).not.toContainText(/cross-check|çapraz kontrol|[{}]/i);
    const survey = page.locator('[data-source-card="TCMB_SURVEY"]');
    await expect(survey.locator("h3")).toHaveText(c.lang === "tr" ? "TCMB Piyasa Katılımcıları Anketi" : "TCMB Survey of Market Participants");
    await expectNoAxeViolations(page);
  });
}
