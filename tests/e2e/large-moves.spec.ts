import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Story 2.9: "No explanation recorded yet for this move." on an unexplained Large Move. Runs against
// the fixture build (playwright.config.ts): tests/fixtures/site-data/derived/large-moves.json holds
// USD/TRY moves on 2023-06-22, 2024-08-05 and 2025-03-10 (each explained by a fixture Event) and on
// 2026-11-24 (unexplained), plus an unexplained EUR/TRY move on 2026-11-23. The synthetic USD/TRY
// history ends Fri 2026-11-27, so End then ← ×3 lands on Tue 2026-11-24.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
const LARGE_MOVES = "**/data/derived/large-moves.json";

const chart = (page: Page) => page.locator("[data-rate-chart]");
const plot = (page: Page) => page.locator("[data-chart-plot]");
const label = (page: Page) => page.locator("[data-chart-label]");
const lines = (page: Page) => label(page).locator(".rate-chart__label-line");
const live = (page: Page) => page.locator("[data-chart-live]");
const markers = (page: Page) => page.locator("[data-chart-markers] a.rate-chart__marker");

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

/**
 * Opens the page's chart and waits for it to draw and (unless `waitForMoves` is false) for the
 * controller to have processed the Large Moves file (`data-large-moves="done"`, loaded or failed).
 */
async function openChart(page: Page, path: string, waitForMoves = true) {
  await page.goto(fx(path));
  await chart(page).scrollIntoViewIfNeeded();
  await expect(chart(page)).toHaveAttribute("data-drawn-range", "1Y");
  await expect(chart(page)).not.toHaveAttribute("aria-busy", "true");
  if (waitForMoves) await expect(chart(page)).toHaveAttribute("data-large-moves", "done");
}

async function setRange(page: Page, range: string) {
  await page.locator(`input[data-chart-range][value="${range}"]`).check();
  await expect(chart(page)).toHaveAttribute("data-drawn-range", range);
}

/** Focuses the plot and steps End then ← `back` times. */
async function stepFromEnd(page: Page, back: number) {
  await plot(page).focus();
  await page.keyboard.press("End");
  for (let i = 0; i < back; i++) await page.keyboard.press("ArrowLeft");
}

const CASES = [
  {
    lang: "en",
    sentence: "No explanation recorded yet for this move.",
    live: /^24 Nov 2026, .* lira per USD, .*, source TCMB EVDS\. No explanation recorded yet for this move\.$/,
  },
  {
    lang: "tr",
    sentence: "Bu hareket için henüz bir açıklama kaydedilmedi.",
    live: /^24 Kasım 2026, USD başına .* lira, .*, kaynak TCMB EVDS\. Bu hareket için henüz bir açıklama kaydedilmedi\.$/,
  },
] as const;

test.describe("No explanation recorded yet (fixture Large Moves)", () => {
  for (const c of CASES) {
    test(`/${c.lang}/currency/usd/: the sentence on the unexplained move only`, async ({ page }) => {
      await openChart(page, `/${c.lang}/currency/usd/`);

      // 2026-11-24: an unexplained USD/TRY move ⇒ the label's last line and the end of the live phrase.
      await stepFromEnd(page, 3);
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2026-11-24");
      await expect(lines(page).last()).toHaveText(c.sentence);
      await expect(lines(page)).toHaveCount(4);
      await expect(live(page)).toHaveText(c.live);
      await expectNoAxeViolations(page);

      // 2026-11-25: an ordinary day.
      await page.keyboard.press("ArrowRight");
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2026-11-25");
      await expect(lines(page)).toHaveCount(3);
      await expect(label(page)).not.toContainText(c.sentence);
      await expect(live(page)).toContainText("2026");
      await expect(live(page)).not.toContainText(c.sentence);

      // 2026-11-23: a Large Move of EUR/TRY, not of this pair.
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2026-11-23");
      await expect(lines(page)).toHaveCount(3);
      await expect(label(page)).not.toContainText(c.sentence);
      await expect(live(page)).toContainText(c.lang === "en" ? "23 Nov 2026" : "23 Kasım 2026");
      await expect(live(page)).not.toContainText(c.sentence);
    });

    test(`/${c.lang}/currency/usd/ 5Y: explained moves show their Event, never the sentence`, async ({ page }) => {
      await openChart(page, `/${c.lang}/currency/usd/`);
      await setRange(page, "5Y");
      await plot(page).focus();
      for (const date of ["2023-06-22", "2024-08-05", "2025-03-10"]) {
        await page.keyboard.press("]");
        await expect(plot(page)).toHaveAttribute("data-crosshair-date", date);
        await expect(lines(page).last()).toHaveText(c.lang === "en" ? /^Event: / : /^Olay: /);
        await expect(label(page)).not.toContainText(c.sentence);
        await expect(live(page)).toContainText(c.lang === "en" ? "Event: " : "Olay: ");
        await expect(live(page)).not.toContainText(c.sentence);
      }
    });

    test(`/${c.lang}/currency/usd/: a failing Large Moves file leaves the chart working, with no sentence`, async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      page.on("console", (message) => {
        // The browser's own network log line for the 500 is not ours.
        if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) errors.push(message.text());
      });
      let requests = 0;
      await page.route(LARGE_MOVES, (route) => {
        requests += 1;
        return route.fulfill({ status: 500, body: "nope" });
      });
      await openChart(page, `/${c.lang}/currency/usd/`);
      expect(requests).toBe(1);
      await setRange(page, "5Y");
      await expect(markers(page)).not.toHaveCount(0);
      await stepFromEnd(page, 3);
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2026-11-24");
      await expect(lines(page)).toHaveCount(3);
      await expect(label(page)).not.toContainText(c.sentence);
      await expect(live(page)).toContainText(c.lang === "en" ? "24 Nov 2026" : "24 Kasım 2026");
      await expect(live(page)).not.toContainText(c.sentence);

      // Invalid JSON: the same.
      await page.unroute(LARGE_MOVES);
      let badRequests = 0;
      await page.route(LARGE_MOVES, (route) => {
        badRequests += 1;
        return route.fulfill({ status: 200, contentType: "application/json", body: "{not json" });
      });
      await openChart(page, `/${c.lang}/currency/usd/`);
      expect(badRequests).toBe(1);
      await stepFromEnd(page, 3);
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2026-11-24");
      await expect(lines(page)).toHaveCount(3);
      await expect(live(page)).toContainText(c.lang === "en" ? "24 Nov 2026" : "24 Kasım 2026");
      await expect(live(page)).not.toContainText(c.sentence);
      expect(errors).toEqual([]);
    });

    test(`/${c.lang}/currency/usd/: a Large Moves file arriving after the draw adds the sentence in place`, async ({ page }) => {
      let release!: () => void;
      const released = new Promise<void>((resolve) => (release = resolve));
      await page.route(LARGE_MOVES, async (route) => {
        await released;
        const response = await route.fetch();
        await route.fulfill({ response });
      });
      await openChart(page, `/${c.lang}/currency/usd/`, false);
      await expect(chart(page)).not.toHaveAttribute("data-large-moves", /.*/);
      await stepFromEnd(page, 3);
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2026-11-24");
      await expect(lines(page)).toHaveCount(3);
      await expect(label(page)).not.toContainText(c.sentence);

      release();
      await expect(chart(page)).toHaveAttribute("data-large-moves", "done");
      await expect(lines(page).last()).toHaveText(c.sentence);
      await expect(lines(page)).toHaveCount(4);
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2026-11-24");
    });
  }
});
