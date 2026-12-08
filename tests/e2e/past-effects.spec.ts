import { expect, test, type Page } from "@playwright/test";
import { existsSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { siteConfig } from "../../site.config";

// Story 4.5: What's Ahead's past-effects link lands on the USD/TRY History Chart at All with that
// type's Event Markers highlighted. Runs against the fixture build (playwright.config.ts): USD/TRY
// has the Events tcmb-decision 22 Jun 2023 and 10 Mar 2025, large-move 5 Aug 2024, cpi-release
// 17 Mar 2025 and other 24 Mar 2025 (none in 1Y or 1M). The three March 2025 Events always cluster
// on All; at 400px every USD/TRY Event is one cluster.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
/** The public origin the build writes into canonical links (site.config.ts). */
const SITE = siteConfig.siteUrl;

/** A moment in Europe/Istanbul (UTC+3 all year): the fixture build clock. */
const BUILD_CLOCK = new Date("2026-11-30T09:00:00+03:00");

/** The USD/TRY fixture Events and their types. */
const USD_EVENTS: Readonly<Record<string, string>> = {
  "2023-06-fixture-rate-decision": "tcmb-decision",
  "2024-08-fixture-unclear-move": "large-move",
  "2025-03-fixture-rate-decision": "tcmb-decision",
  "2025-03-fixture-cpi-release": "cpi-release",
  "2025-03-fixture-other": "other",
};

const chart = (page: Page) => page.locator("[data-rate-chart]");
const plot = (page: Page) => page.locator("[data-chart-plot]");
const status = (page: Page) => page.locator("[data-chart-highlight]");
const summary = (page: Page) => page.locator("[data-chart-summary]");
const layer = (page: Page) => page.locator("[data-chart-markers]");
const listRow = (page: Page, id: string) => page.locator(`[data-events-in-range] li[data-event-id="${id}"]`);

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

async function openChart(page: Page, path: string, range = "1Y") {
  await page.goto(fx(path));
  await waitForDraw(page, range);
}

async function waitForDraw(page: Page, range: string) {
  await chart(page).scrollIntoViewIfNeeded();
  await expect(chart(page)).toHaveAttribute("data-drawn-range", range);
  await expect(chart(page)).not.toHaveAttribute("aria-busy", "true");
}

/**
 * Every marker and cluster (and cluster list link) of the layer is `match` exactly when it holds an
 * Event of `type`; returns the number of lone matching markers.
 */
async function expectHighlight(page: Page, type: string): Promise<number> {
  const state = await layer(page).evaluate((el) => ({
    lone: [...el.querySelectorAll<HTMLElement>("a.rate-chart__marker")].map((a) => ({ id: a.dataset.eventId!, h: a.dataset.highlight })),
    clusters: [...el.querySelectorAll<HTMLElement>(".rate-chart__cluster")].map((b) => ({
      h: b.dataset.highlight,
      links: [...document.getElementById(b.getAttribute("aria-controls")!)!.querySelectorAll<HTMLElement>("a")].map((a) => ({
        id: a.dataset.eventId!,
        h: a.dataset.highlight,
      })),
    })),
  }));
  for (const m of state.lone) expect(m.h, m.id).toBe(USD_EVENTS[m.id] === type ? "match" : "dim");
  for (const c of state.clusters) {
    expect(c.h).toBe(c.links.some((l) => USD_EVENTS[l.id] === type) ? "match" : "dim");
    for (const l of c.links) expect(l.h, l.id).toBe(USD_EVENTS[l.id] === type ? "match" : "dim");
  }
  const drawn = state.lone.length + state.clusters.reduce((n, c) => n + c.links.length, 0);
  expect(drawn).toBe(Object.keys(USD_EVENTS).length);
  return state.lone.filter((m) => m.h === "match").length;
}

const CASES = [
  {
    lang: "en",
    pastTcmb: "Past rate decisions on the chart",
    pastTuik: "Past inflation releases on the chart",
    statusTcmb: "Showing past TCMB rate decisions.",
    statusTuik: "Showing past inflation releases.",
    noneTcmb: "No past TCMB rate decisions are marked on this chart yet.",
    countTcmb: "2 TCMB rate decisions are marked.",
    countTuik: "1 inflation release is marked.",
    showAll: "Show all events",
    wordTcmb: "TCMB rate decision",
    wordCpi: "CPI release",
  },
  {
    lang: "tr",
    pastTcmb: "Grafikte geçmiş faiz kararları",
    pastTuik: "Grafikte geçmiş enflasyon açıklamaları",
    statusTcmb: "Geçmiş TCMB faiz kararları gösteriliyor.",
    statusTuik: "Geçmiş enflasyon açıklamaları gösteriliyor.",
    noneTcmb: "Bu grafikte henüz işaretlenmiş geçmiş TCMB faiz kararı yok.",
    countTcmb: "2 TCMB faiz kararı işaretli.",
    countTuik: "1 enflasyon açıklaması işaretli.",
    showAll: "Tüm olayları göster",
    wordTcmb: "TCMB faiz kararı",
    wordCpi: "TÜFE açıklaması",
  },
] as const;

for (const c of CASES) {
  test.describe(`/${c.lang}/: past-effects link (fixture build)`, () => {
    const currency = `/${c.lang}/currency/usd/`;

    test("from What's Ahead: All checked, rate decisions highlighted, status, list words, summary, canonical, keys", async ({ page }) => {
      await page.clock.setFixedTime(BUILD_CLOCK);
      await page.goto(fx(`/${c.lang}/ahead/`));
      await page.locator("#upcoming-tcmb-decision-2026-12-10").getByRole("link", { name: c.pastTcmb, exact: true }).click();
      await expect(page).toHaveURL(fx(`${currency}?range=all&type=tcmb-decision`));
      await waitForDraw(page, "All");
      await expect(page.locator('input[data-chart-range][value="All"]')).toBeChecked();
      // The address is never rewritten.
      await expect(page).toHaveURL(fx(`${currency}?range=all&type=tcmb-decision`));

      // Markers: every rate decision match, others dim (at this width all five Events form one
      // cluster on All, which holds rate decisions, so it matches; its list marks each Event).
      await expectHighlight(page, "tcmb-decision");
      await expect(layer(page).locator('.rate-chart__cluster-link[data-highlight="match"]')).toHaveCount(2);
      await expect(layer(page).locator('.rate-chart__cluster-link[data-highlight="dim"]')).toHaveCount(3);

      // Status line: role status, text and a "Show all events" link without `type`.
      await expect(status(page)).toBeVisible();
      await expect(status(page)).toHaveAttribute("role", "status");
      await expect(status(page)).toHaveText(`${c.statusTcmb} ${c.showAll}`);
      const showAll = status(page).getByRole("link", { name: c.showAll, exact: true });
      await expect(showAll).toHaveAttribute("href", fx(`${currency}?range=all`));
      expect((await showAll.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      // Focus never moves.
      expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);

      // Events in this range: the rate decisions show the type word; the others are listed without it.
      for (const [id, type] of Object.entries(USD_EVENTS)) {
        await expect(listRow(page, id)).toBeVisible();
        const word = listRow(page, id).locator("[data-event-type-word]");
        if (type === "tcmb-decision") {
          await expect(word).toBeVisible();
          await expect(word).toHaveText(c.wordTcmb);
        } else {
          await expect(word).toBeHidden();
        }
      }

      // The text summary states the count; the canonical address has no query.
      await expect(summary(page)).toContainText(` ${c.countTcmb}`);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE}${currency}`);

      // Axe clean, light and dark.
      await expectNoAxeViolations(page);
      await page.emulateMedia({ colorScheme: "dark" });
      await expectNoAxeViolations(page);
      await page.emulateMedia({ colorScheme: "light" });

      // A range change keeps the highlight. On 5Y the 2023 and 2024 markers are lone: the rate
      // decision matches, the large move is dimmed and still focusable.
      await page.locator('input[data-chart-range][value="5Y"]').check();
      await waitForDraw(page, "5Y");
      expect(await expectHighlight(page, "tcmb-decision")).toBe(1);
      await expect(status(page)).toHaveText(`${c.statusTcmb} ${c.showAll}`);
      await expect(summary(page)).toContainText(` ${c.countTcmb}`);
      const match = layer(page).locator('a.rate-chart__marker[data-event-id="2023-06-fixture-rate-decision"]');
      await expect(match).toHaveAttribute("data-highlight", "match");
      const dim = layer(page).locator('a.rate-chart__marker[data-event-id="2024-08-fixture-unclear-move"]');
      await expect(dim).toHaveAttribute("data-highlight", "dim");
      await dim.focus();
      await expect(dim).toBeFocused();
      // Match is larger than a plain marker; dim fades only the dot.
      const dot = async (id: string) =>
        layer(page)
          .locator(`a.rate-chart__marker[data-event-id="${id}"] .rate-chart__marker-dot`)
          .evaluate((el) => ({ size: el.getBoundingClientRect().width, opacity: getComputedStyle(el).opacity, link: getComputedStyle(el.parentElement!).opacity }));
      const [m, d] = [await dot("2023-06-fixture-rate-decision"), await dot("2024-08-fixture-unclear-move")];
      expect(m.size).toBeGreaterThan(d.size);
      expect(Number(d.opacity)).toBeLessThan(1);
      expect(d.link).toBe("1");
      expect(m.opacity).toBe("1");
      await expectNoAxeViolations(page);

      // [ / ] reach a highlighted marker; Enter opens the Event Summary side panel.
      await plot(page).focus();
      await page.keyboard.press("]");
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2023-06-22");
      await page.keyboard.press("]");
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2024-08-05");
      await page.keyboard.press("[");
      await expect(plot(page)).toHaveAttribute("data-crosshair-date", "2023-06-22");
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(fx(`/${c.lang}/events/2023-06-fixture-rate-decision/`));
      await expect(page.locator("[data-event-sheet] h2")).toBeFocused();
    });

    test("Show all events drops only the type", async ({ page }) => {
      await openChart(page, `${currency}?range=all&type=cpi-release&event=2023-06-fixture-rate-decision#h`, "All");
      const showAll = status(page).getByRole("link", { name: c.showAll, exact: true });
      await expect(showAll).toHaveAttribute("href", fx(`${currency}?range=all&event=2023-06-fixture-rate-decision#h`));
    });

    test("the CPI link highlights inflation releases", async ({ page }) => {
      await openChart(page, `${currency}?range=all&type=cpi-release`, "All");
      await expectHighlight(page, "cpi-release");
      await expect(status(page)).toHaveText(`${c.statusTuik} ${c.showAll}`);
      await expect(summary(page)).toContainText(` ${c.countTuik}`);
      await expect(listRow(page, "2025-03-fixture-cpi-release").locator("[data-event-type-word]")).toHaveText(c.wordCpi);
      await expect(listRow(page, "2025-03-fixture-cpi-release").locator("[data-event-type-word]")).toBeVisible();
      await expect(listRow(page, "2023-06-fixture-rate-decision").locator("[data-event-type-word]")).toBeHidden();
    });

    test("a known type with none in the window: the none-marked status, no count sentence", async ({ page }) => {
      await openChart(page, `${currency}?range=1m&type=tcmb-decision`, "1M");
      await expect(page.locator('input[data-chart-range][value="1M"]')).toBeChecked();
      await expect(status(page)).toBeVisible();
      await expect(status(page)).toHaveText(`${c.noneTcmb} ${c.showAll}`);
      await expect(status(page).getByRole("link", { name: c.showAll, exact: true })).toHaveAttribute("href", fx(`${currency}?range=1m`));
      await expect(summary(page)).not.toContainText(c.countTcmb);
      await expect(page.locator('[data-highlight="match"]')).toHaveCount(0);
      await expectNoAxeViolations(page);
    });

    test("an unknown range keeps 1Y with the highlight; unknown types and other cases are ignored", async ({ page }) => {
      await openChart(page, `${currency}?range=10y&type=tcmb-decision`, "1Y");
      await expect(page.locator('input[data-chart-range][value="1Y"]')).toBeChecked();
      await expect(status(page)).toHaveText(`${c.noneTcmb} ${c.showAll}`);
      for (const query of ["?type=foo", "?type=crisis", "?type=TCMB-DECISION", "?range=ALL", "?range=ALL&type=Tcmb-decision"]) {
        await openChart(page, `${currency}${query}`, "1Y");
        await expect(status(page)).toBeHidden();
        await expect(status(page)).toBeEmpty();
        await expect(page.locator("[data-highlight]")).toHaveCount(0);
        await expect(page.locator("[data-event-type-word]:visible")).toHaveCount(0);
      }
      // Repeated keys: the first wins.
      await openChart(page, `${currency}?range=all&range=1m`, "All");
      await expect(status(page)).toBeHidden();
    });

    test("no query: unchanged default view", async ({ page }) => {
      await openChart(page, currency, "1Y");
      await expect(status(page)).toBeHidden();
      await expect(status(page)).toBeEmpty();
      await page.locator('input[data-chart-range][value="All"]').check();
      await waitForDraw(page, "All");
      await expect(page.locator("[data-highlight]")).toHaveCount(0);
    });
  });
}

test("at 400px every USD/TRY Event clusters: the cluster matches and its list marks each Event", async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 800 });
  await openChart(page, "/en/currency/usd/?range=all&type=tcmb-decision", "All");
  const cluster = layer(page).locator(".rate-chart__cluster");
  await expect(cluster).toHaveCount(1);
  await expect(cluster).toHaveAttribute("data-highlight", "match");
  await expectHighlight(page, "tcmb-decision");
  await cluster.click();
  await expect(layer(page).locator('.rate-chart__cluster-link[data-highlight="match"]')).toHaveCount(2);
  await expect(layer(page).locator('.rate-chart__cluster-link[data-highlight="dim"]')).toHaveCount(3);
  await expectNoAxeViolations(page);
  const widths = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(widths.scroll).toBeLessThanOrEqual(widths.client);
  // CPI: the cluster still holds one, so it matches too.
  await openChart(page, "/en/currency/usd/?range=all&type=cpi-release", "All");
  await expect(layer(page).locator(".rate-chart__cluster")).toHaveAttribute("data-highlight", "match");
});

test("real build: no visible status line on a Currency page, even with the past-effects query", async ({ page }) => {
  // Asserts today's empty data/ (no chart at all); once real rates exist the none-marked status is intended.
  test.skip(existsSync("data/latest.json"), "data/latest.json exists: the real build has rates now");
  for (const path of ["/en/currency/usd/", "/tr/currency/usd/", "/en/currency/usd/?range=all&type=tcmb-decision"]) {
    await page.goto(path);
    await page.locator("footer").scrollIntoViewIfNeeded();
    await expect(page.locator("[data-chart-highlight]:visible")).toHaveCount(0);
  }
});
