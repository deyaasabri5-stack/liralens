import { expect, test, type Browser, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { existsSync } from "node:fs";
import { siteConfig } from "../../site.config";

// Story 1.16: the Rate Date line and Stale banner, judged at build and re-judged in the browser. Since
// 2026-12-08 (user-approved) the line is always there when a displayed pair has a Rate: fresh it
// reads "Latest official rate: {date}.", stale the same element is the warning (class stale-banner),
// with the same size, so nothing moves. Runs on the fixture
// build (synthetic data, FIXTURE_ORIGIN), whose build clock is pinned by LL_BUILD_NOW in
// playwright.config.ts to Mon 30 Nov 2026 09:00 Istanbul: every pair is built fresh except AED/TRY
// (27 Oct 2026), which is built stale. Each test fixes the browser clock with page.clock.
// The real-build block checks that a build with no rates never shows the line at all.

const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

/** A moment in Europe/Istanbul (UTC+3 all year). */
const ist = (local: string) => new Date(`${local}+03:00`);
const MONDAY_MORNING = ist("2026-11-30T09:00:00");
const WEDNESDAY_LATE = ist("2026-12-02T17:00:00");

const EN_27_NOV = "Rates may be out of date. Latest official rate: 27 Nov 2026.";
const TR_27_NOV = "Kurlar güncel olmayabilir. En son resmî kur: 27 Kasım 2026.";
const EN_FRESH_27_NOV = "Latest official rate: 27 Nov 2026.";
const TR_FRESH_27_NOV = "En son resmî kur: 27 Kasım 2026.";

const container = (page: Page) => page.locator("[data-stale-banner]");
/** The Rate Date line, fresh or stale. */
const line = (page: Page) => page.locator("[data-stale-banner] > .rate-date");
/** The line in its warning state (the Stale banner). */
const banner = (page: Page) => page.locator("[data-stale-banner] > .stale-banner");
/** The warning text's live region. */
const staleSpan = (page: Page) => page.locator("[data-stale-banner] > .rate-date [data-stale-text]");

async function openAt(page: Page, now: Date, path: string, url: (p: string) => string = fx) {
  await page.clock.setFixedTime(now);
  await page.goto(url(path));
  await page.waitForLoadState("load");
}

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

/** Opens a Converter chip's picker and chooses `code`. */
async function choose(page: Page, side: "top" | "bottom", code: string) {
  await page.locator(`[data-field="${side}"] [data-chip]`).click();
  await page.locator(`#converter-${side}-list [data-code="${code}"]`).click();
}

test.describe("Stale banner (fixture data)", () => {
  for (const path of ["/en/", "/tr/", "/en/currency/usd/", "/tr/currency/usd/"]) {
    test(`${path}: Monday morning, a Friday Rate is fresh: the quiet Rate Date line, no warning`, async ({ page }) => {
      await openAt(page, MONDAY_MORNING, path);
      await expect(container(page)).toHaveCount(1);
      await expect(banner(page)).toHaveCount(0);
      await expect(line(page)).toBeVisible();
      await expect(line(page)).toHaveText(path.startsWith("/tr/") ? TR_FRESH_27_NOV : EN_FRESH_27_NOV);
      await expect(line(page).locator("svg.icon--calendar")).toBeVisible();
      await expect(line(page).locator("svg.icon--warning")).toBeHidden();
      // The fresh line is never announced: it is in no live region.
      expect(await line(page).locator("[data-fresh-text]").evaluate((el) => el.closest("[role=status], [aria-live]"))).toBeNull();
    });

    test(`${path}: Wednesday 17:00, the banner names the Friday Rate Date`, async ({ page }) => {
      await openAt(page, WEDNESDAY_LATE, path);
      await expect(banner(page)).toHaveCount(1);
      await expect(banner(page)).toBeVisible();
      await expect(banner(page)).toHaveText(path.startsWith("/tr/") ? TR_27_NOV : EN_27_NOV);
      await expect(banner(page).locator("svg.icon--warning")).toBeVisible();
      await expect(banner(page).locator("svg.icon--warning")).toHaveAttribute("aria-hidden", "true");
      await expect(banner(page).locator("svg.icon--calendar")).toBeHidden();
      // Not dismissible, and the Rate stays on screen.
      await expect(container(page).getByRole("button")).toHaveCount(0);
      if (path.includes("/currency/")) {
        await expect(page.locator(".rate-header__value")).toHaveText(/34[.,]7140/);
      } else {
        await expect(page.locator("[data-result]")).not.toHaveText("—");
      }
    });
  }

  test("the banner sits at the top of the content: above the Rate header and Converter on Home, above the Rate header", async ({ page }) => {
    await openAt(page, WEDNESDAY_LATE, "/en/");
    const [b, r, c] = await Promise.all([
      banner(page).boundingBox(),
      page.locator(".rate-header").boundingBox(),
      page.locator("[data-converter]").boundingBox(),
    ]);
    expect(b!.y + b!.height).toBeLessThanOrEqual(r!.y);
    expect(b!.y + b!.height).toBeLessThanOrEqual(c!.y);
    await openAt(page, WEDNESDAY_LATE, "/en/currency/usd/");
    const [b2, h] = await Promise.all([banner(page).boundingBox(), page.locator(".rate-header").boundingBox()]);
    expect(b2!.y + b2!.height).toBeLessThanOrEqual(h!.y);
  });

  test("built fresh: the fresh line plus an empty role=status warning span that the browser fills, so it is announced", async ({ page, request }) => {
    const html = (await (await request.get(fx("/en/currency/usd/"))).text()).replace(/<template[\s\S]*?<\/template>/g, "");
    expect(html).toMatch(/<div class="stale" data-stale-banner/);
    expect(html).toContain('<p class="rate-date" data-rate-date="2026-11-27">');
    expect(html).toContain('<span class="rate-date__text" data-stale-text role="status"></span>');
    expect(html).not.toContain("stale-banner\"");
    await openAt(page, WEDNESDAY_LATE, "/en/currency/usd/");
    // Story 2.10: the page also has the Toast's (empty) status region.
    await expect(page.getByRole("status").filter({ hasText: "Latest official rate" })).toHaveText(EN_27_NOV);
    await expect(staleSpan(page)).toHaveAttribute("role", "status");
    await expect(container(page)).not.toHaveAttribute("role", /.*/);
    // The warning replaced the fresh text in place: the line holds only the warning.
    await expect(line(page)).toHaveCount(1);
    await expect(line(page)).toHaveText(EN_27_NOV);
    // Focus never moves to the banner.
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  });

  test("Turkish holiday: AED Rate of Tue 27 Oct is fresh on Fri 30 Oct 10:00; the build-stale warning becomes the quiet line", async ({
    page,
    request,
  }) => {
    const html = await (await request.get(fx("/en/currency/aed/"))).text();
    expect(html).toContain('<p class="rate-date stale-banner" data-rate-date="2026-10-27" data-stale-date="2026-10-27"');
    expect(html.replace(/<template[\s\S]*?<\/template>/g, "")).not.toContain('role="status"></span>');
    await openAt(page, ist("2026-10-30T10:00:00"), "/en/currency/aed/");
    await expect(banner(page)).toHaveCount(0);
    await expect(line(page)).toHaveText("Latest official rate: 27 Oct 2026.");
    await expect(page.locator(".rate-header")).toBeVisible();
  });

  test("built stale and still stale: the banner stays, with no live role", async ({ page }) => {
    await openAt(page, WEDNESDAY_LATE, "/en/currency/aed/");
    await expect(banner(page)).toHaveText("Rates may be out of date. Latest official rate: 27 Oct 2026.");
    await expect(staleSpan(page)).not.toHaveAttribute("role", /.*/);
    await expect(container(page)).not.toHaveAttribute("role", /.*/);
  });

  test("mixed dates: EUR ↔ SAR shows both dates in the caption and the banner names 26 Nov", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ll.lastPair", "EUR/SAR"));
    await openAt(page, ist("2026-12-01T17:00:00"), "/en/");
    const caption = page.locator("[data-caption]");
    await expect(caption).toContainText("27 Nov 2026");
    await expect(caption).toContainText("26 Nov 2026");
    await expect(banner(page)).toHaveText("Rates may be out of date. Latest official rate: 26 Nov 2026.");
  });

  test("Home follows the Converter's pair: re-judged on every pair change", async ({ page }) => {
    // Mon 30 Nov 17:00: USD (27 Nov) missed one day (fresh), SAR (26 Nov) missed two (stale).
    await openAt(page, ist("2026-11-30T17:00:00"), "/en/");
    await expect(banner(page)).toHaveCount(0);
    await expect(line(page)).toHaveText(EN_FRESH_27_NOV);
    await choose(page, "top", "SAR");
    await expect(page.getByRole("status").filter({ hasText: "Latest official rate" })).toHaveText(
      "Rates may be out of date. Latest official rate: 26 Nov 2026.",
    );
    await choose(page, "top", "USD");
    await expect(banner(page)).toHaveCount(0);
    // Back to the quiet line, and the emptied warning span announces nothing.
    await expect(line(page)).toHaveText(EN_FRESH_27_NOV);
    await expect(staleSpan(page)).toHaveText("");
    // A pair with no Rate (KZT) never triggers the banner; its "no rate yet" text covers it. The
    // line still names the Rate header's USD/TRY Rate Date.
    await choose(page, "top", "KZT");
    await expect(page.locator("[data-no-rate]")).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
    await expect(line(page)).toHaveText(EN_FRESH_27_NOV);
  });

  test("Home never warns for the build-default pair when a remembered pair replaces it", async ({ page }) => {
    // Mon 30 Nov 17:00: USD/TRY (the build default and the Rate header) is fresh. The remembered
    // KZT/TRY has no Rate, so no banner ever appears, not even for a moment.
    await page.addInitScript(() => {
      localStorage.setItem("ll.lastPair", "KZT/TRY");
      (window as unknown as { staleSeen: boolean }).staleSeen = false;
      new MutationObserver(() => {
        if (document.querySelector("[data-stale-banner] > .stale-banner")) {
          (window as unknown as { staleSeen: boolean }).staleSeen = true;
        }
      }).observe(document, { childList: true, subtree: true });
    });
    await openAt(page, ist("2026-11-30T17:00:00"), "/en/");
    await expect(page.locator("[data-converter]")).toHaveAttribute("data-ready", "true");
    await expect(page.locator("[data-no-rate]")).toBeVisible();
    await expect(banner(page)).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { staleSeen: boolean }).staleSeen)).toBe(false);
  });

  test("Home judges the USD/TRY Rate header too: stale USD/TRY warns whatever pair the Converter shows (Story 1.17)", async ({
    page,
  }) => {
    // Wed 17:00: USD/TRY (27 Nov) is stale; the remembered KZT/TRY has no Rate.
    await page.addInitScript(() => localStorage.setItem("ll.lastPair", "KZT/TRY"));
    await openAt(page, WEDNESDAY_LATE, "/en/");
    await expect(page.locator("[data-converter]")).toHaveAttribute("data-ready", "true");
    await expect(page.locator("[data-no-rate]")).toBeVisible();
    await expect(banner(page)).toHaveText(EN_27_NOV);
  });

  test("Home: the warning span is always a status region", async ({ page }) => {
    await openAt(page, WEDNESDAY_LATE, "/en/");
    await expect(staleSpan(page)).toHaveAttribute("role", "status");
  });

  test("a remembered stale pair is judged on load", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ll.lastPair", "SAR/TRY"));
    await openAt(page, ist("2026-11-30T17:00:00"), "/tr/");
    await expect(banner(page)).toHaveText("Kurlar güncel olmayabilir. En son resmî kur: 26 Kasım 2026.");
  });

  test("calendar gap: in a year with no holiday calendar the build-time state stays, with no console error", async ({ page }) => {
    const errors: string[] = [];
    page.on("console", (m) => {
      // Story 8.2: the fixture build's Umami beacon never loads (playwright.config.ts); not our error.
      if (m.location().url.startsWith(`${siteConfig.umami.origin}/`)) return;
      if (m.type() === "error") errors.push(m.text());
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await openAt(page, ist("2029-01-03T17:00:00"), "/en/currency/usd/");
    await expect(banner(page)).toHaveCount(0);
    await expect(line(page)).toHaveText(EN_FRESH_27_NOV);
    await openAt(page, ist("2029-01-03T17:00:00"), "/en/currency/aed/");
    await expect(banner(page)).toHaveText("Rates may be out of date. Latest official rate: 27 Oct 2026.");
    expect(errors).toEqual([]);
  });

  test("one inline slice per page, carrying both calendars", async ({ page }) => {
    for (const path of ["/en/", "/en/currency/usd/", "/en/outlook/usd/"]) {
      await page.goto(fx(path));
      const slices = page.locator("script[data-inline-slice]");
      await expect(slices, path).toHaveCount(1);
      expect(await slices.getAttribute("type"), path).toBe("application/json");
      // Story 2.7: a chart page may also inline its Event slice, in its own (single) element.
      expect(await page.locator("script[data-event-slice]").count(), path).toBeLessThanOrEqual(1);
      const slice = JSON.parse((await slices.textContent()) ?? "") as { calendars: Record<string, unknown> | null };
      expect(Object.keys(slice.calendars ?? {})).toEqual(["TCMB_EVDS", "ECB"]);
    }
  });

  test("the Outlook page (Story 5.5) has its Stale banner container before the h1", async ({ page }) => {
    await page.goto(fx("/en/outlook/usd/"));
    const banner = page.locator("[data-stale-banner]");
    await expect(banner).toHaveCount(1);
    await expect(banner).toHaveAttribute("data-pairs", "USD/TRY");
    const before = await banner.evaluate((el) => {
      const h1 = document.querySelector("h1");
      return h1 !== null && (el.compareDocumentPosition(h1) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    });
    expect(before).toBe(true);
  });

  for (const scheme of ["light", "dark"] as const) {
    for (const path of ["/en/", "/tr/currency/usd/"]) {
      test(`${path} with the banner has no WCAG 2.1 A/AA violations in ${scheme} mode`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await openAt(page, WEDNESDAY_LATE, path);
        await expect(banner(page)).toBeVisible();
        await expectNoAxeViolations(page);
      });
    }
  }
});

test.describe("Stale banner, real build (no rates)", () => {
  // Asserts today's empty data/; once the EVDS backfill writes data/latest.json this no longer applies.
  test.skip(existsSync("data/latest.json"), "data/latest.json exists: the real build has rates now");

  for (const path of ["/en/", "/tr/", "/en/currency/usd/", "/tr/currency/gbp/"]) {
    test(`${path}: no Rate Date line, no banner and no number, even on a late Wednesday`, async ({ page }) => {
      await openAt(page, WEDNESDAY_LATE, path, (p) => p);
      await expect(banner(page)).toHaveCount(0);
      await expect(line(page)).toHaveCount(0);
      // No empty box: where the container is built (Home), it takes no space.
      if ((await container(page).count()) > 0) expect((await container(page).boundingBox())?.height ?? 0).toBe(0);
      await expect(page.locator("main")).not.toContainText(/\d+[.,]\d{4}/);
    });
  }
});

test.describe("Rate Date line: no layout shift when the browser finds the data stale (fixture data, phone)", () => {
  // Story 8.6 measured about 0.07 layout shift on load when the browser inserted the Stale banner.
  // The warning now takes the built-in line's place with the same reserved size.
  const PHONE = { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true } as const;

  /**
   * Loads `path` at the browser clock `now` on a throttled phone (as tests/e2e/performance.spec.ts:
   * 4G, 4x slower CPU, so the page is painted before the module script judges the data) and returns
   * the layout-shift total from the first byte until the page has settled, plus the line's box and
   * the top of the element after its container. Every entry counts: the test gives no input (in
   * this set-up Chrome flags the load's shifts `hadRecentInput`, which CLS would otherwise skip).
   */
  async function loadShift(browser: Browser, now: Date, path: string) {
    const lang = path.split("/")[1]!;
    const context = await browser.newContext({ ...PHONE, locale: lang });
    try {
      const page = await context.newPage();
      const cdp = await context.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 60,
        downloadThroughput: (9 * 1024 * 1024) / 8,
        uploadThroughput: (1.5 * 1024 * 1024) / 8,
      });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await page.addInitScript(() => {
        const w = window as unknown as { __llShift: number; __llShiftLog: string[] };
        w.__llShift = 0;
        w.__llShiftLog = [];
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries() as (PerformanceEntry & { value: number; sources?: { node?: Node | null }[] })[]) {
            w.__llShift += entry.value;
            const nodes = (entry.sources ?? []).map((src) => (src.node instanceof Element ? src.node.className || src.node.nodeName : "?"));
            w.__llShiftLog.push(`${entry.value.toFixed(4)} [${nodes.join(", ")}]`);
          }
        }).observe({ type: "layout-shift", buffered: true });
      });
      await openAt(page, now, path);
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 1000))));
      const shift = await page.evaluate(() => (window as unknown as { __llShift: number }).__llShift);
      const log = await page.evaluate(() => (window as unknown as { __llShiftLog: string[] }).__llShiftLog);
      const stale = (await banner(page).count()) > 0;
      const lineBox = (await line(page).boundingBox())!;
      const nextTop = await container(page).evaluate((el) => el.nextElementSibling!.getBoundingClientRect().top);
      return { shift, log, stale, lineBox, nextTop };
    } finally {
      await context.close();
    }
  }

  for (const path of ["/en/", "/tr/currency/usd/", "/en/currency/usd/", "/en/outlook/usd/"]) {
    test(`${path}: built fresh, judged stale on load: the warning takes the line's place, layout shift ≈ 0`, async ({ browser }) => {
      const fresh = await loadShift(browser, MONDAY_MORNING, path);
      const stale = await loadShift(browser, WEDNESDAY_LATE, path);
      console.log(
        `stale CLS: ${path}: fresh ${fresh.shift.toFixed(4)} ${JSON.stringify(fresh.log)}; browser-stale ${stale.shift.toFixed(4)} ${JSON.stringify(stale.log)}`,
      );
      expect(fresh.stale).toBe(false);
      expect(stale.stale).toBe(true);
      // Same box, so what follows the line sits at the same place in both states.
      expect(Math.abs(stale.lineBox.height - fresh.lineBox.height), `${path} line height`).toBeLessThanOrEqual(0.5);
      expect(Math.abs(stale.nextTop - fresh.nextTop), `${path} content below the line`).toBeLessThanOrEqual(0.5);
      // No shift is caused by the warning (Story 8.6 measured about 0.07 here).
      expect(stale.shift - fresh.shift, `${path} shift added by the warning`).toBeLessThanOrEqual(0.005);
      expect(stale.shift, `${path} layout shift`).toBeLessThan(0.1);
    });
  }
});
