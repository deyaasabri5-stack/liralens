import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { existsSync } from "node:fs";

// Story 2.1: the History Chart with Range chips on Currency pages. Runs against the fixture build
// (synthetic history from tests/fixtures/generate-history.mjs; see playwright.config.ts); the last
// test checks the real build, which has no rates and so no chart.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

const chart = (page: Page) => page.locator("[data-rate-chart]");
const plot = (page: Page) => page.locator("[data-chart-plot]");
const rangeCaption = (page: Page) => page.locator("[data-chart-range-caption]");
const sourceCaption = (page: Page) => page.locator("[data-chart-source-caption]");
const summary = (page: Page) => page.locator("[data-chart-summary]");
const tableToggle = (page: Page) => page.locator("[data-chart-table-toggle]");
const table = (page: Page) => page.locator("[data-chart-table] table");

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

/** Opens `path`, brings the chart near the viewport and waits until it is drawn for `range`. */
async function openChart(page: Page, path: string, range = "1Y") {
  await page.goto(fx(path));
  await chart(page).scrollIntoViewIfNeeded();
  await expect(chart(page)).toHaveAttribute("data-drawn-range", range);
  await expect(chart(page)).not.toHaveAttribute("aria-busy", "true");
}

/** The /data/ requests the page makes. */
function dataRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (req) => {
    const { pathname } = new URL(req.url());
    if (pathname.startsWith("/data/")) urls.push(pathname);
  });
  return urls;
}

const EN_CHIPS = [
  ["1M", "1M 1 month"],
  ["1Y", "1Y 1 year"],
  ["5Y", "5Y 5 years"],
  ["All", "All all data"],
] as const;
const TR_CHIPS = [
  ["1M", "1A 1 ay"],
  ["1Y", "1Y 1 yıl"],
  ["5Y", "5Y 5 yıl"],
  ["All", "Tümü tüm veriler"],
] as const;
const STARTS: Record<string, string> = { "1M": "2026-10-27", "1Y": "2025-11-27", "5Y": "2021-11-27", All: "2005-01-03" };

test.describe("History Chart (fixture data)", () => {
  for (const [lang, chips, title, legend] of [
    ["en", EN_CHIPS, "History", "Range"],
    ["tr", TR_CHIPS, "Geçmiş", "Aralık"],
  ] as const) {
    test(`/${lang}/currency/usd/: region, chips, default 1Y and one fetch of USD.json`, async ({ page }) => {
      const requests = dataRequests(page);
      await page.goto(fx(`/${lang}/currency/usd/`));
      const region = page.getByRole("region", { name: title });
      await expect(region).toBeVisible();
      await expect(region.getByRole("heading", { level: 2, name: title })).toBeVisible();
      const group = region.getByRole("group", { name: legend });
      await expect(group.getByRole("radio")).toHaveCount(4);
      for (const [value, name] of chips) {
        await expect(group.getByRole("radio", { name, exact: true })).toHaveAttribute("value", value);
      }
      await expect(group.getByRole("radio", { checked: true })).toHaveAttribute("value", "1Y");
      await expect(plot(page)).toHaveAttribute("dir", "ltr");

      await chart(page).scrollIntoViewIfNeeded();
      await expect(chart(page)).toHaveAttribute("data-drawn-range", "1Y");
      await expect(chart(page)).not.toHaveAttribute("aria-busy", "true");
      await expect(plot(page).locator("svg .rate-chart__line path")).toHaveCount(1);
      // Plot's inline <style> is removed for the CSP (style-src 'self').
      await expect(plot(page).locator("svg style")).toHaveCount(0);
      await expect(plot(page)).toHaveAttribute("data-window-start", "2025-11-27");
      await expect(plot(page)).toHaveAttribute("data-window-end", "2026-11-27");
      await expect(page.locator("[data-chart-skeleton]")).toBeHidden();
      await expect(rangeCaption(page)).toBeHidden();
      await expect(sourceCaption(page)).toHaveText(
        lang === "en" ? "Source: TCMB EVDS. Latest rate: 27 Nov 2026." : "Kaynak: TCMB EVDS. En son kur: 27 Kasım 2026.",
      );

      // Every chip, by click: each redraws from the records already fetched.
      for (const [value, name] of chips) {
        await group.getByRole("radio", { name, exact: true }).click();
        await expect(chart(page)).toHaveAttribute("data-drawn-range", value);
        await expect(plot(page)).toHaveAttribute("data-window-start", STARTS[value] ?? "");
        await expect(plot(page)).toHaveAttribute("data-window-end", "2026-11-27");
      }
      expect(requests).toEqual(["/data/rates/USD.json"]);
    });

    test(`/${lang}/currency/usd/: arrow keys move through the chips and redraw`, async ({ page }) => {
      await openChart(page, `/${lang}/currency/usd/`);
      const checked = page.locator("input[data-chart-range]:checked");
      await checked.focus();
      for (const [key, value] of [
        ["ArrowRight", "5Y"],
        ["ArrowRight", "All"],
        ["ArrowLeft", "5Y"],
        ["ArrowLeft", "1Y"],
        ["ArrowLeft", "1M"],
      ] as const) {
        await page.keyboard.press(key);
        await expect(checked).toHaveAttribute("value", value);
        await expect(chart(page)).toHaveAttribute("data-drawn-range", value);
        await expect(plot(page)).toHaveAttribute("data-window-start", STARTS[value] ?? "");
      }
    });

    for (const scheme of ["light", "dark"] as const) {
      test(`/${lang}/currency/usd/: no axe violations with the chart drawn (${scheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await openChart(page, `/${lang}/currency/usd/`);
        await expectNoAxeViolations(page);
        await page.locator('input[data-chart-range][value="All"]').check();
        await expect(chart(page)).toHaveAttribute("data-drawn-range", "All");
        await expectNoAxeViolations(page);
      });
    }
  }

  // Story 2.2: the focusable, named plot, the text summary and "View as table".
  for (const [lang, names, summaryStart, toggleName, caption1Y, headers] of [
    [
      "en",
      { "1M": "past month", "1Y": "past year", "5Y": "past 5 years", All: "all data" },
      /^USD\/TRY (rose|fell) from \d+\.\d{4} to 34\.7140 over the past year \([+−]\d+\.\d%\)\.$/,
      "View as table",
      "USD/TRY, past year: last rate of each week. Source: TCMB EVDS.",
      ["Date", "Rate (TRY)", "Change"],
    ],
    [
      "tr",
      { "1M": "son bir ay", "1Y": "son bir yıl", "5Y": "son 5 yıl", All: "tüm veriler" },
      /^USD\/TRY son bir yılda \d+,\d{4} seviyesinden 34,7140 seviyesine (yükseldi|düştü) \([+−]%\d+,\d\)\.$/,
      "Tablo olarak göster",
      "USD/TRY, son bir yıl: her haftanın son kuru. Kaynak: TCMB EVDS.",
      ["Tarih", "Kur (TRY)", "Değişim"],
    ],
  ] as const) {
    test(`/${lang}/currency/usd/: focusable named plot, summary and "View as table" per range`, async ({ page }) => {
      await openChart(page, `/${lang}/currency/usd/`);
      const pre = lang === "en" ? "USD/TRY history chart, " : "USD/TRY geçmiş grafiği, ";
      await expect(plot(page)).toHaveAttribute("tabindex", "0");
      await expect(plot(page)).toHaveAttribute("role", "img");
      await expect(plot(page)).toHaveAttribute("aria-roledescription", lang === "en" ? "chart" : "grafik");
      await expect(plot(page)).toHaveAttribute("aria-label", `${pre}${names["1Y"]}`);
      const summaryId = await summary(page).getAttribute("id");
      expect(summaryId).toBeTruthy();
      await expect(plot(page)).toHaveAttribute("aria-describedby", summaryId ?? "");
      await expect(summary(page)).toBeVisible();
      await expect(summary(page)).toHaveText(summaryStart);
      await expect(page.getByRole("img", { name: `${pre}${names["1Y"]}` })).toHaveAccessibleDescription(summaryStart);
      // The plot takes keyboard focus.
      await plot(page).focus();
      await expect(plot(page)).toBeFocused();

      const toggle = page.getByRole("button", { name: toggleName });
      await expect(toggle).toBeVisible();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      const box = await toggle.boundingBox();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
      await expect(table(page)).toHaveCount(0);
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator(`#${await toggle.getAttribute("aria-controls")}`)).toBeVisible();
      await expect(table(page).locator("caption")).toHaveText(caption1Y);
      await expect(table(page).locator('th[scope="col"]')).toHaveText([...headers]);
      const rows1Y = await table(page).locator("tbody tr").count();
      expect(rows1Y).toBeGreaterThanOrEqual(52);
      expect(rows1Y).toBeLessThanOrEqual(54);
      await expect(table(page).locator('tbody tr th[scope="row"]')).toHaveCount(rows1Y);
      await expect(table(page).locator("tbody tr").last().locator('th[scope="row"]')).toHaveText(lang === "en" ? "27 Nov 2026" : "27 Kasım 2026");
      const firstChange = table(page).locator("tbody tr").first().locator("th, td").nth(2);
      await expect(firstChange).toHaveText(`—${lang === "en" ? "no previous row" : "önceki satır yok"}`);
      // "—" is for sight only; the hidden text is read instead and is not visually shown.
      await expect(firstChange.locator('span[aria-hidden="true"]')).toHaveText("—");
      const hiddenNote = firstChange.locator("span.rate-chart__hidden");
      await expect(hiddenNote).toHaveText(lang === "en" ? "no previous row" : "önceki satır yok");
      await expect(hiddenNote).not.toHaveAttribute("aria-hidden", /.*/);
      expect(await hiddenNote.evaluate((el) => getComputedStyle(el).clipPath)).toBe("inset(50%)");

      const counts: Record<string, number> = {};
      for (const range of ["1M", "5Y", "All"] as const) {
        await page.locator(`input[data-chart-range][value="${range}"]`).check();
        await expect(chart(page)).toHaveAttribute("data-drawn-range", range);
        await expect(plot(page)).toHaveAttribute("aria-label", `${pre}${names[range]}`);
        await expect(table(page).locator("caption")).toContainText(names[range]);
        counts[range] = await table(page).locator("tbody tr").count();
      }
      await expect(summary(page)).toContainText(lang === "en" ? "since 3 Jan 2005" : "3 Ocak 2005 tarihinden bu yana");
      expect(counts["1M"]).toBeGreaterThanOrEqual(20);
      expect(counts["1M"]).toBeLessThanOrEqual(24);
      expect(counts["5Y"]).toBe(61);
      expect(counts["All"]).toBeGreaterThan(260);

      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(table(page)).toHaveCount(0);
      // A closed table is built from the current range when opened again.
      await page.locator('input[data-chart-range][value="1M"]').check();
      await expect(chart(page)).toHaveAttribute("data-drawn-range", "1M");
      await toggle.click();
      await expect(table(page).locator("tbody tr")).toHaveCount(counts["1M"] ?? -1);
      // No export link of any kind.
      await expect(page.getByRole("link", { name: /csv|download|indir/i })).toHaveCount(0);
      await expect(page.locator("[data-rate-chart] a")).toHaveCount(0);
    });

    for (const scheme of ["light", "dark"] as const) {
      test(`/${lang}/currency/usd/: no axe violations with the table open (${scheme})`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await openChart(page, `/${lang}/currency/usd/`);
        await tableToggle(page).click();
        await expect(table(page)).toBeVisible();
        await expectNoAxeViolations(page);
      });
    }
  }

  test("GBP 1M table: both sources in the caption and a Source column", async ({ page }) => {
    await openChart(page, "/en/currency/gbp/");
    await page.locator('input[data-chart-range][value="1M"]').check();
    await expect(chart(page)).toHaveAttribute("data-drawn-range", "1M");
    await tableToggle(page).click();
    await expect(table(page).locator("caption")).toHaveText("GBP/TRY, past month: daily rates. Source: TCMB EVDS and ECB.");
    await expect(table(page).locator('th[scope="col"]')).toHaveText(["Date", "Rate (TRY)", "Change", "Source"]);
    await expect(table(page).locator("tbody tr").last().locator("th, td").nth(3)).toHaveText("ECB");
  });

  test("AZN (one Rate): one-rate summary and a one-row table", async ({ page }) => {
    await openChart(page, "/en/currency/azn/");
    await expect(summary(page)).toHaveText("AZN/TRY: one rate in this range, 20.4200 on 27 Nov 2026.");
    await tableToggle(page).click();
    await expect(table(page).locator("tbody tr")).toHaveCount(1);
    await expect(table(page).locator("tbody tr").first().locator("th, td").nth(2)).toHaveText("—no previous row");
  });

  test("JOD All: 'since 1 Jun 2023' and monthly rows from June 2023", async ({ page }) => {
    await openChart(page, "/en/currency/jod/");
    await page.locator('input[data-chart-range][value="All"]').check();
    await expect(chart(page)).toHaveAttribute("data-drawn-range", "All");
    await expect(summary(page)).toContainText("since 1 Jun 2023");
    await tableToggle(page).click();
    await expect(table(page).locator("tbody tr").first().locator('th[scope="row"]')).toHaveText("30 Jun 2023");
    await expect(table(page).locator("tbody tr")).toHaveCount(42);
  });

  test("USD All starts 2005-01-03 with the new-lira caption, broken at the 2015 outage", async ({ page }) => {
    await openChart(page, "/en/currency/usd/");
    await expect(plot(page)).toHaveAttribute("data-segments", "1");
    await page.locator('input[data-chart-range][value="All"]').check();
    await expect(chart(page)).toHaveAttribute("data-drawn-range", "All");
    await expect(plot(page)).toHaveAttribute("data-window-start", "2005-01-03");
    await expect(rangeCaption(page)).toHaveText("Data starts 2005 (new lira)");
    // The outage splits the line into two runs, one path each (no joining, no added points).
    await expect(plot(page)).toHaveAttribute("data-segments", "2");
    await expect(plot(page).locator("svg .rate-chart__line path")).toHaveCount(2);
  });

  test("TR USD All: 'Veriler 2005'te başlıyor (yeni lira)'", async ({ page }) => {
    await openChart(page, "/tr/currency/usd/");
    await page.locator('input[data-chart-range][value="All"]').check();
    await expect(rangeCaption(page)).toHaveText("Veriler 2005'te başlıyor (yeni lira)");
  });

  test("JOD (short history): 5Y and All start 1 Jun 2023 with 'Data from'", async ({ page }) => {
    await openChart(page, "/en/currency/jod/");
    for (const range of ["5Y", "All"]) {
      await page.locator(`input[data-chart-range][value="${range}"]`).check();
      await expect(chart(page)).toHaveAttribute("data-drawn-range", range);
      await expect(plot(page)).toHaveAttribute("data-window-start", "2023-06-01");
      await expect(rangeCaption(page)).toHaveText("Data from 1 Jun 2023");
    }
    await openChart(page, "/tr/currency/jod/");
    await page.locator('input[data-chart-range][value="All"]').check();
    await expect(rangeCaption(page)).toHaveText("Veriler 1 Haziran 2023 tarihinden itibaren");
  });

  test("GBP 1Y and 1M name both sources in view (EVDS history, then the ECB days)", async ({ page }) => {
    await openChart(page, "/en/currency/gbp/");
    await expect(sourceCaption(page)).toHaveText("Source: TCMB EVDS and ECB. Latest rate: 27 Nov 2026.");
    await page.locator('input[data-chart-range][value="1M"]').check();
    await expect(chart(page)).toHaveAttribute("data-drawn-range", "1M");
    await expect(sourceCaption(page)).toHaveText("Source: TCMB EVDS and ECB. Latest rate: 27 Nov 2026.");
  });

  test("AZN (one Rate): a visible dot and a readable date tick", async ({ page }) => {
    await openChart(page, "/en/currency/azn/");
    const dot = plot(page).locator("svg .rate-chart__line circle");
    await expect(dot).toHaveCount(1);
    await expect(dot).toBeVisible();
    const box = await dot.boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(0);
    await expect(plot(page).locator('svg [aria-label="x-axis tick label"] text')).toHaveText(["Nov 2026"]);
    await page.locator('input[data-chart-range][value="All"]').check();
    await expect(chart(page)).toHaveAttribute("data-drawn-range", "All");
    await expect(dot).toBeVisible();
    await expect(plot(page).locator('svg [aria-label="x-axis tick label"] text')).toHaveText(["2026"]);
  });

  for (const [lang, month, decimal] of [
    ["en", /^[A-Z][a-z]{2,4} 20\d\d$/, /^\d{1,3}(,\d{3})*\.\d{4}$/],
    ["tr", /^(Oca|Şub|Mar|Nis|May|Haz|Tem|Ağu|Eyl|Eki|Kas|Ara) 20\d\d$/, /^\d{1,3}(\.\d{3})*,\d{4}$/],
  ] as const) {
    test(`/${lang}/currency/usd/: localized axis labels`, async ({ page }) => {
      const xTicks = plot(page).locator('svg [aria-label="x-axis tick label"] text');
      const yTicks = plot(page).locator('svg [aria-label="y-axis tick label"] text');
      await openChart(page, `/${lang}/currency/usd/`);
      const months = await xTicks.allTextContents();
      expect(months.length).toBeGreaterThan(1);
      for (const label of months) expect(label).toMatch(month);
      expect(months.some((l) => l.startsWith(lang === "en" ? "Nov" : "Kas") || l.startsWith(lang === "en" ? "Jan" : "Oca") || l.startsWith(lang === "en" ? "Jul" : "Tem"))).toBe(true);
      const values = await yTicks.allTextContents();
      expect(values.length).toBeGreaterThan(1);
      for (const label of values) expect(label).toMatch(decimal);

      await page.locator('input[data-chart-range][value="All"]').check();
      await expect(chart(page)).toHaveAttribute("data-drawn-range", "All");
      const years = await xTicks.allTextContents();
      for (const label of years) expect(label).toMatch(/^20\d\d$/);
      expect(years).toContain("2010");
    });
  }

  test("forced colors: the checked chip uses the system selection colors", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await openChart(page, "/en/currency/usd/");
    const bg = (value: string) =>
      page.locator(`.rate-chart__chip:has(input[value="${value}"])`).evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await bg("1Y")).not.toBe(await bg("5Y"));
  });

  test("the line is coloured by the chart-line token", async ({ page }) => {
    await openChart(page, "/en/currency/usd/");
    const { line, token } = await page.evaluate(() => {
      const path = document.querySelector(".rate-chart__line path");
      const probe = document.createElement("span");
      probe.style.color = "var(--color-chart-line)";
      document.body.append(probe);
      const result = { line: path ? getComputedStyle(path).stroke : "", token: getComputedStyle(probe).color };
      probe.remove();
      return result;
    });
    expect(line).toBe(token);
  });

  for (const [name, fulfil] of [
    ["404", { status: 404, body: "Not found" }],
    ["invalid JSON", { status: 200, contentType: "application/json", body: "[{" }],
    ["a file that fails the schema", { status: 200, contentType: "application/json", body: '[{"pair":"USD/TRY"}]' }],
    ["another pair's file", { status: 200, contentType: "application/json", body: '[{"pair":"EUR/TRY","date":"2026-11-27","value":1,"source":"ECB","method":"direct"}]' }],
  ] as const) {
    test(`load failure (${name}): message and Try again, which retries and draws`, async ({ page }) => {
      await page.route("**/data/rates/USD.json", (route) => route.fulfill(fulfil));
      await page.goto(fx("/en/currency/usd/"));
      // The build-time name (1Y), before any draw: the rates fetch never succeeds here.
      await expect(plot(page)).toHaveAttribute("aria-label", "USD/TRY history chart, past year");
      await chart(page).scrollIntoViewIfNeeded();
      await expect(page.getByText("The chart couldn't load.")).toBeVisible();
      await expect(chart(page)).not.toHaveAttribute("aria-busy", "true");
      await expect(page.locator("[data-chart-skeleton]")).toBeHidden();
      await expect(plot(page).locator("svg")).toHaveCount(0);
      await expect(sourceCaption(page)).toBeHidden();
      await expect(summary(page)).toBeHidden();
      await expect(tableToggle(page)).toBeHidden();
      await expect(page.locator("[data-chart-table]")).toBeHidden();
      // The rest of the page is unaffected.
      await expect(page.locator("[data-rate-header] .rate-header__value")).toHaveText("34.7140");

      await expect(page.getByRole("alert")).toContainText("The chart couldn't load.");

      await page.unroute("**/data/rates/USD.json");
      // Keyboard activation: focus stays in the region (on its heading) when the button hides.
      await page.getByRole("button", { name: "Try again" }).focus();
      await page.keyboard.press("Enter");
      await expect(chart(page)).toHaveAttribute("data-drawn-range", "1Y");
      await expect(page.getByRole("heading", { level: 2, name: "History" })).toBeFocused();
      await expect(page.getByText("The chart couldn't load.")).toBeHidden();
      await expect(plot(page).locator("svg .rate-chart__line path")).toHaveCount(1);
    });
  }

  test("a network error shows the Turkish message and button", async ({ page }) => {
    await page.route("**/data/rates/USD.json", (route) => route.abort("failed"));
    await page.goto(fx("/tr/currency/usd/"));
    await chart(page).scrollIntoViewIfNeeded();
    await expect(page.getByText("Grafik yüklenemedi.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Tekrar dene" })).toBeVisible();
  });

  test("range change fades (≤ 150ms) and has no transition with reduced motion", async ({ page }) => {
    const duration = () => plot(page).evaluate((el) => getComputedStyle(el).transitionDuration);
    await openChart(page, "/en/currency/usd/");
    const seconds = Number.parseFloat(await duration());
    expect(seconds).toBeGreaterThan(0);
    expect(seconds).toBeLessThanOrEqual(0.15);

    await page.emulateMedia({ reducedMotion: "reduce" });
    await openChart(page, "/en/currency/usd/");
    await page.locator('input[data-chart-range][value="5Y"]').check();
    await expect(chart(page)).toHaveAttribute("data-drawn-range", "5Y");
    expect(await duration()).toBe("0s");
    await expect(plot(page)).toHaveCSS("opacity", "1");
  });

  for (const path of ["/en/currency/usd/", "/tr/currency/usd/"]) {
    test(`${path} has no sideways scroll at 320px with the table open`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await openChart(page, path);
      await page.locator('input[data-chart-range][value="1M"]').check();
      await expect(chart(page)).toHaveAttribute("data-drawn-range", "1M");
      await tableToggle(page).click();
      await expect(table(page)).toBeVisible();
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    });

    test(`${path} has no sideways scroll at 320px with the chart drawn, and redraws on resize`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await openChart(page, path);
      const widths = () =>
        page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
          svg: document.querySelector("[data-chart-plot] svg")?.getAttribute("width"),
        }));
      const narrow = await widths();
      expect(narrow.scrollWidth).toBeLessThanOrEqual(narrow.clientWidth);
      await page.setViewportSize({ width: 900, height: 640 });
      await expect.poll(async () => (await widths()).svg).not.toBe(narrow.svg);
      const wide = await widths();
      expect(wide.scrollWidth).toBeLessThanOrEqual(wide.clientWidth);
    });
  }

  test("without JavaScript the chart section is hidden and never busy", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(fx("/en/currency/usd/"));
    await expect(chart(page)).toBeHidden();
    await expect(chart(page)).not.toHaveAttribute("aria-busy", /.*/);
    await context.close();
  });

  test("a Currency page with no data has no chart", async ({ page }) => {
    await page.goto(fx("/en/currency/kwd/"));
    await expect(chart(page)).toHaveCount(0);
  });
});

test.describe("History Chart (real build, no rates yet)", () => {
  test.skip(existsSync("data/latest.json"), "data/latest.json exists: the real build has rates now");

  test("/en/currency/usd/ has no chart and fetches no history", async ({ page }) => {
    const requests = dataRequests(page);
    await page.goto("/en/currency/usd/");
    await expect(page.locator("[data-no-data]")).toBeVisible();
    await expect(chart(page)).toHaveCount(0);
    await expect(page.locator("[data-chart-summary], [data-chart-table], [data-chart-table-toggle]")).toHaveCount(0);
    expect(requests).toEqual([]);
  });
});
