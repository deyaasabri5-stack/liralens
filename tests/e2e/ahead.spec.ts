import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { siteConfig } from "../../site.config";
import { addStyles } from "./add-styles";

// Story 4.3: the What's Ahead page. Built only in the fixture build: tests/fixtures/site-upcoming
// (reviewed synthetic notes) joined to tests/fixtures/site-data/calendar/events.json, build clock
// Mon 30 Nov 2026. The past entry (19 Nov) and the all-draft entry (18 Mar 2027) have no row; the
// 21 Jan 2027 rate decision is published in TR only and the 3 Feb 2027 CPI release in EN only, so
// each falls back on the other language's page. The real build's notes are drafts (D1): no page and
// no Ahead tab. The build-time empty state is covered by tests/unit/ahead-render.test.ts.
// Story 4.4: the page re-filters once on load with the browser clock, so these tests fix it
// (page.clock): the Story 4.3 checks run at the build clock, when every row is shown.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
/** The public origin the build writes into canonical and hreflang links (site.config.ts). */
const SITE = siteConfig.siteUrl;

const TCMB_CALENDAR = "https://www.tcmb.gov.tr/wps/wcm/connect/tr/tcmb+tr/main+menu/duyurular/takvim";
const TUIK_CALENDAR = "https://www.tuik.gov.tr/Kurumsal/Veri_Takvimi";

/** A moment in Europe/Istanbul (UTC+3 all year). */
const ist = (local: string) => new Date(`${local}+03:00`);
const BUILD_CLOCK = ist("2026-11-30T09:00:00");

const ROW_IDS = [
  "cpi-release-2026-12-03",
  "tcmb-decision-2026-12-10",
  "cpi-release-2026-12-10",
  "tcmb-decision-2027-01-21",
  "cpi-release-2027-02-03",
];

const CASES = [
  {
    lang: "tr",
    h1: "Yaklaşan tarihler",
    title: "Yaklaşan tarihler · Lira Lens",
    nav: "Ana menü",
    tab: "Yaklaşanlar",
    firstDate: "3 Aralık 2026",
    sourceTuik: "Kaynak: TÜİK veri yayımlama takvimi",
    pastTcmb: "Grafikte geçmiş faiz kararları",
    newTab: "yeni sekmede açılır",
    fallbackId: "cpi-release-2027-02-03",
    fallbackLang: "en",
  },
  {
    lang: "en",
    h1: "What's Ahead",
    title: "What's Ahead · Lira Lens",
    nav: "Main",
    tab: "Ahead",
    firstDate: "3 Dec 2026",
    sourceTuik: "Source: TÜİK release calendar",
    pastTcmb: "Past rate decisions on the chart",
    newTab: "opens in a new tab",
    fallbackId: "tcmb-decision-2027-01-21",
    fallbackLang: "tr",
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
  test.describe(`/${c.lang}/ahead/ (fixture build)`, () => {
    const path = `/${c.lang}/ahead/`;
    const row = (page: Page, id: string) => page.locator(`#upcoming-${id}`);

    test.beforeEach(async ({ page }) => {
      await page.clock.setFixedTime(BUILD_CLOCK);
    });

    test("one h1, the title, landmarks, canonical and hreflang, sitemap, Disclaimer last", async ({ page, request }) => {
      await page.goto(fx(path));
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("h1")).toHaveText(c.h1);
      await expect(page).toHaveTitle(c.title);
      await expect(page.locator("html")).toHaveAttribute("lang", c.lang);
      await expect(page.getByRole("main")).toHaveCount(1);
      await expect(page.getByRole("navigation")).toHaveCount(1);
      await expect(page.getByRole("contentinfo")).toHaveCount(1);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE}${path}`);
      for (const lang of ["tr", "en"]) {
        await expect(page.locator(`link[rel="alternate"][hreflang="${lang}"]`)).toHaveAttribute("href", `${SITE}/${lang}/ahead/`);
      }
      const last = await page.evaluate(() => document.querySelector("body > footer")!.lastElementChild === document.querySelector("[data-disclaimer]"));
      expect(last).toBe(true);
      await expect(page.locator("[data-ad-slot], .ad-slot")).toHaveCount(0);
      const sitemap = await (await request.get(fx("/sitemap-0.xml"))).text();
      expect(sitemap).toContain(`<loc>${SITE}${path}</loc>`);
    });

    test("rows: future entries with a publishable note, date ascending, rate decision first on the same day", async ({ page }) => {
      await page.goto(fx(path));
      const rows = page.locator("[data-upcoming-list] > li");
      expect(await rows.evaluateAll((els) => els.map((el) => el.id))).toEqual(ROW_IDS.map((id) => `upcoming-${id}`));
      expect(await rows.evaluateAll((els) => els.map((el) => el.getAttribute("data-date")))).toEqual(ROW_IDS.map((id) => id.slice(-10)));
      await expect(page.locator("#upcoming-tcmb-decision-2026-11-19")).toHaveCount(0);
      await expect(page.locator("#upcoming-tcmb-decision-2027-03-18")).toHaveCount(0);
      // In <main>: the fixture build (ads on) also has the hidden consent banner's h2 (Story 8.4).
      await expect(page.locator("main h2")).toHaveCount(ROW_IDS.length);
      const first = row(page, ROW_IDS[0]!);
      await expect(first.locator("time")).toHaveAttribute("datetime", "2026-12-03");
      await expect(first.locator("time bdi")).toHaveText(c.firstDate);
    });

    test("each row's official link opens in a new tab; the past-effects link goes to USD/TRY at All with the type", async ({ page }) => {
      await page.goto(fx(path));
      const cpi = row(page, "cpi-release-2026-12-03");
      const official = cpi.locator("[data-official-link]");
      await expect(official).toHaveAttribute("href", TUIK_CALENDAR);
      await expect(official).toHaveAttribute("target", "_blank");
      await expect(official).toHaveAttribute("rel", "noopener");
      await expect(official).toHaveAccessibleName(`${c.sourceTuik} (${c.newTab})`);
      await expect(official.locator("svg.icon--external")).toHaveAttribute("aria-hidden", "true");
      await expect(cpi.locator("[data-past-effects-link]")).toHaveAttribute("href", `/${c.lang}/currency/usd/?range=all&type=cpi-release`);
      const tcmb = row(page, "tcmb-decision-2026-12-10");
      await expect(tcmb.locator("[data-official-link]")).toHaveAttribute("href", TCMB_CALENDAR);
      const past = tcmb.locator("[data-past-effects-link]");
      await expect(past).toHaveText(c.pastTcmb);
      await expect(past).toHaveAttribute("href", `/${c.lang}/currency/usd/?range=all&type=tcmb-decision`);
      // The links are brand colour, like every link (tokens.css --color-brand).
      const colors = await page.evaluate(() => {
        const link = document.querySelector("[data-past-effects-link]")!;
        const probe = document.createElement("span");
        probe.style.color = "var(--color-brand)";
        document.body.append(probe);
        const brand = getComputedStyle(probe).color;
        probe.remove();
        return { link: getComputedStyle(link).color, brand };
      });
      expect(colors.link).toBe(colors.brand);
    });

    test("sources: official first, page-unique ids, citations jump to the row's own source", async ({ page }) => {
      await page.goto(fx(path));
      const ids = await page.locator("[id]").evaluateAll((els) => els.map((el) => el.id));
      expect(new Set(ids).size).toBe(ids.length);
      const tcmb = row(page, "tcmb-decision-2026-12-10");
      const items = tcmb.locator("[data-upcoming-sources] > li");
      expect(await items.evaluateAll((els) => els.map((el) => [el.id, el.getAttribute("data-source-kind")]))).toEqual([
        ["upcoming-tcmb-decision-2026-12-10-src-official-page", "official"],
        ["upcoming-tcmb-decision-2026-12-10-src-news-report", "news"],
      ]);
      const link = items.first().locator("a");
      await expect(link).toHaveAttribute("target", "_blank");
      await expect(link).toHaveAttribute("rel", "noopener");
      // Every in-page citation points to an element that exists.
      const hrefs = await page.locator("[data-upcoming-body] a[href^='#']").evaluateAll((els) => els.map((el) => el.getAttribute("href")!));
      expect(hrefs.length).toBeGreaterThan(0);
      for (const href of hrefs) {
        expect(href).toMatch(/^#upcoming-[a-z0-9-]+-src-[a-z0-9-]+$/);
        await expect(page.locator(href)).toHaveCount(1);
      }
    });

    test("a note missing in the page language shows the other language with its lang and a notice", async ({ page }) => {
      await page.goto(fx(path));
      const fallback = row(page, c.fallbackId);
      await expect(fallback.locator("h2")).toHaveAttribute("lang", c.fallbackLang);
      await expect(fallback.locator("[data-upcoming-body]")).toHaveAttribute("lang", c.fallbackLang);
      await expect(fallback.locator("[data-upcoming-body]")).toHaveAttribute("dir", "ltr");
      await expect(fallback.locator("[data-translation-notice]")).toBeVisible();
      await expect(fallback.locator("[data-translation-notice] a")).toHaveAttribute("href", `/${c.fallbackLang}/ahead/`);
      const native = row(page, "tcmb-decision-2026-12-10");
      await expect(native.locator("[data-translation-notice]")).toHaveCount(0);
      expect(await native.locator("[data-upcoming-body]").getAttribute("lang")).toBeNull();
      await expect(page.locator("[data-translation-notice]")).toHaveCount(1);
    });

    for (const width of [375, 1280]) {
      test(`the Ahead tab is current with the 2px indicator at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(fx(path));
        const nav = page.getByRole("navigation", { name: c.nav });
        const tab = nav.getByRole("link", { name: c.tab });
        await expect(tab).toHaveAttribute("aria-current", "page");
        await expect(tab).toHaveAttribute("href", path);
        await expect(nav.locator("[aria-current]")).toHaveCount(1);
        const border = await tab.evaluate((el) => {
          const s = getComputedStyle(el);
          return { top: s.borderTopWidth, bottom: s.borderBottomWidth, topColor: s.borderTopColor, bottomColor: s.borderBottomColor, color: s.color };
        });
        if (width < 768) expect([border.top, border.topColor]).toEqual(["2px", border.color]);
        else expect([border.bottom, border.bottomColor]).toEqual(["2px", border.color]);
        // On Home the tab is there, not current, after Charts and Events (Learn, Story 6.2, may follow it).
        await page.goto(fx(`/${c.lang}/`));
        const labels = await nav.locator(".nav-bar__label").allTextContents();
        expect(labels[3]).toBe(c.tab);
        expect(await nav.getByRole("link", { name: c.tab }).getAttribute("aria-current")).toBeNull();
      });
    }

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

    test("caption and source links are at least 44×44px; focus is visible", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(fx(path));
      const links = page.locator("[data-official-link], [data-past-effects-link], [data-upcoming-sources] a");
      const n = await links.count();
      expect(n).toBeGreaterThan(0);
      for (let i = 0; i < n; i++) {
        const box = (await links.nth(i).boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
      }
      await page.keyboard.press("Tab");
      const past = page.locator("[data-past-effects-link]").first();
      await past.focus();
      const outline = await past.evaluate((el) => {
        const s = getComputedStyle(el);
        return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
      });
      expect(outline.style).not.toBe("none");
      expect(outline.width).toBeGreaterThan(0);
    });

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
}

for (const c of CASES) {
  test.describe(`/${c.lang}/ahead/ client filter (Story 4.4)`, () => {
    const path = `/${c.lang}/ahead/`;
    const rows = (page: Page) => page.locator("[data-upcoming-list] > li[data-upcoming-row]");
    const empty = (page: Page) => page.locator("[data-ahead-empty]");

    async function openAt(page: Page, now: Date) {
      await page.clock.setFixedTime(now);
      await page.goto(fx(path));
      await page.waitForLoadState("load");
    }

    async function visibleRowIds(page: Page): Promise<string[]> {
      return rows(page).evaluateAll((els) => els.filter((el) => !(el as HTMLElement).hidden && el.getClientRects().length > 0).map((el) => el.id));
    }

    test("late on the first event's day: all 5 rows visible, empty state hidden", async ({ page }) => {
      await openAt(page, ist("2026-12-03T23:59:00"));
      expect(await visibleRowIds(page)).toEqual(ROW_IDS.map((id) => `upcoming-${id}`));
      await expect(empty(page)).toBeHidden();
      await expect(page.locator("[data-upcoming-list]")).toBeVisible();
    });

    test("00:30 Istanbul on 11 Dec (still 10 Dec in UTC): the December rows hidden, the 2027 rows shown", async ({ page }) => {
      await openAt(page, new Date("2026-12-10T21:30:00Z"));
      expect(await visibleRowIds(page)).toEqual(["upcoming-tcmb-decision-2027-01-21", "upcoming-cpi-release-2027-02-03"]);
      for (const id of ROW_IDS.slice(0, 3)) await expect(page.locator(`#upcoming-${id}`)).toBeHidden();
      await expect(empty(page)).toBeHidden();
      // The first shown row has no stray top margin left by the hidden rows.
      const gap = await page.evaluate(() => {
        const list = document.querySelector("[data-upcoming-list]")!.getBoundingClientRect();
        const first = document.querySelector("#upcoming-tcmb-decision-2027-01-21")!.getBoundingClientRect();
        return first.top - list.top;
      });
      expect(gap).toBe(0);
    });

    test("after every date: no row, the empty state with both official calendars", async ({ page }) => {
      await openAt(page, ist("2027-02-04T00:01:00"));
      expect(await visibleRowIds(page)).toEqual([]);
      await expect(page.locator("[data-upcoming-list]")).toBeHidden();
      await expect(empty(page)).toBeVisible();
      await expect(empty(page).locator(".ahead-empty__text")).toBeVisible();
      const tcmb = empty(page).locator('[data-calendar-link="tcmb-decision"]');
      const tuik = empty(page).locator('[data-calendar-link="cpi-release"]');
      await expect(tcmb).toBeVisible();
      await expect(tcmb).toHaveAttribute("href", TCMB_CALENDAR);
      await expect(tuik).toBeVisible();
      await expect(tuik).toHaveAttribute("href", TUIK_CALENDAR);
      for (const link of [tcmb, tuik]) {
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link).toHaveAttribute("rel", "noopener");
      }
      await expect(tuik).toHaveAccessibleName(`${c.sourceTuik} (${c.newTab})`);
      await expect(page.locator("h1")).toHaveText(c.h1);
    });

    for (const scheme of ["light", "dark"] as const) {
      test(`empty state: no WCAG 2.1 A/AA violations in ${scheme} mode`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await openAt(page, ist("2027-02-04T00:01:00"));
        await expect(empty(page)).toBeVisible();
        await expectNoAxeViolations(page);
      });
    }

    test("empty state: calendar links are at least 44×44px; no sideways scroll at 320px, 400% zoom and 200% text", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await openAt(page, ist("2027-02-04T00:01:00"));
      const links = empty(page).locator("a");
      await expect(links).toHaveCount(2);
      for (let i = 0; i < 2; i++) {
        const box = (await links.nth(i).boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
      }
      await noSidewaysScroll(page);
      await addStyles(page, "html { font-size: 200% !important; }");
      await noSidewaysScroll(page);
      // 400% zoom of a 1280×1024 screen.
      await page.setViewportSize({ width: 320, height: 256 });
      await openAt(page, ist("2027-02-04T00:01:00"));
      await expect(empty(page)).toBeVisible();
      await noSidewaysScroll(page);
    });
  });

  // Story 4.6: a link to a row the filter hid (a Home "Coming up" card followed late) lands on the
  // first shown row, or the empty state; focus stays where it was.
  test.describe(`/${c.lang}/ahead/ stale anchor (Story 4.6)`, () => {
    test("a passed row's anchor: the first shown row is scrolled into view", async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 300 });
      await page.clock.setFixedTime(ist("2026-12-04T09:00:00"));
      await page.goto(fx(`/${c.lang}/ahead/#upcoming-cpi-release-2026-12-03`));
      await page.waitForLoadState("load");
      await expect(page.locator("#upcoming-cpi-release-2026-12-03")).toBeHidden();
      await expect(page.locator("#upcoming-tcmb-decision-2026-12-10")).toBeInViewport();
      // Scrolled to it (it starts below the h1 and the header in this short viewport).
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    });

    test("every row passed: the empty state is scrolled into view", async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 300 });
      await page.clock.setFixedTime(ist("2027-02-04T00:01:00"));
      await page.goto(fx(`/${c.lang}/ahead/#upcoming-cpi-release-2027-02-03`));
      await page.waitForLoadState("load");
      await expect(page.locator("[data-ahead-empty]")).toBeVisible();
      await expect(page.locator("[data-ahead-empty] .ahead-empty__text")).toBeInViewport();
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    });
  });

  test.describe(`/${c.lang}/ahead/ without JavaScript (Story 4.4)`, () => {
    test.use({ javaScriptEnabled: false });

    test("the build-time list stays: all 5 rows visible, the empty state hidden by markup", async ({ page }) => {
      await page.goto(fx(`/${c.lang}/ahead/`));
      for (const id of ROW_IDS) await expect(page.locator(`#upcoming-${id}`)).toBeVisible();
      await expect(page.locator("[data-ahead-empty]")).toHaveAttribute("hidden", "");
      await expect(page.locator("[data-ahead-empty]")).toBeHidden();
    });
  });
}

test("real build: the What's Ahead page is built exactly when the Ahead tab shows (D1)", async ({ page, request }) => {
  // Data-driven like the trust pages: the page and the tab appear together, whatever the notes and the date.
  for (const lang of ["tr", "en"]) {
    const built = (await request.get(`/${lang}/ahead/`)).status() === 200;
    await page.goto(`/${lang}/`);
    await expect(page.getByRole("navigation").locator(`a[href="/${lang}/ahead/"]`)).toHaveCount(built ? 1 : 0);
  }
});
