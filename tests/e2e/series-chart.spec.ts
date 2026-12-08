import { expect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Story 6.5: the Learn charts (SeriesChart) on the fixture Article `fixture-both-languages`, whose
// meta.yaml declares `cpi-yoy` and `policy-rate` (range all), drawn from the synthetic
// tests/fixtures/site-data/series files (12 CPI months Dec 2025 – Nov 2026; 9 policy decisions).

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
const ARTICLE = "fixture-both-languages";
const CPI_URL = "**/data/series/cpi-yoy.json";

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

const charts = (page: Page) => page.locator("[data-series-chart]");
const cpiChart = (page: Page) => page.locator('[data-series-chart][data-series="cpi-yoy"]');
const policyChart = (page: Page) => page.locator('[data-series-chart][data-series="policy-rate"]');
const plotOf = (chart: Locator) => chart.locator("[data-series-plot]");
const liveOf = (chart: Locator) => chart.locator("[data-series-live]");

/** Opens the fixture Article in `lang` and waits until `chart` reaches `state`. */
async function open(page: Page, lang: string, chart: (p: Page) => Locator = cpiChart, state = "drawn") {
  await page.goto(fx(`/${lang}/learn/${ARTICLE}/`));
  await chart(page).scrollIntoViewIfNeeded();
  await expect(chart(page)).toHaveAttribute("data-series-state", state);
  await expect(chart(page)).not.toHaveAttribute("aria-busy", /.*/);
}

const CASES = [
  {
    lang: "en",
    cpiName: "Annual consumer price inflation",
    policyName: "TCMB policy rate",
    cpiLabel: "Annual consumer price inflation chart, all data",
    roleDescription: "chart",
    cpiCaption: "TÜİK via TCMB EVDS · Nov 2026",
    policyCaption: "TCMB EVDS · Nov 2026",
    cpiSummary: "Latest value: 17.5% in Nov 2026. Highest in this range: 30.0% in Dec 2025.",
    policySummary: "Latest value: 10.0% in Nov 2026. Highest in this range: 20.0% in Jun 2026.",
    keys: "Page Up / Page Down one year back or forward",
    announce: {
      nov: "Nov 2026, 17.5 percent, source TÜİK via TCMB EVDS",
      oct: "Oct 2026, 15.0 percent, source TÜİK via TCMB EVDS",
      dec: "Dec 2025, 30.0 percent, source TÜİK via TCMB EVDS",
      policyEnd: "27 Nov 2026, 10.0 percent, source TCMB EVDS",
    },
    viewTable: "View as table",
    tableCaption: "Annual consumer price inflation, all data: last value of each month. Source: TÜİK via TCMB EVDS.",
    headers: ["Month", "Value"],
    firstRow: ["Dec 2025", "30.0%"],
    lastRow: ["Nov 2026", "17.5%"],
    failed: "Chart data couldn't load.",
    retry: "Try again",
    empty: "No data yet for this chart.",
  },
  {
    lang: "tr",
    cpiName: "Yıllık tüketici enflasyonu",
    policyName: "TCMB politika faizi",
    cpiLabel: "Yıllık tüketici enflasyonu grafiği, tüm veriler",
    roleDescription: "grafik",
    cpiCaption: "TÜİK (TCMB EVDS üzerinden) · Kas 2026",
    policyCaption: "TCMB EVDS · Kas 2026",
    cpiSummary: "Son değer: %17,5 (Kas 2026). Bu aralıktaki en yüksek değer: %30,0 (Ara 2025).",
    policySummary: "Son değer: %10,0 (Kas 2026). Bu aralıktaki en yüksek değer: %20,0 (Haz 2026).",
    keys: "Page Up / Page Down bir yıl geri veya ileri",
    announce: {
      nov: "Kas 2026, yüzde 17,5, kaynak TÜİK (TCMB EVDS üzerinden)",
      oct: "Eki 2026, yüzde 15,0, kaynak TÜİK (TCMB EVDS üzerinden)",
      dec: "Ara 2025, yüzde 30,0, kaynak TÜİK (TCMB EVDS üzerinden)",
      policyEnd: "27 Kasım 2026, yüzde 10,0, kaynak TCMB EVDS",
    },
    viewTable: "Tablo olarak göster",
    tableCaption: "Yıllık tüketici enflasyonu, tüm veriler: her ayın son değeri. Kaynak: TÜİK (TCMB EVDS üzerinden).",
    headers: ["Ay", "Değer"],
    firstRow: ["Ara 2025", "%30,0"],
    lastRow: ["Kas 2026", "%17,5"],
    failed: "Grafik verileri yüklenemedi.",
    retry: "Tekrar dene",
    empty: "Bu grafik için henüz veri yok.",
  },
] as const;

test.describe("Learn charts (fixture build)", () => {
  for (const c of CASES) {
    test(`/${c.lang}/learn/${ARTICLE}/: two Cards after the body, before Sources; plot, caption, summary`, async ({ page }) => {
      await open(page, c.lang);
      await expect(charts(page)).toHaveCount(2);
      await expect(cpiChart(page).getByRole("heading", { level: 2 })).toHaveText(c.cpiName);
      await expect(policyChart(page).getByRole("heading", { level: 2 })).toHaveText(c.policyName);
      const order = await page.evaluate(() => {
        const article = document.querySelector("[data-learn-article]")!;
        // The chart's module <script> is placed next to the first Card; only rendered elements count.
        return [...article.children].filter((el) => el.tagName !== "SCRIPT").map((el) => (el.matches("[data-series-chart]") ? `chart:${(el as HTMLElement).dataset.series}` : el.className.split(" ")[0]));
      });
      // Story 8.3: the fixture build turns ads on, so the learn-after-body Ad slot follows the charts.
      expect(order.slice(-5)).toEqual(["learn-article__body", "chart:cpi-yoy", "chart:policy-rate", "ad-slot", "learn-article__sources"]);

      const plot = plotOf(cpiChart(page));
      await expect(plot).toHaveAttribute("dir", "ltr");
      await expect(plot).toHaveAttribute("tabindex", "0");
      await expect(plot).toHaveAttribute("role", "img");
      await expect(plot).toHaveAttribute("aria-roledescription", c.roleDescription);
      await expect(plot).toHaveAttribute("aria-label", c.cpiLabel);
      await expect(plot.locator("svg path.series-chart__line, svg .series-chart__line path")).toHaveCount(1);
      await expect(plot.locator("svg style")).toHaveCount(0);
      await expect(plot).toHaveAttribute("data-window-start", "2025-12-01");
      await expect(plot).toHaveAttribute("data-window-end", "2026-11-01");
      await expect(plot).toHaveAttribute("data-segments", "1");
      await expect(cpiChart(page).locator("[data-series-skeleton]")).toBeHidden();
      await expect(cpiChart(page).locator("[data-series-caption]")).toHaveText(c.cpiCaption);
      await expect(cpiChart(page).locator("[data-series-summary]")).toHaveText(c.cpiSummary);
      await expect(cpiChart(page).locator("[data-series-keys]")).toContainText(c.keys);
      // The plot is described by the summary and the keyboard note.
      const describedBy = (await plot.getAttribute("aria-describedby"))!.split(" ");
      await expect(page.locator(`#${describedBy[0]}`)).toHaveText(c.cpiSummary);
      await expect(page.locator(`#${describedBy[1]}`)).toContainText(c.keys);

      await policyChart(page).scrollIntoViewIfNeeded();
      await expect(policyChart(page)).toHaveAttribute("data-series-state", "drawn");
      await expect(policyChart(page).locator("[data-series-caption]")).toHaveText(c.policyCaption);
      await expect(policyChart(page).locator("[data-series-summary]")).toHaveText(c.policySummary);
      await expect(plotOf(policyChart(page))).toHaveAttribute("data-segments", "1");
    });

    test(`/${c.lang}/learn/${ARTICLE}/: keys step the crosshair; the live region updates after ~300ms; Esc hides`, async ({ page }) => {
      await open(page, c.lang);
      const chart = cpiChart(page);
      const plot = plotOf(chart);
      const live = liveOf(chart);
      await expect(live).toHaveAttribute("aria-live", "polite");
      await expect(live).toHaveAttribute("aria-atomic", "true");
      await expect(live).toHaveText("");
      await plot.focus();
      await expect(plot).toBeFocused();

      await page.keyboard.press("End");
      await expect(plot).toHaveAttribute("data-crosshair-date", "2026-11-01");
      // Debounced: still empty right after the key, then the announcement.
      expect(await live.textContent()).toBe("");
      await expect(live).toHaveText(c.announce.nov);
      await expect(chart.locator("[data-series-label]")).toBeVisible();
      await expect(chart.locator("[data-series-label]")).toHaveAttribute("aria-hidden", "true");

      // ← is always earlier.
      await page.keyboard.press("ArrowLeft");
      await expect(plot).toHaveAttribute("data-crosshair-date", "2026-10-01");
      await expect(live).toHaveText(c.announce.oct);
      // A year back from Oct 2026 is before the first month: clamped to it.
      await page.keyboard.press("PageUp");
      await expect(plot).toHaveAttribute("data-crosshair-date", "2025-12-01");
      await expect(live).toHaveText(c.announce.dec);
      await page.keyboard.press("ArrowLeft");
      await expect(plot).toHaveAttribute("data-crosshair-date", "2025-12-01");
      await page.keyboard.press("PageDown");
      await expect(plot).toHaveAttribute("data-crosshair-date", "2026-11-01");
      await page.keyboard.press("Home");
      await expect(plot).toHaveAttribute("data-crosshair-date", "2025-12-01");
      await page.keyboard.press("ArrowRight");
      await expect(plot).toHaveAttribute("data-crosshair-date", "2026-01-01");

      await page.keyboard.press("Escape");
      await expect(chart.locator("[data-series-label]")).toBeHidden();
      await expect(chart.locator("[data-series-crosshair]")).toBeHidden();
      await expect(live).toHaveText("");
      await expect(plot).not.toHaveAttribute("data-crosshair-date", /.*/);

      // The policy chart snaps to decision dates and announces the day.
      await policyChart(page).scrollIntoViewIfNeeded();
      await expect(policyChart(page)).toHaveAttribute("data-series-state", "drawn");
      await plotOf(policyChart(page)).focus();
      await page.keyboard.press("End");
      await expect(liveOf(policyChart(page))).toHaveText(c.announce.policyEnd);
    });

    test(`/${c.lang}/learn/${ARTICLE}/: View as table`, async ({ page }) => {
      await open(page, c.lang);
      const chart = cpiChart(page);
      const toggle = chart.getByRole("button", { name: c.viewTable });
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      const tableId = await toggle.getAttribute("aria-controls");
      await expect(page.locator(`#${tableId}`)).toBeHidden();
      expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      const table = page.locator(`#${tableId} table`);
      await expect(table.locator("caption")).toHaveText(c.tableCaption);
      await expect(table.locator("thead th")).toHaveText([...c.headers]);
      await expect(table.locator("tbody tr")).toHaveCount(12);
      await expect(table.locator("tbody tr").first().locator("th, td")).toHaveText([...c.firstRow]);
      await expect(table.locator("tbody tr").last().locator("th, td")).toHaveText([...c.lastRow]);
      await expect(table.locator('tbody th[scope="row"]')).toHaveCount(12);
      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(page.locator(`#${tableId}`)).toBeHidden();

      // Policy: one row per month with a decision (9 months).
      await policyChart(page).scrollIntoViewIfNeeded();
      await expect(policyChart(page)).toHaveAttribute("data-series-state", "drawn");
      await policyChart(page).getByRole("button", { name: c.viewTable }).click();
      await expect(policyChart(page).locator("table tbody tr")).toHaveCount(9);
    });

    test(`/${c.lang}/learn/${ARTICLE}/: load failure shows the message and Try again, which recovers`, async ({ page }) => {
      await page.route(CPI_URL, (route) => route.fulfill({ status: 404, body: "Not found" }));
      await open(page, c.lang, cpiChart, "failed");
      const chart = cpiChart(page);
      await expect(chart.getByRole("alert")).toHaveText(new RegExp(`^\\s*${c.failed.replace(/[.]/g, "\\.")}`));
      await expect(chart.locator("[data-series-skeleton]")).toBeHidden();
      await expect(plotOf(chart)).toBeHidden();
      await expect(plotOf(chart).locator("svg")).toHaveCount(0);
      await expect(chart.locator("[data-series-summary]")).toBeHidden();
      await expect(chart.locator("[data-series-caption]")).toBeHidden();
      await expect(chart.locator("[data-series-table-toggle]")).toBeHidden();
      await expect(chart.locator("[data-series-table]")).toBeHidden();
      // The other chart is unaffected.
      await policyChart(page).scrollIntoViewIfNeeded();
      await expect(policyChart(page)).toHaveAttribute("data-series-state", "drawn");

      const retry = chart.getByRole("button", { name: c.retry });
      expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await page.unroute(CPI_URL);
      await retry.focus();
      await page.keyboard.press("Enter");
      await expect(chart).toHaveAttribute("data-series-state", "drawn");
      // Focus stays in the region, on its heading, when the button hides.
      await expect(chart.getByRole("heading", { level: 2 })).toBeFocused();
      await expect(chart.getByRole("alert")).toBeHidden();
      await expect(chart.locator("[data-series-summary]")).toHaveText(c.cpiSummary);
      await expect(plotOf(chart).locator("svg")).toHaveCount(1);
    });

    test(`/${c.lang}/learn/${ARTICLE}/: an empty file shows the empty text, no axes, no table toggle`, async ({ page }) => {
      await page.route(CPI_URL, (route) => route.fulfill({ status: 200, contentType: "application/json", body: "[]" }));
      await open(page, c.lang, cpiChart, "empty");
      const chart = cpiChart(page);
      await expect(chart.locator("[data-series-empty]")).toHaveText(c.empty);
      await expect(chart.locator("[data-series-empty]")).toBeVisible();
      await expect(plotOf(chart)).toBeHidden();
      await expect(chart.locator("svg")).toHaveCount(0);
      await expect(chart.locator("[data-series-table-toggle]")).toBeHidden();
      await expect(chart.locator("[data-series-summary]")).toBeHidden();
      await expect(chart.getByRole("alert")).toBeHidden();
    });
  }

  for (const [name, fulfil] of [
    ["network error", null],
    ["invalid JSON", { status: 200, contentType: "application/json", body: "[{" }],
    ["a file that fails the schema", { status: 200, contentType: "application/json", body: '[{"series":"cpi-yoy"}]' }],
    [
      "another series' file",
      {
        status: 200,
        contentType: "application/json",
        body: '[{"series":"policy-rate","date":"2026-11-27","value":10,"unit":"percent","source":"TCMB_EVDS","sourceLabel":"TCMB EVDS"}]',
      },
    ],
  ] as const) {
    test(`load failure (${name}): the failure state`, async ({ page }) => {
      await page.route(CPI_URL, (route) => (fulfil === null ? route.abort("failed") : route.fulfill(fulfil)));
      await open(page, "en", cpiChart, "failed");
      await expect(cpiChart(page).getByText("Chart data couldn't load.")).toBeVisible();
      await expect(cpiChart(page).getByRole("button", { name: "Try again" })).toBeVisible();
    });
  }

  test("one Observation: a dot and the one-value sentence", async ({ page }) => {
    await page.route(CPI_URL, (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: '[{"series":"cpi-yoy","date":"2026-10-01","value":47.1,"unit":"percent","source":"TUIK_EVDS","sourceLabel":"TÜİK via TCMB EVDS"}]',
      }),
    );
    await open(page, "en");
    const chart = cpiChart(page);
    await expect(chart.locator("[data-series-summary]")).toHaveText("One value in this range: 47.1% in Oct 2026.");
    await expect(plotOf(chart).locator("svg circle")).toHaveCount(1);
    await plotOf(chart).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(liveOf(chart)).toHaveText("Oct 2026, 47.1 percent, source TÜİK via TCMB EVDS");
  });

  test("a missing CPI month breaks the line and leaves the month out of the table", async ({ page }) => {
    const months = ["2026-01-01", "2026-02-01", "2026-04-01", "2026-05-01"];
    const body = JSON.stringify(
      months.map((date, i) => ({ series: "cpi-yoy", date, value: 10 + i, unit: "percent", source: "TUIK_EVDS", sourceLabel: "TÜİK via TCMB EVDS" })),
    );
    await page.route(CPI_URL, (route) => route.fulfill({ status: 200, contentType: "application/json", body }));
    await open(page, "en");
    const chart = cpiChart(page);
    await expect(plotOf(chart)).toHaveAttribute("data-segments", "2");
    await chart.getByRole("button", { name: "View as table" }).click();
    await expect(chart.locator("table tbody th")).toHaveText(["Jan 2026", "Feb 2026", "Apr 2026", "May 2026"]);
  });

  test("the line is the chart-line token; the crosshair has no transition under reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await open(page, "en");
    const chart = cpiChart(page);
    const plot = plotOf(chart);
    const { line, token } = await plot.evaluate((el) => {
      const path = el.querySelector<SVGElement>(".series-chart__line path, path.series-chart__line");
      const probe = document.createElement("span");
      probe.style.color = "var(--color-chart-line)";
      document.body.append(probe);
      const result = { line: path ? getComputedStyle(path).stroke : "", token: getComputedStyle(probe).color };
      probe.remove();
      return result;
    });
    expect(line).toBe(token);
    await expect(plot).toHaveCSS("touch-action", "pan-y");
    await plot.focus();
    await page.keyboard.press("End");
    await expect(chart.locator("[data-series-label]")).toBeVisible();
    for (const sel of ["[data-series-crosshair]", "[data-series-crosshair-rule]", "[data-series-crosshair-dot]", "[data-series-label]"]) {
      expect(await chart.locator(sel).evaluate((el) => getComputedStyle(el).transitionDuration), sel).toBe("0s");
    }
  });

  test("click places the chip on a month (month, value, source); mouse moves never announce", async ({ page }) => {
    await page.clock.install();
    await open(page, "en");
    const chart = cpiChart(page);
    const plot = plotOf(chart);
    const chip = chart.locator("[data-series-label]");
    const box = (await plot.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(chip).toBeVisible();
    const lines = chip.locator(".series-chart__label-line");
    await expect(lines).toHaveCount(3);
    await expect(lines.nth(0)).toHaveText(/^[A-Z][a-z]{2,3} 202[56]$/);
    await expect(lines.nth(1)).toHaveText(/^\d+\.\d%$/);
    await expect(lines.nth(2)).toHaveText("TÜİK via TCMB EVDS");
    const clicked = await plot.getAttribute("data-crosshair-date");
    // A fixture month (Dec 2025 – Nov 2026), never an invented day.
    expect(clicked).toMatch(/^(2025-12|2026-(0[1-9]|1[01]))-01$/);

    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height / 2, { steps: 5 });
    await expect(plot).not.toHaveAttribute("data-crosshair-date", clicked ?? "");
    await page.clock.runFor(1000);
    await expect(liveOf(chart)).toHaveText("");
  });

  test("hover places the crosshair; leaving the unfocused plot hides it", async ({ page }) => {
    await open(page, "en");
    const chart = cpiChart(page);
    const box = (await plotOf(chart).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(chart.locator("[data-series-label]")).toBeVisible();
    await expect(plotOf(chart)).not.toBeFocused();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height + 80);
    await expect(chart.locator("[data-series-label]")).toBeHidden();
    await expect(chart.locator("[data-series-crosshair]")).toBeHidden();
    await expect(liveOf(chart)).toHaveText("");
  });

  test("Esc dismisses a hover-placed chip while the plot is not focused", async ({ page }) => {
    await open(page, "en");
    const chart = cpiChart(page);
    const box = (await plotOf(chart).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await expect(chart.locator("[data-series-label]")).toBeVisible();
    await expect(plotOf(chart)).not.toBeFocused();
    await page.keyboard.press("Escape");
    await expect(chart.locator("[data-series-label]")).toBeHidden();
    await expect(chart.locator("[data-series-crosshair]")).toBeHidden();
  });

  test("a tap places the crosshair and announces at touch end", async ({ browser }) => {
    const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } });
    const page = await context.newPage();
    await open(page, "en");
    const chart = cpiChart(page);
    const box = (await plotOf(chart).boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(chart.locator("[data-series-label]")).toBeVisible();
    await expect(liveOf(chart)).toHaveText(/^[A-Z][a-z]{2,3} 202[56], \d+\.\d percent, source TÜİK via TCMB EVDS$/);
    await context.close();
  });

  test("a resize redraws and keeps the crosshair, the chip and the open table", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, "en");
    const chart = cpiChart(page);
    const plot = plotOf(chart);
    await plot.focus();
    await page.keyboard.press("End");
    await expect(plot).toHaveAttribute("data-crosshair-date", "2026-11-01");
    const toggle = chart.getByRole("button", { name: "View as table" });
    await toggle.click();
    const width = Number(await plot.locator("svg").getAttribute("width"));

    await page.setViewportSize({ width: 600, height: 800 });
    await expect.poll(async () => Number(await plot.locator("svg").getAttribute("width"))).not.toBe(width);
    expect(Number(await plot.locator("svg").getAttribute("width"))).toBeLessThan(width);
    await expect(plot).toHaveAttribute("data-crosshair-date", "2026-11-01");
    await expect(chart.locator("[data-series-label]")).toBeVisible();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(chart.locator("table tbody tr")).toHaveCount(12);
  });

  test("Plot and the series file load only when the chart nears the viewport", async ({ page }) => {
    // A short viewport: the IntersectionObserver looks one viewport ahead, so the Cards start out of range.
    await page.setViewportSize({ width: 1280, height: 120 });
    const requests: string[] = [];
    page.on("request", (req) => {
      const { pathname } = new URL(req.url());
      if (pathname.startsWith("/data/series/") || pathname.includes("series-chart-draw")) requests.push(pathname);
    });
    await page.goto(fx(`/en/learn/${ARTICLE}/`));
    await page.waitForLoadState("networkidle");
    const top = await cpiChart(page).evaluate((el) => el.getBoundingClientRect().top);
    expect(top).toBeGreaterThan(240);
    expect(requests).toEqual([]);
    await expect(cpiChart(page)).toHaveAttribute("aria-busy", "true");
    await cpiChart(page).scrollIntoViewIfNeeded();
    await expect(cpiChart(page)).toHaveAttribute("data-series-state", "drawn");
    expect(requests.some((p) => p.includes("series-chart-draw"))).toBe(true);
    expect(requests).toContain("/data/series/cpi-yoy.json");
  });

  test("no sideways scroll at 320px with both tables open", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    for (const chart of [cpiChart, policyChart]) {
      if (chart === cpiChart) await open(page, "tr");
      await chart(page).scrollIntoViewIfNeeded();
      await expect(chart(page)).toHaveAttribute("data-series-state", "drawn");
      await chart(page).getByRole("button", { name: "Tablo olarak göster" }).click();
    }
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });

  for (const scheme of ["light", "dark"] as const) {
    for (const lang of ["en", "tr"]) {
      test(`/${lang}/learn/${ARTICLE}/: axe clean with both charts drawn, a crosshair and a table, in ${scheme} mode`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await open(page, lang);
        await policyChart(page).scrollIntoViewIfNeeded();
        await expect(policyChart(page)).toHaveAttribute("data-series-state", "drawn");
        await plotOf(cpiChart(page)).focus();
        await page.keyboard.press("End");
        await cpiChart(page).locator("[data-series-table-toggle]").click();
        await expectNoAxeViolations(page);
      });
    }
  }
});
