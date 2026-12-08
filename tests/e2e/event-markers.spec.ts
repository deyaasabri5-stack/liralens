import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Story 2.7: Event Markers and "Events in this range" on the History Chart. Runs against the fixture
// build (synthetic history and the synthetic Events in tests/fixtures/site-events/events, see
// playwright.config.ts); the last test checks the real build, which publishes 27 Events since 2026-12-08.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

const NORMAL = "2023-06-fixture-rate-decision";
const UNCLEAR = "2024-08-fixture-unclear-move";
const EURO = "2022-03-fixture-euro-move";

const chart = (page: Page) => page.locator("[data-rate-chart]");
// Lone markers (Story 2.8: cluster lists in the layer hold links too).
const markers = (page: Page) => page.locator("[data-chart-markers] a.rate-chart__marker");
const list = (page: Page) => page.locator("[data-events-in-range]");
const rows = (page: Page) => list(page).locator("li");
const empty = (page: Page) => list(page).locator("[data-events-empty]");
const summary = (page: Page) => page.locator("[data-chart-summary]");
const table = (page: Page) => page.locator("[data-chart-table] table");

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

async function openChart(page: Page, path: string, range = "1Y") {
  await page.goto(fx(path));
  await chart(page).scrollIntoViewIfNeeded();
  await expect(chart(page)).toHaveAttribute("data-drawn-range", range);
  await expect(chart(page)).not.toHaveAttribute("aria-busy", "true");
}

async function setRange(page: Page, range: string) {
  await page.locator(`input[data-chart-range][value="${range}"]`).check();
  await expect(chart(page)).toHaveAttribute("data-drawn-range", range);
}

const CASES = [
  {
    lang: "en",
    heading: "Events in this range",
    empty: "No Event Markers in this range",
    normalName: "Event: TCMB rate decision, 22 Jun 2023",
    unclearName: "Event: Large move, 5 Aug 2024",
    euroName: "Event: Other event, 15 Mar 2022",
    normalTitle: "Fixture: the central bank raises its policy rate",
    euroTitle: "Test verisi: Euro karşısında bir hareket",
    normalDate: "22 Jun 2023",
    withThree: /, with 3 Event Markers\.$/,
    withTwo: /, with 2 Event Markers\.$/,
    withFive: /, with 5 Event Markers\.$/,
    marker: "Event Marker",
    eventCol: "Event",
    eventCell: "Event: Fixture: the central bank raises its policy rate",
  },
  {
    lang: "tr",
    heading: "Bu aralıktaki olaylar",
    empty: "Bu aralıkta olay işareti yok",
    normalName: "Olay: TCMB faiz kararı, 22 Haziran 2023",
    unclearName: "Olay: Büyük hareket, 5 Ağustos 2024",
    euroName: "Olay: Diğer olay, 15 Mart 2022",
    normalTitle: "Test verisi: Merkez bankası politika faizini artırdı",
    euroTitle: "Test verisi: Euro karşısında bir hareket",
    normalDate: "22 Haziran 2023",
    withThree: /, 3 olay işaretiyle\.$/,
    withTwo: /, 2 olay işaretiyle\.$/,
    withFive: /, 5 olay işaretiyle\.$/,
    marker: "olay işaret",
    eventCol: "Olay",
    eventCell: "Olay: Test verisi: Merkez bankası politika faizini artırdı",
  },
] as const;

test.describe("Event Markers (fixture Events)", () => {
  for (const c of CASES) {
    // Story 2.10: from 768px the chart shares the 960px column with the Event panel, so on All the
    // three EUR Events (about 14 months apart) cluster; 5Y (from 27 Nov 2021) shows them as lone markers.
    test(`/${c.lang}/currency/eur/ 5Y: lira-wide and EUR Events, real links, hollow unclear, summary, table, list`, async ({ page }) => {
      await openChart(page, `/${c.lang}/currency/eur/`);
      await setRange(page, "5Y");
      await expect(markers(page)).toHaveCount(3);
      const normal = page.getByRole("link", { name: c.normalName, exact: true });
      await expect(normal).toHaveAttribute("href", `/${c.lang}/events/${NORMAL}/`);
      await expect(page.getByRole("link", { name: c.unclearName, exact: true })).toHaveAttribute("href", `/${c.lang}/events/${UNCLEAR}/`);
      await expect(page.getByRole("link", { name: c.euroName, exact: true })).toHaveAttribute("href", `/${c.lang}/events/${EURO}/`);
      // Not inside the role="img" plot (links there are hidden from assistive technology).
      await expect(page.locator("[data-chart-plot] a")).toHaveCount(0);
      await expect(page.locator("[data-chart-markers]")).toHaveAttribute("dir", "ltr");

      // A 44px hit area around a 12px dot; the cause-unclear marker is a hollow ring.
      const box = (await normal.boundingBox())!;
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      const dot = normal.locator(".rate-chart__marker-dot");
      const dotBox = (await dot.boundingBox())!;
      expect(Math.round(dotBox.width)).toBe(16); // 12px dot + 2px halo each side
      const unclear = page.locator(`[data-chart-markers] a[data-event-id="${UNCLEAR}"]`);
      await expect(unclear).toHaveClass(/rate-chart__marker--unclear/);
      const fills = await Promise.all(
        [normal, unclear].map((m) => m.locator(".rate-chart__marker-dot").evaluate((el) => getComputedStyle(el).backgroundColor)),
      );
      expect(fills[0]).not.toBe(fills[1]);
      expect(await unclear.locator(".rate-chart__marker-dot").evaluate((el) => getComputedStyle(el, "::before").borderTopWidth)).toBe("2px");

      // The marker sits on the line point: its centre is inside the plot.
      const plotBox = (await page.locator("[data-chart-plot]").boundingBox())!;
      const cx = box.x + box.width / 2;
      const cy = box.y + box.height / 2;
      expect(cx).toBeGreaterThan(plotBox.x);
      expect(cx).toBeLessThan(plotBox.x + plotBox.width);
      expect(cy).toBeGreaterThan(plotBox.y);
      expect(cy).toBeLessThan(plotBox.y + plotBox.height);

      // Keyboard order: the plot, then the markers (oldest first), each with a visible focus ring.
      await page.locator("[data-chart-plot]").focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Tab");
      await expect(normal).toBeFocused();
      expect(await normal.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");

      await expect(summary(page)).toHaveText(c.withThree);
      await page.locator("[data-chart-table-toggle]").click();
      await expect(table(page).locator('th[scope="col"]').last()).toHaveText(c.eventCol);
      await expect(table(page).locator("tbody td:last-child", { hasText: c.eventCell })).toHaveCount(1);

      // The list: after the chart section, all three rows (oldest first), each a link.
      await expect(list(page).getByRole("heading", { level: 2, name: c.heading })).toBeVisible();
      // Right after the chart section, outside it (Story 2.10: first in the Event panel that follows
      // the chart; only the chart's module script may sit between).
      expect(
        await chart(page).evaluate((el) => {
          let next = el.nextElementSibling;
          while (next?.tagName === "SCRIPT") next = next.nextElementSibling;
          const first = next?.matches("aside.event-panel") ? next.firstElementChild : null;
          return first?.hasAttribute("data-events-in-range") === true && !el.contains(first);
        }),
      ).toBe(true);
      await expect(rows(page)).toHaveCount(3);
      for (const row of await rows(page).all()) await expect(row).toBeVisible();
      await expect(rows(page).nth(0).getByRole("link")).toHaveAttribute("href", `/${c.lang}/events/${EURO}/`);
      await expect(rows(page).nth(1).getByRole("link")).toHaveAttribute("href", `/${c.lang}/events/${NORMAL}/`);
      await expect(rows(page).nth(1).getByRole("link")).toHaveAccessibleName(new RegExp(`${c.normalDate}.*${c.normalTitle}`));
      await expect(rows(page).nth(0)).toContainText(c.euroTitle);
      const rowBox = (await rows(page).nth(0).getByRole("link").boundingBox())!;
      expect(rowBox.height).toBeGreaterThanOrEqual(44);
      await expect(empty(page)).toBeHidden();
      await expect(rows(page).locator(".events-in-range__dot")).toHaveCount(3);
      await expect(rows(page).locator(".events-in-range__dot").first()).toHaveAttribute("aria-hidden", "true");
    });

    // Story 2.10: 5Y, where the lira-wide Events stay apart beside the Event panel (see above).
    test(`/${c.lang}/currency/usd/ and gbp/ 5Y: lira-wide Events only, the EUR Event absent`, async ({ page }) => {
      // Story 2.8: USD/TRY also has the three USD-only fixture Events of March 2025, clustered.
      for (const [code, rowCount, withN] of [
        ["usd", 5, c.withFive],
        ["gbp", 2, c.withTwo],
      ] as const) {
        await openChart(page, `/${c.lang}/currency/${code}/`);
        await setRange(page, "5Y");
        // Every Event once in the layer, as a lone marker or a cluster item.
        await expect(page.locator("[data-chart-markers] a[data-event-id]")).toHaveCount(rowCount);
        // GBP has only the two lone markers (far apart at the default viewport on 5Y): none clustered.
        if (code === "gbp") await expect(markers(page)).toHaveCount(2);
        await expect(page.getByRole("link", { name: c.euroName })).toHaveCount(0);
        await expect(rows(page)).toHaveCount(rowCount);
        await expect(list(page).locator(`a[href="/${c.lang}/events/${EURO}/"]`)).toHaveCount(0);
        await expect(summary(page)).toHaveText(withN);
      }
    });

    test(`/${c.lang}/currency/eur/ 1Y: no Event in range — no markers, rows hidden, empty message, summary and table unchanged`, async ({ page }) => {
      await openChart(page, `/${c.lang}/currency/eur/`);
      await expect(markers(page)).toHaveCount(0);
      await expect(rows(page)).toHaveCount(3);
      for (const row of await rows(page).all()) await expect(row).toBeHidden();
      await expect(empty(page)).toBeVisible();
      await expect(empty(page)).toHaveText(c.empty);
      await expect(summary(page)).not.toContainText(c.marker);
      await page.locator("[data-chart-table-toggle]").click();
      await expect(table(page).locator('th[scope="col"]')).not.toContainText([c.eventCol]);
      // Back to a range with Events (5Y starts 27 Nov 2021: all three): rows and markers return.
      await setRange(page, "5Y");
      await expect(markers(page)).toHaveCount(3);
      await expect(empty(page)).toBeHidden();
      for (const row of await rows(page).all()) await expect(row).toBeVisible();
    });
  }

  test("markers are redrawn on resize and stay on the plot", async ({ page }) => {
    await openChart(page, "/en/currency/eur/");
    await setRange(page, "All");
    // Story 2.8: at 400px the markers may merge into a cluster, so follow the first marker or cluster.
    const first = page.locator("[data-chart-markers] > :is(a, button)").first();
    const before = (await first.boundingBox())!;
    await page.setViewportSize({ width: 400, height: 800 });
    // Redrawn for the new width: the marker moved and its centre is still inside the plot.
    await expect
      .poll(async () => {
        const box = await first.boundingBox();
        const plotBox = await page.locator("[data-chart-plot]").boundingBox();
        if (!box || !plotBox) return "not drawn";
        const cx = box.x + box.width / 2;
        return box.x !== before.x && cx > plotBox.x && cx < plotBox.x + plotBox.width ? "on plot" : "off";
      })
      .toBe("on plot");
    const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(widths.scroll).toBeLessThanOrEqual(widths.client);
  });

  test("chart load failure: the error shows and every list row stays visible", async ({ page }) => {
    await page.route("**/data/rates/EUR.json", (route) => route.abort("failed"));
    await page.goto(fx("/en/currency/eur/"));
    await chart(page).scrollIntoViewIfNeeded();
    await expect(page.locator("[data-chart-error]")).toBeVisible();
    await expect(markers(page)).toHaveCount(0);
    await expect(rows(page)).toHaveCount(3);
    for (const row of await rows(page).all()) await expect(row).toBeVisible();
    await expect(empty(page)).toBeHidden();
  });

  for (const lang of ["en", "tr"] as const) {
    test(`/${lang}/currency/eur/: no axe violations with markers drawn`, async ({ page }) => {
      await openChart(page, `/${lang}/currency/eur/`);
      await setRange(page, "5Y");
      await expect(markers(page)).toHaveCount(3);
      await expectNoAxeViolations(page);
    });

    test(`/${lang}/currency/eur/ without JavaScript: the list shows every row and its links resolve`, async ({ browser }) => {
      const context = await browser.newContext({ javaScriptEnabled: false });
      const page = await context.newPage();
      await page.goto(fx(`/${lang}/currency/eur/`));
      await expect(chart(page)).toBeHidden();
      await expect(list(page)).toBeVisible();
      await expect(rows(page)).toHaveCount(3);
      for (const row of await rows(page).all()) await expect(row).toBeVisible();
      await expect(empty(page)).toBeHidden();
      const hrefs = await rows(page).locator("a").evaluateAll((els) => els.map((el) => el.getAttribute("href")!));
      expect(hrefs).toHaveLength(3);
      for (const href of hrefs) expect((await page.request.get(fx(href))).status()).toBe(200);
      await context.close();
    });

    // axe needs to run a script in the page, which javaScriptEnabled: false forbids. A CSP of
    // script-src 'none' stops the page's own scripts instead (axe is injected over the protocol), so
    // the list is checked as a visitor without JS gets it: every row shown, nothing drawn.
    test(`/${lang}/currency/eur/ with the page's scripts blocked: no axe violations`, async ({ page }) => {
      await page.route(fx(`/${lang}/currency/eur/`), async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, headers: { ...response.headers(), "content-security-policy": "script-src 'none'" } });
      });
      await page.goto(fx(`/${lang}/currency/eur/`));
      await expect(rows(page)).toHaveCount(3);
      for (const row of await rows(page).all()) await expect(row).toBeVisible();
      await expect(markers(page)).toHaveCount(0);
      await expectNoAxeViolations(page);
    });
  }

  test("a pair with no applicable Event has no slice, list or marker layer", async ({ page }) => {
    // Every charted pair gets the lira-wide Events; KWD has no data, so no chart and no Events.
    await page.goto(fx("/en/currency/kwd/"));
    await expect(page.locator("[data-event-slice]")).toHaveCount(0);
    await expect(list(page)).toHaveCount(0);
    await expect(page.locator("[data-chart-markers]")).toHaveCount(0);
  });

  for (const lang of ["en", "tr"] as const) {
    test(`/${lang}/events/${NORMAL}/: its own marker is the current page; no Events in this range list`, async ({ page }) => {
      await page.goto(fx(`/${lang}/events/${NORMAL}/`));
      await chart(page).scrollIntoViewIfNeeded();
      await expect(chart(page)).toHaveAttribute("data-drawn-range", "1Y");
      const current = page.locator(`[data-chart-markers] a[data-event-id="${NORMAL}"]`);
      await expect(current).toHaveAttribute("aria-current", "page");
      await expect(page.locator('[data-chart-markers] a[aria-current="page"]')).toHaveCount(1);
      const dotBox = (await current.locator(".rate-chart__marker-dot").boundingBox())!;
      expect(Math.round(dotBox.width)).toBe(20); // 16px dot + 2px halo each side (the ring is an outline)
      expect(await current.locator(".rate-chart__marker-dot").evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
      await expect(list(page)).toHaveCount(0);
      await expectNoAxeViolations(page);
    });
  }

  test(`/tr/events/${UNCLEAR}/: the current marker is hollow and current`, async ({ page }) => {
    await page.goto(fx(`/tr/events/${UNCLEAR}/`));
    await chart(page).scrollIntoViewIfNeeded();
    const current = page.locator(`[data-chart-markers] a[data-event-id="${UNCLEAR}"]`);
    await expect(current).toHaveAttribute("aria-current", "page");
    await expect(current).toHaveClass(/rate-chart__marker--unclear/);
  });
});

test.describe("Event Markers (real build, published Events)", () => {
  test("/en/currency/usd/ marks the published Events on their Rate Dates (14:00 decisions on the next bulletin)", async ({ page }) => {
    await page.goto("/en/currency/usd/");
    await expect(page.locator("[data-event-slice]")).toHaveCount(1);
    const slice = JSON.parse((await page.locator("[data-event-slice]").textContent()) ?? "[]") as unknown;
    const text = JSON.stringify(slice);
    // Scheduled TCMB decisions (14:00) sit on the next bulletin; the BDDK rule on Monday 27 June 2022.
    for (const [id, rateDate] of [
      ["2018-09-tcmb-rate-decision", "2018-09-14"],
      ["2023-06-tcmb-rate-decision", "2023-06-23"],
      ["2023-08-tcmb-rate-hike", "2023-08-25"],
      ["2024-03-tcmb-rate-decision", "2024-03-22"],
      ["2021-11-tcmb-rate-cut", "2021-11-19"],
      ["2022-06-bddk-lira-loan-curbs", "2022-06-27"],
      ["2018-05-tcmb-emergency-hike", "2018-05-23"],
    ] as const) {
      expect(text).toMatch(new RegExp(`"id":"${id}"[^}]*"rateDate":"${rateDate}"|"rateDate":"${rateDate}"[^}]*"id":"${id}"`));
    }
    expect(text).not.toContain("2024-08-unexplained-lira-move");
  });
});
