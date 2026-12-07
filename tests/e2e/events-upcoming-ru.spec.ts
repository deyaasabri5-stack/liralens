import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Story 7.10: native Russian Event Summaries and Upcoming notes, proven on the fixture build
// (PUBLIC_LL_FIXTURE_LOCALES=ar,ru in playwright.config.ts); the Russian twin of
// events-upcoming-ar.spec.ts. The reviewed fixture translations are
// tests/fixtures/site-events/events/{2025-03-fixture-rate-decision,2024-08-fixture-unclear-move}/ru.md
// and tests/fixtures/site-upcoming/upcoming/{cpi-release-2026-12-03,tcmb-decision-2026-12-10}/ru.md;
// their sources carry `lang: en`. 2023-06-fixture-rate-decision and the other notes stay without
// ru.md, so their fallback is tested in tests/e2e/translation-fallback.spec.ts and below. Russian is
// LTR, so English sources get `lang` but no `dir`. The real Russian drafts are unreviewed and never
// built (the real build is TR/EN). Keep FIXTURE_ORIGIN in sync with FIXTURE_PORT in playwright.config.ts.
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

type Dict = Record<string, string>;
const ru: Dict = JSON.parse(readFileSync(fileURLToPath(new URL("../../src/i18n/ru.json", import.meta.url)), "utf8"));

const NORMAL = "2025-03-fixture-rate-decision";
const NORMAL_TITLE = "Тестовые данные: центральный банк сохранил ключевую ставку без изменений";
const UNCLEAR = "2024-08-fixture-unclear-move";
const UNCLEAR_TITLE = "Тестовые данные: сильное движение без ясной причины";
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

test.describe("native Russian Event page (fixture)", () => {
  test(`/ru/events/${NORMAL}/: Russian title and body, no notice, localized title, sources with lang`, async ({ page }) => {
    const res = await page.goto(fx(`/ru/events/${NORMAL}/`));
    expect(res?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", "ru");
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText(NORMAL_TITLE);
    expect(await h1.getAttribute("lang")).toBeNull();
    const body = page.locator("[data-event-body]");
    await expect(body).toContainText("Это синтетическое тестовое событие");
    expect(await body.getAttribute("lang")).toBeNull();
    await expect(page.locator("[data-translation-notice]")).toHaveCount(0);
    await expect(page).toHaveTitle(`${NORMAL_TITLE} · ${ru["Site.name"]}`);

    // Sources: official first; the English titles and outlets carry lang="en" and no dir (both LTR);
    // the hidden "opens in a new tab" stays Russian.
    const rows = await sourceRows(page, "[data-event-sources]");
    expect(rows.map((r) => r.kind)).toEqual(["official", "news"]);
    for (const r of rows) {
      expect(r).toMatchObject({ titleLang: "en", titleDir: null, outletLang: "en", outletDir: null, hiddenLang: "ru" });
      expect(r.hidden).toBe(` (${ru["Event.opensNewTab"]})`);
    }
    // Citations in the body jump to the source rows.
    const hrefs = await body.locator("a[href^='#src-']").evaluateAll((els) => els.map((el) => el.getAttribute("href")!));
    expect(hrefs.length).toBeGreaterThan(0);
    for (const href of hrefs) {
      await expect(page.locator(href)).toHaveCount(1);
    }
    await expectNoAxeViolations(page);
  });

  test(`/ru/events/${UNCLEAR}/: the Russian cause-unclear sentence above the sources, no body`, async ({ page }) => {
    await page.goto(fx(`/ru/events/${UNCLEAR}/`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(UNCLEAR_TITLE);
    await expect(page.locator("[data-cause-unclear]")).toHaveText(ru["Event.causeUnclear"]!);
    await expect(page.locator("[data-event-body]")).toHaveCount(0);
    await expect(page.locator("[data-translation-notice]")).toHaveCount(0);
    const order = await page.locator(".event-summary").evaluate((el) =>
      [...el.children].map((c) => (c.hasAttribute("data-cause-unclear") ? "unclear" : c.classList.contains("event-summary__sources") ? "sources" : "other")),
    );
    expect(order.indexOf("unclear")).toBeLessThan(order.indexOf("sources"));
  });

  test("Share on a Russian Event copies the /ru/ address", async ({ page }) => {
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
    await page.goto(fx(`/ru/events/${NORMAL}/`));
    await page.getByRole("button", { name: ru["Share.button"], exact: true }).click();
    await expect(page.locator("[data-toast-message]")).toHaveText(ru["Share.copied"]!);
    expect(await page.evaluate(() => (window as unknown as { __copied: string }).__copied)).toBe(fx(`/ru/events/${NORMAL}/`));
  });
});

async function openUsd5Y(page: Page) {
  await page.goto(fx("/ru/currency/usd/"));
  const chart = page.locator("[data-rate-chart]");
  await chart.scrollIntoViewIfNeeded();
  await expect(chart).toHaveAttribute("data-drawn-range", "1Y");
  await expect(chart).not.toHaveAttribute("aria-busy", "true");
  await page.locator('input[data-chart-range][value="5Y"]').check();
  await expect(chart).toHaveAttribute("data-drawn-range", "5Y");
}

test.describe("Russian Event in the sheet and the side panel (fixture)", () => {
  test.describe("phone", () => {
    test.use({ viewport: { width: 375, height: 740 } });
    // At this width the 2024-08 marker sits in a cluster, so the "Events in this range" row opens it.
    test("an Event row on /ru/currency/usd/ opens the sheet in Russian", async ({ page }) => {
      await openUsd5Y(page);
      await page.locator(`[data-events-in-range] li[data-event-id="${UNCLEAR}"] a`).click();
      const dialog = page.getByRole("dialog", { name: UNCLEAR_TITLE });
      await expect(dialog).toBeVisible();
      await expect(dialog.locator("[data-cause-unclear]")).toHaveText(ru["Event.causeUnclear"]!);
      await expect(dialog.locator("[data-translation-notice]")).toHaveCount(0);
      await expect(page).toHaveURL(fx(`/ru/events/${UNCLEAR}/`));
    });
  });

  test.describe("desktop", () => {
    test.use({ viewport: { width: 1280, height: 800 } });
    test("a list row on /ru/currency/usd/ opens the panel in Russian", async ({ page }) => {
      await openUsd5Y(page);
      await page.locator(`[data-events-in-range] li[data-event-id="${UNCLEAR}"] a`).click();
      const region = page.getByRole("region", { name: UNCLEAR_TITLE });
      await expect(region).toBeVisible();
      await expect(region.getByRole("heading", { level: 2, name: UNCLEAR_TITLE })).toBeFocused();
      await expect(region.locator("[data-cause-unclear]")).toHaveText(ru["Event.causeUnclear"]!);
      await expect(page).toHaveURL(fx(`/ru/events/${UNCLEAR}/`));
      await expect(page).toHaveTitle(`${UNCLEAR_TITLE} · ${ru["Site.name"]}`);
    });
  });
});

test.describe("What's Ahead in Russian (fixture)", () => {
  const row = (page: Page, id: string) => page.locator(`#upcoming-${id}`);

  test("a translated note: Russian, no notice, date from the calendar, Russian links, sources with lang", async ({ page }) => {
    await page.clock.setFixedTime(ist("2026-11-30T09:00:00"));
    await page.goto(fx("/ru/ahead/"));
    const native = row(page, "tcmb-decision-2026-12-10");
    await expect(native.locator("h2")).toHaveText("Синтетическое решение по ставке (tcmb-decision-2026-12-10)");
    expect(await native.locator("h2").getAttribute("lang")).toBeNull();
    await expect(native.locator("[data-upcoming-body]")).toContainText("удивившие рынки");
    expect(await native.locator("[data-upcoming-body]").getAttribute("lang")).toBeNull();
    await expect(native.locator("[data-translation-notice]")).toHaveCount(0);
    await expect(native.locator("time")).toHaveAttribute("datetime", "2026-12-10");
    await expect(native.locator("time bdi")).toHaveText("10 дек. 2026 г.");
    await expect(native.locator("[data-official-link]")).toContainText(ru["Calendar.sourceTcmb"]!);
    await expect(native.locator("[data-past-effects-link]")).toHaveText(ru["Calendar.pastTcmb"]!);
    const rows = await sourceRows(page, `#upcoming-tcmb-decision-2026-12-10 [data-upcoming-sources]`);
    expect(rows[0]!.kind).toBe("official");
    expect(rows.some((r) => r.outletLang !== null)).toBe(true); // the news source has an outlet
    for (const r of rows) {
      expect(r).toMatchObject({ titleLang: "en", titleDir: null, hiddenLang: "ru" });
      if (r.outletLang !== null) expect(r).toMatchObject({ outletLang: "en", outletDir: null });
      expect(r.hidden).toBe(` (${ru["Ahead.opensNewTab"]})`);
    }
    await expect(row(page, "cpi-release-2026-12-03").locator("[data-translation-notice]")).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test("an untranslated note: English with its lang and the notice", async ({ page }) => {
    await page.clock.setFixedTime(ist("2026-11-30T09:00:00"));
    await page.goto(fx("/ru/ahead/"));
    const fallback = row(page, "cpi-release-2026-12-10");
    await expect(fallback.locator("h2")).toHaveAttribute("lang", "en");
    await expect(fallback.locator("[data-upcoming-body]")).toHaveAttribute("lang", "en");
    // The fallback block always carries dir="ltr" (Story 7.4); on a Russian page that matches the page.
    await expect(fallback.locator("[data-upcoming-body]")).toHaveAttribute("dir", "ltr");
    await expect(fallback.locator("[data-translation-notice]")).toBeVisible();
  });

  test("after every date: the Russian empty state with both official calendars", async ({ page }) => {
    await page.clock.setFixedTime(ist("2027-02-04T00:01:00"));
    await page.goto(fx("/ru/ahead/"));
    await page.waitForLoadState("load");
    const empty = page.locator("[data-ahead-empty]");
    await expect(empty).toBeVisible();
    await expect(empty.locator(".ahead-empty__text")).toHaveText(ru["Ahead.empty"]!);
    await expect(empty.locator('[data-calendar-link="tcmb-decision"]')).toBeVisible();
    await expect(empty.locator('[data-calendar-link="cpi-release"]')).toBeVisible();
    await expect(page.locator("[data-upcoming-list]")).toBeHidden();
  });
});
