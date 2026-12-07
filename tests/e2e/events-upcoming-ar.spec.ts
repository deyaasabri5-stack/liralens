import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Story 7.9: native Arabic Event Summaries and Upcoming notes, proven on the fixture build
// (PUBLIC_LL_FIXTURE_LOCALES=ar,ru in playwright.config.ts). The reviewed fixture translations are
// tests/fixtures/site-events/events/{2025-03-fixture-rate-decision,2024-08-fixture-unclear-move}/ar.md
// and tests/fixtures/site-upcoming/upcoming/{cpi-release-2026-12-03,tcmb-decision-2026-12-10}/ar.md;
// their sources carry `lang: en`. 2023-06-fixture-rate-decision and the other notes stay without
// ar.md, so their fallback is tested in tests/e2e/translation-fallback.spec.ts and below. The real
// Arabic drafts are unreviewed and never built (the real build is TR/EN). Keep FIXTURE_ORIGIN in sync
// with FIXTURE_PORT in playwright.config.ts.
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

type Dict = Record<string, string>;
const ar: Dict = JSON.parse(readFileSync(fileURLToPath(new URL("../../src/i18n/ar.json", import.meta.url)), "utf8"));

const NORMAL = "2025-03-fixture-rate-decision";
const NORMAL_TITLE = "بيانات اختبار: البنك المركزي يُبقي سعر الفائدة الأساسي دون تغيير";
const UNCLEAR = "2024-08-fixture-unclear-move";
const UNCLEAR_TITLE = "بيانات اختبار: حركة كبيرة بلا سبب واضح";
const ist = (local: string) => new Date(`${local}+03:00`);

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

/** Every source row: its kind, and the lang/dir of its title and outlet. */
const sourceRows = (page: Page, list: string) =>
  page.locator(`${list} > li`).evaluateAll((els) =>
    els.map((li) => {
      const title = li.querySelector(".event-sources__title")!;
      const outlet = li.querySelector(".event-sources__outlet");
      const hidden = li.querySelector(".visually-hidden")!;
      return {
        kind: li.getAttribute("data-source-kind"),
        titleLang: title.getAttribute("lang"),
        titleDir: title.getAttribute("dir"),
        outletLang: outlet?.getAttribute("lang") ?? null,
        outletDir: outlet?.getAttribute("dir") ?? null,
        hiddenLang: hidden.closest("[lang]")!.getAttribute("lang"),
        hidden: hidden.textContent,
      };
    }),
  );

test.describe("native Arabic Event page (fixture)", () => {
  test(`/ar/events/${NORMAL}/: Arabic title and body, no notice, localized title, sources with lang`, async ({ page }) => {
    const res = await page.goto(fx(`/ar/events/${NORMAL}/`));
    expect(res?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText(NORMAL_TITLE);
    expect(await h1.getAttribute("lang")).toBeNull();
    const body = page.locator("[data-event-body]");
    await expect(body).toContainText("هذا حدث اختباري مصطنع");
    expect(await body.getAttribute("lang")).toBeNull();
    await expect(page.locator("[data-translation-notice]")).toHaveCount(0);
    await expect(page).toHaveTitle(`${NORMAL_TITLE} · ${ar["Site.name"]}`);

    // Sources: official first; the English titles and outlets carry lang="en" and dir="ltr"; the
    // hidden "opens in a new tab" stays Arabic.
    const rows = await sourceRows(page, "[data-event-sources]");
    expect(rows.map((r) => r.kind)).toEqual(["official", "news"]);
    for (const r of rows) {
      expect(r).toMatchObject({ titleLang: "en", titleDir: "ltr", outletLang: "en", outletDir: "ltr", hiddenLang: "ar" });
      expect(r.hidden).toBe(` (${ar["Event.opensNewTab"]})`);
    }
    // Citations in the body jump to the source rows.
    for (const href of await body.locator("a[href^='#src-']").evaluateAll((els) => els.map((el) => el.getAttribute("href")!))) {
      await expect(page.locator(href)).toHaveCount(1);
    }
    await expectNoAxeViolations(page);
  });

  test("an English page shows the same sources without lang attributes", async ({ page }) => {
    await page.goto(fx(`/en/events/${NORMAL}/`));
    const rows = await sourceRows(page, "[data-event-sources]");
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) expect(r).toMatchObject({ titleLang: null, titleDir: null, outletLang: null, outletDir: null });
  });

  test(`/ar/events/${UNCLEAR}/: the Arabic cause-unclear sentence above the sources, no body`, async ({ page }) => {
    await page.goto(fx(`/ar/events/${UNCLEAR}/`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(UNCLEAR_TITLE);
    await expect(page.locator("[data-cause-unclear]")).toHaveText(ar["Event.causeUnclear"]!);
    await expect(page.locator("[data-event-body]")).toHaveCount(0);
    await expect(page.locator("[data-translation-notice]")).toHaveCount(0);
    const order = await page.locator(".event-summary").evaluate((el) =>
      [...el.children].map((c) => (c.hasAttribute("data-cause-unclear") ? "unclear" : c.classList.contains("event-summary__sources") ? "sources" : "other")),
    );
    expect(order.indexOf("unclear")).toBeLessThan(order.indexOf("sources"));
  });

  test("Share on an Arabic Event copies the /ar/ address", async ({ page }) => {
    await page.addInitScript(() => {
      delete (Navigator.prototype as { share?: unknown }).share;
      Object.defineProperty(Navigator.prototype, "clipboard", {
        configurable: true,
        get: () => ({
          writeText: async (text: string) => {
            (window as unknown as { __copied: string }).__copied = text;
          },
        }),
      });
    });
    await page.goto(fx(`/ar/events/${NORMAL}/`));
    await page.getByRole("button", { name: ar["Share.button"], exact: true }).click();
    await expect(page.locator("[data-toast-message]")).toHaveText(ar["Share.copied"]!);
    expect(await page.evaluate(() => (window as unknown as { __copied: string }).__copied)).toBe(fx(`/ar/events/${NORMAL}/`));
  });
});

async function openUsd5Y(page: Page) {
  await page.goto(fx("/ar/currency/usd/"));
  const chart = page.locator("[data-rate-chart]");
  await chart.scrollIntoViewIfNeeded();
  await expect(chart).toHaveAttribute("data-drawn-range", "1Y");
  await expect(chart).not.toHaveAttribute("aria-busy", "true");
  await page.locator('input[data-chart-range][value="5Y"]').check();
  await expect(chart).toHaveAttribute("data-drawn-range", "5Y");
}

test.describe("Arabic Event in the sheet and the side panel (fixture)", () => {
  test.describe("phone", () => {
    test.use({ viewport: { width: 375, height: 740 } });
    // At this width the 2024-08 marker sits in a cluster, so the "Events in this range" row opens it.
    test("an Event row on /ar/currency/usd/ opens the sheet in Arabic", async ({ page }) => {
      await openUsd5Y(page);
      await page.locator(`[data-events-in-range] li[data-event-id="${UNCLEAR}"] a`).click();
      const dialog = page.getByRole("dialog", { name: UNCLEAR_TITLE });
      await expect(dialog).toBeVisible();
      await expect(dialog.locator("[data-cause-unclear]")).toHaveText(ar["Event.causeUnclear"]!);
      await expect(dialog.locator("[data-translation-notice]")).toHaveCount(0);
      await expect(page).toHaveURL(fx(`/ar/events/${UNCLEAR}/`));
    });
  });

  test.describe("desktop", () => {
    test.use({ viewport: { width: 1280, height: 800 } });
    test("a list row on /ar/currency/usd/ opens the panel in Arabic", async ({ page }) => {
      await openUsd5Y(page);
      await page.locator(`[data-events-in-range] li[data-event-id="${UNCLEAR}"] a`).click();
      const region = page.getByRole("region", { name: UNCLEAR_TITLE });
      await expect(region).toBeVisible();
      await expect(region.getByRole("heading", { level: 2, name: UNCLEAR_TITLE })).toBeFocused();
      await expect(region.locator("[data-cause-unclear]")).toHaveText(ar["Event.causeUnclear"]!);
      await expect(page).toHaveURL(fx(`/ar/events/${UNCLEAR}/`));
      await expect(page).toHaveTitle(`${UNCLEAR_TITLE} · ${ar["Site.name"]}`);
    });
  });
});

test.describe("What's Ahead in Arabic (fixture)", () => {
  const row = (page: Page, id: string) => page.locator(`#upcoming-${id}`);

  test("a translated note: Arabic, no notice, date from the calendar, Arabic links, sources with lang", async ({ page }) => {
    await page.clock.setFixedTime(ist("2026-11-30T09:00:00"));
    await page.goto(fx("/ar/ahead/"));
    const native = row(page, "tcmb-decision-2026-12-10");
    await expect(native.locator("h2")).toHaveText("قرار فائدة مصطنع (tcmb-decision-2026-12-10)");
    expect(await native.locator("h2").getAttribute("lang")).toBeNull();
    await expect(native.locator("[data-upcoming-body]")).toContainText("فاجأت الأسواق");
    expect(await native.locator("[data-upcoming-body]").getAttribute("lang")).toBeNull();
    await expect(native.locator("[data-translation-notice]")).toHaveCount(0);
    await expect(native.locator("time")).toHaveAttribute("datetime", "2026-12-10");
    await expect(native.locator("time bdi")).toHaveText("10 ديسمبر 2026");
    await expect(native.locator("[data-official-link]")).toContainText(ar["Calendar.sourceTcmb"]!);
    await expect(native.locator("[data-past-effects-link]")).toHaveText(ar["Calendar.pastTcmb"]!);
    const rows = await sourceRows(page, `#upcoming-tcmb-decision-2026-12-10 [data-upcoming-sources]`);
    expect(rows[0]!.kind).toBe("official");
    expect(rows.some((r) => r.outletLang !== null)).toBe(true); // the news source has an outlet
    for (const r of rows) {
      expect(r).toMatchObject({ titleLang: "en", titleDir: "ltr", hiddenLang: "ar" });
      if (r.outletLang !== null) expect(r).toMatchObject({ outletLang: "en", outletDir: "ltr" });
      expect(r.hidden).toBe(` (${ar["Ahead.opensNewTab"]})`);
    }
    await expect(row(page, "cpi-release-2026-12-03").locator("[data-translation-notice]")).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test("an untranslated note: English with its lang and the notice", async ({ page }) => {
    await page.clock.setFixedTime(ist("2026-11-30T09:00:00"));
    await page.goto(fx("/ar/ahead/"));
    const fallback = row(page, "cpi-release-2026-12-10");
    await expect(fallback.locator("h2")).toHaveAttribute("lang", "en");
    await expect(fallback.locator("[data-upcoming-body]")).toHaveAttribute("lang", "en");
    await expect(fallback.locator("[data-upcoming-body]")).toHaveAttribute("dir", "ltr");
    await expect(fallback.locator("[data-translation-notice]")).toBeVisible();
  });

  test("after every date: the Arabic empty state with both official calendars", async ({ page }) => {
    await page.clock.setFixedTime(ist("2027-02-04T00:01:00"));
    await page.goto(fx("/ar/ahead/"));
    await page.waitForLoadState("load");
    const empty = page.locator("[data-ahead-empty]");
    await expect(empty).toBeVisible();
    await expect(empty.locator(".ahead-empty__text")).toHaveText(ar["Ahead.empty"]!);
    await expect(empty.locator('[data-calendar-link="tcmb-decision"]')).toBeVisible();
    await expect(empty.locator('[data-calendar-link="cpi-release"]')).toBeVisible();
    await expect(page.locator("[data-upcoming-list]")).toBeHidden();
  });
});
