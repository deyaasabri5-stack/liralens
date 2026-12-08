import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { TR_EN, expectNoAxeViolations, expectShell, fx } from "./a11y-helpers";

// Story 8.7 (D3): the fixture states in TR and EN, light and dark: zero axe WCAG 2.0/2.1 A/AA
// violations and the page shell intact. Each setup is the one its feature spec uses (cited per state).
// The real build's empty Events list and Learn index are swept as templates in a11y-sweep.spec.ts (D1).

type Dict = Record<string, string>;
const readDict = (lang: string): Dict =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../src/i18n/${lang}.json`, import.meta.url)), "utf8"));
const DICT = { tr: readDict("tr"), en: readDict("en") } as const;
const SCHEMES = ["light", "dark"] as const;

/** A moment in Europe/Istanbul (UTC+3 all year). */
const ist = (local: string) => new Date(`${local}+03:00`);
/** The fixture build's clock: AED/TRY is built stale then (stale.spec.ts). */
const BUILD_NOW = ist("2026-11-30T09:00:00");
/** The Friday USD/TRY Rate is found stale in the browser (stale.spec.ts:51). */
const WEDNESDAY_LATE = ist("2026-12-02T17:00:00");
/** After every Upcoming date: What's Ahead's empty state (ahead.spec.ts:290). */
const AFTER_EVERY_DATE = ist("2027-02-04T00:01:00");

const NORMAL = "2023-06-fixture-rate-decision";
const UNCLEAR = "2024-08-fixture-unclear-move";

const chart = (page: Page) => page.locator("[data-rate-chart]").first();
const sheet = (page: Page) => page.locator("[data-event-sheet]");

async function openChart(page: Page, path: string) {
  await page.goto(fx(path));
  await chart(page).scrollIntoViewIfNeeded();
  await expect(chart(page)).toHaveAttribute("data-drawn-range", "1Y");
  await expect(chart(page)).not.toHaveAttribute("aria-busy", "true");
}

async function setRange(page: Page, range: string) {
  await page.locator(`input[data-chart-range][value="${range}"]`).check();
  await expect(chart(page)).toHaveAttribute("data-drawn-range", range);
}

/** Waits until the Event sheet's open animation has finished. */
const settled = (page: Page) => sheet(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)).then(() => undefined));

async function openSheetByAddress(page: Page, lang: string, id: string) {
  await page.goto(fx(`/${lang}/currency/usd/?event=${id}`));
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByRole("dialog")).toBeVisible();
  await settled(page);
}

/** One state: its name and how to reach it. `only` limits it to one language (a single-language fixture). */
interface State {
  readonly name: string;
  readonly path: string;
  readonly only?: "tr" | "en";
  readonly viewport?: { width: number; height: number };
  readonly setup: (page: Page, lang: "tr" | "en") => Promise<void>;
}

const STATES: readonly State[] = [
  {
    name: "Stale banner built stale",
    path: "currency/aed/",
    setup: async (page, lang) => {
      await page.clock.setFixedTime(BUILD_NOW);
      await page.goto(fx(`/${lang}/currency/aed/`));
      await page.waitForLoadState("load");
      await expect(page.locator("[data-stale-banner] > .stale-banner")).toBeVisible();
    },
  },
  {
    name: "Stale banner found client-side",
    path: "currency/usd/",
    setup: async (page, lang) => {
      await page.clock.setFixedTime(WEDNESDAY_LATE);
      await page.goto(fx(`/${lang}/currency/usd/`));
      await page.waitForLoadState("load");
      await expect(page.locator("[data-stale-banner] > .stale-banner")).toBeVisible();
    },
  },
  {
    name: "Converter error (12a)",
    path: "",
    setup: async (page, lang) => {
      await page.goto(fx(`/${lang}/`));
      await expect(page.locator("[data-converter]")).toHaveAttribute("data-ready", "true");
      await page.locator("#converter-top").fill("12a");
      await expect(page.locator("#converter-top-error")).toBeVisible();
      await expect(page.locator("#converter-top")).toHaveAttribute("aria-invalid", "true");
    },
  },
  {
    name: "picker open, Phase-2 search",
    path: "",
    setup: async (page, lang) => {
      await page.goto(fx(`/${lang}/`));
      await expect(page.locator("[data-converter]")).toHaveAttribute("data-ready", "true");
      await page.locator('[data-field="top"] [data-chip]').click();
      const search = page.locator("#converter-top-search");
      await expect(search).toBeFocused();
      await search.fill(lang === "tr" ? "Özbek somu" : "UZS");
      await expect(page.locator("#converter-top-picker [data-picker-message] p")).toContainText(lang === "tr" ? "Özbekistan somu" : "Uzbekistani som");
    },
  },
  {
    name: "Event sheet open (phone 375×740)",
    path: "currency/usd/",
    viewport: { width: 375, height: 740 },
    setup: async (page, lang) => openSheetByAddress(page, lang, NORMAL),
  },
  {
    name: "Event panel open (desktop 1280×800)",
    path: "currency/usd/",
    viewport: { width: 1280, height: 800 },
    setup: async (page, lang) => {
      await openChart(page, `/${lang}/currency/usd/`);
      await setRange(page, "5Y");
      await page.locator(`[data-events-in-range] li[data-event-id="${NORMAL}"] a`).click();
      await expect(sheet(page)).toBeVisible();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await settled(page);
    },
  },
  {
    name: "cause-unclear Event page",
    path: `events/${UNCLEAR}/`,
    setup: async (page, lang) => {
      await page.goto(fx(`/${lang}/events/${UNCLEAR}/`));
      await page.waitForLoadState("load");
    },
  },
  {
    name: "cause-unclear Event sheet open (phone 375×740)",
    path: "currency/usd/",
    viewport: { width: 375, height: 740 },
    setup: async (page, lang) => openSheetByAddress(page, lang, UNCLEAR),
  },
  {
    name: "missing-translation notice (Event in Turkish only)",
    path: "events/2022-03-fixture-euro-move/",
    only: "en",
    setup: async (page) => {
      await page.goto(fx("/en/events/2022-03-fixture-euro-move/"));
      await expect(page.locator("[data-translation-notice]").first()).toBeVisible();
    },
  },
  {
    name: "missing-translation notice (Article in English only)",
    path: "learn/fixture-english-only/",
    only: "tr",
    setup: async (page) => {
      await page.goto(fx("/tr/learn/fixture-english-only/"));
      await expect(page.locator("[data-translation-notice]").first()).toBeVisible();
    },
  },
  {
    name: "Outlook held-back and caution horizons",
    path: "outlook/gbp/",
    setup: async (page, lang) => {
      await page.goto(fx(`/${lang}/outlook/gbp/`));
      await expect(page.locator('[data-outlook-note="20"]')).toHaveAttribute("data-note-kind", "caution");
      await expect(page.locator('[data-outlook-note="60"]')).toHaveAttribute("data-note-kind", "held");
      await page.waitForLoadState("networkidle");
    },
  },
  {
    name: "Outlook without a Survey Marker panel",
    path: "outlook/eur/",
    setup: async (page, lang) => {
      await page.goto(fx(`/${lang}/outlook/eur/`));
      await page.waitForLoadState("networkidle");
      await expect(page.locator("[data-survey-marker]")).toHaveCount(0);
    },
  },
  {
    name: "What's Ahead empty",
    path: "ahead/",
    setup: async (page, lang) => {
      await page.clock.setFixedTime(AFTER_EVERY_DATE);
      await page.goto(fx(`/${lang}/ahead/`));
      await page.waitForLoadState("load");
      await expect(page.locator("[data-upcoming-list]")).toBeHidden();
      await expect(page.locator(".ahead-empty__text")).toBeVisible();
    },
  },
  {
    name: "Ad slot and donation link",
    path: "",
    setup: async (page, lang) => {
      await page.goto(fx(`/${lang}/`));
      await expect(page.locator("[data-ad-slot]")).toHaveCount(1);
      await expect(page.locator("[data-footer-donation]")).toHaveCount(1);
    },
  },
  {
    name: "Ad slot on a Learn Article",
    path: "learn/fixture-both-languages/",
    setup: async (page, lang) => {
      await page.goto(fx(`/${lang}/learn/fixture-both-languages/`));
      await expect(page.locator("[data-ad-slot]")).toHaveCount(1);
      await page.waitForLoadState("networkidle");
    },
  },
  {
    name: "consent banner shown",
    path: "",
    setup: async (page, lang) => {
      await page.addInitScript(() => {
        (window as unknown as { __llFakeConsent: boolean }).__llFakeConsent = true;
      });
      await page.route("https://ads.example/**", (route) => route.fulfill({ contentType: "application/javascript", body: "" }));
      await page.route("https://consent.example/**", (route) => route.fulfill({ status: 404, body: "" }));
      await page.goto(fx(`/${lang}/`));
      await expect(page.locator("[data-consent-banner]")).toBeVisible();
    },
  },
];

for (const lang of TR_EN) {
  for (const scheme of SCHEMES) {
    test.describe(`fixture build /${lang}/ states (${scheme})`, () => {
      test.use({ locale: lang, colorScheme: scheme });

      for (const state of STATES) {
        if (state.only && state.only !== lang) continue;
        test(`fixture /${lang}/${state.path} ${scheme} ${state.name}: axe A/AA, shell intact`, async ({ page }) => {
          if (state.viewport) await page.setViewportSize(state.viewport);
          await state.setup(page, lang);
          await expectShell(page, DICT[lang]["Nav.main"]!);
          await expectNoAxeViolations(page);
        });
      }
    });
  }
}
