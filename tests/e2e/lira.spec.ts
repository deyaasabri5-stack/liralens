// The Turkish lira page and the TRY labelling (follow-up of 2026-12-08, approved by the user):
// - /{lang}/lira/: the lira strength index (100 × Basket on 3 Jan 2005 ÷ Basket), its value block,
//   explanation, the History Chart in index mode, no-JS, a failed or unusable history, axe;
// - the Charts list: the TRY explainer, the Turkish lira entry first, pairs on every row;
// - Currency pages: the chart title names the pair and a unit line says the line is in TRY;
// - Home links to the lira page.
// Fixture build (synthetic data, Basket 1.585 → 36.107: index 4.39) and real build (EVDS data,
// Basket 1.5744 → 53.135 on 8 Dec 2026: index 2.96).
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { fx, real } from "./a11y-helpers";

const chart = (page: Page) => page.locator("[data-rate-chart]");
const plot = (page: Page) => page.locator("[data-chart-plot]");
const live = (page: Page) => page.locator("[data-chart-live]");

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

function dataRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (req) => {
    const { pathname } = new URL(req.url());
    if (pathname.startsWith("/data/")) urls.push(pathname);
  });
  return urls;
}

const EN_INTRO =
  "This index shows what the Turkish lira is worth against the Lira Basket (50% USD + 50% EUR). It is 100 on 3 Jan 2005, the first TCMB publishing day of the new lira. When the line goes down, the lira has weakened.";
const EN_METHOD =
  "How it is calculated: index on a day = 100 × Basket Rate on 3 Jan 2005 ÷ Basket Rate on that day. The Basket Rate is the price of the basket in lira, from the TCMB indicative forex buying rates.";

test.describe("Turkish lira page (fixture data)", () => {
  test("/en/lira/: value block, explanation and the index chart drawn from BASKET.json", async ({ page }) => {
    const requests = dataRequests(page);
    await page.goto(fx("/en/lira/"));
    await expect(page).toHaveTitle("Turkish lira (TRY) · Lira Lens");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Turkish lira (TRY)");
    const header = page.getByRole("region", { name: "Lira strength index (3 Jan 2005 = 100)" });
    await expect(header.locator("[data-lira-value]")).toHaveText("4.39");
    await expect(header.locator("[data-lira-summary]")).toHaveText(
      "1 lira buys about 4.4% of what it bought in January 2005, measured against a dollar–euro basket.",
    );
    await expect(header.locator("[data-lira-caption]")).toHaveText("TCMB EVDS · 27 Nov 2026");
    await expect(page.locator("[data-lira-explanation] p")).toHaveText([EN_INTRO, EN_METHOD]);

    // Charts is the current nav item.
    const nav = page.getByRole("navigation", { name: "Main" });
    await expect(nav.getByRole("link", { name: "Charts" })).toHaveAttribute("aria-current", "page");

    // The chart: the same chips and frame, in index mode.
    const region = page.getByRole("region", { name: "Lira strength index history" });
    await expect(region).toHaveAttribute("data-index", "lira");
    await expect(region.locator("[data-chart-unit]")).toHaveText("100 = the lira's value on 3 Jan 2005. When the line goes down, the lira has weakened.");
    await expect(region.getByRole("group", { name: "Range" }).getByRole("radio")).toHaveCount(4);
    await chart(page).scrollIntoViewIfNeeded();
    await expect(chart(page)).toHaveAttribute("data-drawn-range", "1Y");
    await expect(plot(page)).toHaveAttribute("aria-label", "Lira strength index history chart, past year");
    await expect(plot(page)).toHaveAttribute("aria-describedby", "lira-index-chart-unit lira-index-chart-summary lira-index-chart-keys");
    await expect(page.locator("[data-chart-summary]")).toHaveText(/^Lira strength index fell from \d+\.\d\d to 4\.39 over the past year \(−\d+\.\d%\)\.$/);
    await expect(page.locator("[data-chart-source-caption]")).toHaveText("Source: TCMB EVDS. Latest rate: 27 Nov 2026.");

    // All: starts at 100 on the base day.
    await region.getByRole("radio", { name: "All all data" }).check();
    await expect(chart(page)).toHaveAttribute("data-drawn-range", "All");
    await expect(plot(page)).toHaveAttribute("data-window-start", "2005-01-03");
    await expect(page.locator("[data-chart-summary]")).toHaveText(/^Lira strength index fell from 100\.00 to 4\.39 since 3 Jan 2005 \(−95\.6%\)\.$/);

    // The table: an Index column with its base day; 2-decimal values.
    await page.locator("[data-chart-table-toggle]").click();
    const table = page.locator("[data-chart-table] table");
    await expect(table.locator("thead th")).toHaveText(["Date", "Index (3 Jan 2005 = 100)", "Change"]);
    await expect(table.locator("caption")).toHaveText("Lira strength index, all data: last value of each month. Source: TCMB EVDS.");
    // Monthly rows: the first is the last value of January 2005, near the base of 100.
    await expect(table.locator("tbody tr").first().locator("td").first()).toHaveText(/^9\d\.\d\d$/);
    await expect(table.locator("tbody tr").last().locator("td").first()).toHaveText("4.39");

    // The crosshair: the label shows the index, the live region says "index".
    await plot(page).focus();
    await page.keyboard.press("End");
    await expect(page.locator("[data-chart-label]")).toContainText("4.39");
    await expect(live(page)).toHaveText(/^27 Nov 2026, index 4\.39, (up|down) \d+\.\d%, source TCMB EVDS$/);

    // One fetch of the Basket's history; no Large Moves file for the index.
    expect(requests.filter((p) => p === "/data/rates/BASKET.json")).toHaveLength(1);
    expect(requests).not.toContain("/data/derived/large-moves.json");
  });

  test("/tr/lira/: Turkish texts", async ({ page }) => {
    await page.goto(fx("/tr/lira/"));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Türk lirası (TRY)");
    await expect(page.locator("[data-lira-value]")).toHaveText("4,39");
    await expect(page.locator("[data-lira-summary]")).toHaveText(
      "1 lira, dolar–euro sepetiyle ölçüldüğünde, Ocak 2005 ayında aldığının yaklaşık %4,4 kadarını alıyor.",
    );
    await expect(page.getByRole("heading", { level: 2, name: "Lira güç endeksi geçmişi" })).toBeVisible();
    await chart(page).scrollIntoViewIfNeeded();
    await expect(chart(page)).toHaveAttribute("data-drawn-range", "1Y");
    await expect(plot(page)).toHaveAttribute("aria-label", "Lira güç endeksi geçmiş grafiği, son bir yıl");
  });

  test("a history without the base day is handled like any unusable file: the load failure and Try again", async ({ page }) => {
    await page.route("**/data/rates/BASKET.json", (route) =>
      route.fulfill({
        contentType: "application/json",
        body: JSON.stringify([
          { pair: "BASKET/TRY", date: "2026-11-27", value: 36.107, source: "TCMB_EVDS", method: "derived", inputs: ["TCMB_EVDS:USD/TRY", "TCMB_EVDS:EUR/TRY"] },
        ]),
      }),
    );
    await page.goto(fx("/en/lira/"));
    await chart(page).scrollIntoViewIfNeeded();
    await expect(page.getByRole("alert")).toContainText("The chart couldn't load.");
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(chart(page)).not.toHaveAttribute("aria-busy", "true");
    // The build-time value block still stands.
    await expect(page.locator("[data-lira-value]")).toHaveText("4.39");
  });

  test("without JavaScript: the value block and explanation stay, the chart is hidden and never busy", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(fx("/en/lira/"));
    await expect(page.locator("[data-lira-value]")).toHaveText("4.39");
    await expect(page.locator("[data-lira-summary]")).toBeVisible();
    await expect(page.locator("[data-lira-explanation]")).toBeVisible();
    await expect(chart(page)).toBeHidden();
    await expect(chart(page)).not.toHaveAttribute("aria-busy", /.*/);
    await context.close();
  });

  for (const path of ["/en/lira/", "/tr/lira/"]) {
    for (const scheme of ["light", "dark"] as const) {
      test(`${path} (drawn, table open) has no WCAG 2.1 A/AA violations in ${scheme} mode`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(fx(path));
        await chart(page).scrollIntoViewIfNeeded();
        await expect(chart(page)).toHaveAttribute("data-drawn-range", "1Y");
        await page.locator("[data-chart-table-toggle]").click();
        await expectNoAxeViolations(page);
      });
    }
  }

  test("320px wide: no sideways scroll, chips and source link are 44px targets", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(fx("/en/lira/"));
    await chart(page).scrollIntoViewIfNeeded();
    await expect(chart(page)).toHaveAttribute("data-drawn-range", "1Y");
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    for (const target of await page.locator(".rate-chart__chip, [data-lira-caption] a").all()) {
      const box = (await target.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
  });
});

test.describe("TRY labelling (fixture data)", () => {
  test("Charts list: the explainer, then Turkish lira (TRY) first, linking to the lira page", async ({ page }) => {
    await page.goto(fx("/en/currencies/"));
    await expect(page.locator("[data-try-explainer]")).toHaveText(
      "Every currency chart shows the price of 1 unit in Turkish lira (TRY). When the line goes up, the lira has weakened. The first chart, Turkish lira (TRY), shows the lira's own strength: when its line goes down, the lira has weakened.",
    );
    const first = page.locator("[data-currency-list] a").first();
    await expect(first).toHaveAttribute("data-lira-entry", "");
    await expect(first).toHaveAttribute("href", "/en/lira/");
    await expect(first.locator(".currency-list__code")).toHaveText("TRY");
    await expect(first.locator(".currency-list__native")).toHaveText("Türk lirası");
    await expect(first.locator(".currency-list__native")).toHaveAttribute("lang", "tr");
    await expect(first.locator(".currency-list__english")).toHaveText("Turkish lira");
    await expect(first.locator(".currency-list__hint")).toHaveText("Lira strength index");
    await expect(page.locator('[data-currency-list] a[data-code="USD"] .currency-list__code')).toHaveText("USD/TRY");
    await first.click();
    await expect(page).toHaveURL(fx("/en/lira/"));
  });

  test("/tr/currencies/: Turkish explainer and entry", async ({ page }) => {
    await page.goto(fx("/tr/currencies/"));
    await expect(page.locator("[data-try-explainer]")).toContainText("Türk lirası (TRY) cinsinden fiyatını gösterir.");
    const first = page.locator("[data-currency-list] a").first();
    await expect(first).toHaveAttribute("href", "/tr/lira/");
    await expect(first.locator(".currency-list__native")).not.toHaveAttribute("lang", /.*/);
    await expect(first.locator(".currency-list__english")).toHaveAttribute("lang", "en");
  });

  for (const [lang, title, unit] of [
    ["en", "USD/TRY history", "Price of 1 US dollar in Turkish lira (TRY). When the line goes up, the lira has weakened."],
    ["tr", "USD/TRY geçmişi", "1 ABD doları fiyatı, Türk lirası (TRY) cinsinden. Çizgi yükseldiğinde lira değer kaybetmiş demektir."],
  ] as const) {
    test(`/${lang}/currency/usd/: the chart names the pair, says its unit, and is described by it`, async ({ page }) => {
      await page.goto(fx(`/${lang}/currency/usd/`));
      const region = page.getByRole("region", { name: title });
      await expect(region.getByRole("heading", { level: 2 })).toHaveText(title);
      await expect(region.locator("[data-chart-unit]")).toHaveText(unit);
      await expect(plot(page)).toHaveAttribute("aria-describedby", "rate-chart-usd-unit rate-chart-usd-summary rate-chart-usd-keys");
      await expect(plot(page)).toHaveAttribute("aria-label", /^USD\/TRY /);
      await expect(region).not.toHaveAttribute("data-index", /.*/);
    });
  }

  test("Home links to the lira page", async ({ page }) => {
    await page.goto(fx("/en/"));
    const link = page.locator('[data-home-link="lira"]');
    await expect(link).toHaveText("Turkish lira strength index since 2005");
    await expect(link).toHaveAttribute("href", "/en/lira/");
  });
});

test.describe("Turkish lira page (real build)", () => {
  test("/en/lira/: the index on the latest EVDS data is about 2.96 (8 Dec 2026)", async ({ page }) => {
    await page.goto(real("/en/lira/"));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Turkish lira (TRY)");
    await expect(page.locator("[data-lira-value]")).toHaveText(/^\d+\.\d\d$/);
    const value = Number(await page.locator("[data-lira-value]").textContent());
    expect(value).toBeGreaterThan(2);
    expect(value).toBeLessThan(4);
    await expect(page.locator("[data-lira-summary]")).toHaveText(
      /^1 lira buys about \d\.\d% of what it bought in January 2005, measured against a dollar–euro basket\.$/,
    );
    await expect(page.locator("[data-lira-caption]")).toContainText("TCMB EVDS · ");
    await chart(page).scrollIntoViewIfNeeded();
    await expect(chart(page)).toHaveAttribute("data-drawn-range", "1Y");
    await page.locator('[data-rate-chart] input[value="All"]').check();
    await expect(plot(page)).toHaveAttribute("data-window-start", "2005-01-03");
    await expect(page.locator("[data-chart-summary]")).toHaveText(/^Lira strength index fell from 100\.00 to \d+\.\d\d since 3 Jan 2005/);
  });

  for (const path of ["/tr/lira/", "/en/lira/", "/en/currencies/", "/tr/currencies/"]) {
    for (const scheme of ["light", "dark"] as const) {
      test(`real ${path} has no WCAG 2.1 A/AA violations in ${scheme} mode`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(real(path));
        await expectNoAxeViolations(page);
      });
    }
  }

  test("real Home and Charts list link to the lira page", async ({ page }) => {
    await page.goto(real("/tr/"));
    await expect(page.locator('[data-home-link="lira"]')).toHaveAttribute("href", "/tr/lira/");
    await page.goto(real("/tr/currencies/"));
    await expect(page.locator("[data-currency-list] a").first()).toHaveAttribute("href", "/tr/lira/");
  });
});
