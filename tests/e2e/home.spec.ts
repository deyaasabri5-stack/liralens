import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { existsSync } from "node:fs";
import { siteConfig } from "../../site.config";

// Story 1.17: Home, "The lira today". Most tests run on the fixture build (synthetic data from
// tests/fixtures/site-data, served on FIXTURE_ORIGIN, build clock Mon 30 Nov 2026 09:00 Istanbul);
// the last block checks the real build, which has no rates yet and so shows no number.

const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

/** A moment in Europe/Istanbul (UTC+3 all year). */
const ist = (local: string) => new Date(`${local}+03:00`);
const MONDAY_MORNING = ist("2026-11-30T09:00:00");
const WEDNESDAY_LATE = ist("2026-12-02T17:00:00");

/** --space-5 (tokens.css). */
const SPACE_5 = 24;

const H1: Record<string, string> = { tr: "Liranın bugünü", en: "The lira today" };

/** The fixture Event with the latest Rate Date (tests/fixtures/site-events/events): the Home teaser. */
const LATEST = "2025-03-fixture-other";

const home = (page: Page) => page.locator("main .home");
const header = (page: Page) => page.locator("[data-rate-header]");
const converter = (page: Page) => page.locator("[data-converter]");
const banner = (page: Page) => page.locator("[data-stale-banner] > .stale-banner");

async function openAt(page: Page, now: Date, path: string, url: (p: string) => string = fx) {
  await page.clock.setFixedTime(now);
  await page.goto(url(path));
  await page.waitForLoadState("load");
  await expect(converter(page)).toHaveAttribute("data-ready", "true");
}

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

/** The vertical gap from the bottom of `a` to the top of `b`, in CSS px. */
async function gap(page: Page, a: string, b: string): Promise<number> {
  const [boxA, boxB] = await Promise.all([page.locator(a).boundingBox(), page.locator(b).boundingBox()]);
  return boxB!.y - (boxA!.y + boxA!.height);
}

test.describe("Home (fixture data)", () => {
  test("EN: h1, Rate header linking to the USD page, Converter USD→TRY, the Latest event teaser, no banner", async ({ page }) => {
    await openAt(page, MONDAY_MORNING, "/en/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("The lira today");
    await expect(banner(page)).toHaveCount(0);

    // Order inside main: h1 → Stale banner → Rate header → Converter → teasers (Story 2.11) → the
    // "Report an error" link (Story 3.7).
    const order = await home(page).evaluate((el) =>
      [...el.children]
        .filter((c) => !c.matches("script"))
        .map((c) => (c.matches("h1") ? "h1" : (c.getAttribute("class") ?? c.tagName).split(" ")[0])),
    );
    expect(order).toEqual(["h1", "stale", "rate-header", "converter", "home-teasers", "report-error"]);

    // Two links: the header itself, and the caption's source name (Story 3.4), outside it.
    await expect(header(page).getByRole("link")).toHaveCount(2);
    const link = header(page).locator("[data-rate-link]");
    await expect(link).toHaveAttribute("href", "/en/currency/usd/");
    await expect(link.locator("a")).toHaveCount(0);
    await expect(link.locator("[data-rate-caption]")).toHaveCount(0);
    await expect(header(page).locator("[data-rate-source-link]")).toHaveAttribute("href", "/en/sources/#data-sources");
    await expect(header(page).locator(".rate-header__pair")).toHaveText("USD/TRY");
    await expect(header(page).locator("p.rate-header__pair")).toHaveCount(1);
    await expect(header(page).locator(".rate-header__value")).toHaveText("34.7140");
    await expect(page.getByRole("img", { name: "USD/TRY rose 2.1% since 26 Nov 2026" })).toBeVisible();
    await expect(header(page).locator("[data-rate-caption]")).toHaveText("TCMB EVDS · 27 Nov 2026");
    await expect(link.locator("svg.icon--chevron")).toHaveAttribute("aria-hidden", "true");
    // The link is at least a 44px target and its chevron trails the content.
    const [linkBox, chevron, value] = await Promise.all([
      link.boundingBox(),
      link.locator("svg.icon--chevron").boundingBox(),
      header(page).locator(".rate-header__value").boundingBox(),
    ]);
    expect(linkBox!.height).toBeGreaterThanOrEqual(44);
    expect(chevron!.x).toBeGreaterThan(value!.x + value!.width);

    await expect(page.locator("[data-result]")).toHaveText("1.00 USD = 34.71 TRY");
    // One "Latest event" teaser (Story 2.11); no section links until their pages exist; no heading.
    await expect(page.locator(".home-teaser")).toHaveCount(1);
    await expect(page.locator("[data-home-links]")).toHaveCount(0);
    await expect(page.locator("main h2")).toHaveText(["Converter"]);
  });

  // Story 2.11: the "Latest event" teaser is the fixture Event with the latest Rate Date.
  for (const c of [
    {
      lang: "en",
      label: "Latest event",
      caption: "24 Mar 2025 · Fixture Central Bank",
      title: "Fixture: a statement on the foreign exchange market",
    },
    {
      lang: "tr",
      label: "Son olay",
      caption: "24 Mart 2025 · Fixture Central Bank",
      title: "Test verisi: Döviz piyasasına ilişkin bir açıklama",
    },
  ] as const) {
    test(`/${c.lang}/: the Latest event teaser opens the USD page on that Event (panel), axe`, async ({ page }) => {
      await openAt(page, MONDAY_MORNING, `/${c.lang}/`);
      const teaser = page.locator(".home-teaser");
      await expect(teaser).toHaveCount(1);
      await expect(teaser).toHaveAttribute("data-teaser", "latest");
      await expect(teaser).toHaveAttribute("href", `/${c.lang}/currency/usd/?event=${LATEST}`);
      await expect(teaser.locator(".home-teaser__label")).toHaveText(c.label);
      await expect(teaser.locator(".home-teaser__title")).toHaveText(c.title);
      await expect(teaser.locator(".home-teaser__caption")).toHaveText(c.caption);
      await expectNoAxeViolations(page);

      await teaser.click();
      const region = page.getByRole("region", { name: c.title });
      await expect(region).toBeVisible();
      await expect(region.getByRole("heading", { level: 2, name: c.title })).toBeFocused();
      await expect(page).toHaveURL(fx(`/${c.lang}/events/${LATEST}/`));
    });
  }

  test("the Latest event teaser opens the sheet on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    await openAt(page, MONDAY_MORNING, "/en/");
    await page.locator(".home-teaser").click();
    const title = "Fixture: a statement on the foreign exchange market";
    await expect(page.getByRole("dialog", { name: title })).toBeVisible();
    await expect(page).toHaveURL(fx(`/en/events/${LATEST}/`));
  });

  test("TR: Turkish h1 and formats", async ({ page }) => {
    await openAt(page, MONDAY_MORNING, "/tr/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Liranın bugünü");
    await expect(header(page).locator("[data-rate-link]")).toHaveAttribute("href", "/tr/currency/usd/");
    await expect(header(page).locator("[data-rate-source-link]")).toHaveAttribute("href", "/tr/sources/#data-sources");
    await expect(header(page).locator(".rate-header__value")).toHaveText("34,7140");
    await expect(header(page).locator("[data-rate-caption]")).toHaveText("TCMB EVDS · 27 Kasım 2026");
  });

  test("the Rate header link opens the USD page", async ({ page }) => {
    await openAt(page, MONDAY_MORNING, "/en/");
    await header(page).locator("[data-rate-link]").click();
    await page.waitForURL(fx("/en/currency/usd/"));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("USD/TRY");
  });

  test("a remembered EUR/TRY sets the Converter; the Rate header stays USD/TRY", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("ll.lastPair", "EUR/TRY"));
    await openAt(page, MONDAY_MORNING, "/en/");
    await expect(page.getByLabel("Amount in EUR")).toHaveValue("1.00");
    await expect(page.locator("[data-result]")).toHaveText(/^1\.00 EUR = [\d.,]+ TRY$/);
    await expect(header(page)).toHaveAttribute("data-pair", "USD/TRY");
    await expect(header(page).locator(".rate-header__value")).toHaveText("34.7140");
  });

  test("Wednesday 17:00: the banner sits between the h1 and the Rate header", async ({ page }) => {
    await openAt(page, WEDNESDAY_LATE, "/en/");
    await expect(banner(page)).toHaveText("Rates may be out of date. Latest official rate: 27 Nov 2026.");
    const [h1, b, h] = await Promise.all(
      ["main h1", "[data-stale-banner] > .stale-banner", "[data-rate-header]"].map(async (s) => (await page.locator(s).boundingBox())!),
    );
    expect(h1!.y + h1!.height).toBeLessThanOrEqual(b!.y);
    expect(b!.y + b!.height).toBeLessThanOrEqual(h!.y);
  });

  test("the Converter is built aria-busy and loses it once ready", async ({ page, request }) => {
    const html = await (await request.get(fx("/en/"))).text();
    expect(html).toMatch(/<section class="converter"[^>]*aria-busy="true"[^>]*data-converter/);
    // The build-time result is in the HTML, so it reads without JS.
    expect(html).toContain("1.00 USD = 34.71 TRY");
    await openAt(page, MONDAY_MORNING, "/en/");
    await expect(converter(page)).not.toHaveAttribute("aria-busy", /.*/);
  });

  test("while busy, static skeleton shapes cover the result and caption with no layout shift", async ({ page }) => {
    // Block the Converter's script so the page stays as it is before the script runs.
    await page.route("**/_astro/Converter.astro_astro_type_script_*.js", (route) => route.abort());
    await page.clock.setFixedTime(MONDAY_MORNING);
    await page.goto(fx("/en/"));
    await expect(converter(page)).toHaveAttribute("aria-busy", "true");
    const shape = await page.locator("[data-result]").evaluate((el) => {
      const after = getComputedStyle(el, "::after");
      return { content: after.content, position: after.position, animation: after.animationName, bg: after.backgroundColor };
    });
    expect(shape.content).toBe('""');
    expect(shape.position).toBe("absolute");
    // No shimmer: the only animation is the zero-duration expiry step.
    expect(shape.animation).toBe("converter-skeleton-expire");
    expect(shape.bg).not.toBe("rgba(0, 0, 0, 0)");
    // The script never runs here, so after 3s the shapes expire and the build-time values show.
    for (const sel of ["[data-result]", "[data-caption]"]) {
      await expect
        .poll(() => page.locator(sel).evaluate((el) => getComputedStyle(el, "::after").visibility), { timeout: 6_000 })
        .toBe("hidden");
    }
    const busyBox = await page.locator("[data-result]").boundingBox();
    // Clearing aria-busy (as the script does) removes the shape and moves nothing.
    await converter(page).evaluate((el) => el.removeAttribute("aria-busy"));
    expect(await page.locator("[data-result]").evaluate((el) => getComputedStyle(el, "::after").content)).toBe("none");
    expect(await page.locator("[data-result]").boundingBox()).toEqual(busyBox);
  });

  test("reduced motion keeps the skeleton's expiry", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.route("**/_astro/Converter.astro_astro_type_script_*.js", (route) => route.abort());
    await page.goto(fx("/en/"));
    await expect(converter(page)).toHaveAttribute("aria-busy", "true");
    expect(await page.locator("[data-result]").evaluate((el) => getComputedStyle(el, "::after").animationName)).toBe(
      "converter-skeleton-expire",
    );
    await expect
      .poll(() => page.locator("[data-result]").evaluate((el) => getComputedStyle(el, "::after").visibility), { timeout: 6_000 })
      .toBe("hidden");
  });

  test("a Converter set-up error still clears the skeleton, marks it ready and lets the banner judge", async ({ page }) => {
    // Served HTML without the swap button's hook: set-up throws when it wires the swap button.
    await page.route(fx("/en/"), async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace(" data-swap>", ">");
      await route.fulfill({ response, body });
    });
    const errors: string[] = [];
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await openAt(page, WEDNESDAY_LATE, "/en/");
    expect(errors.some((e) => e.includes("Converter: set-up failed"))).toBe(true);
    await expect(converter(page)).not.toHaveAttribute("aria-busy", /.*/);
    expect(await page.locator("[data-result]").evaluate((el) => getComputedStyle(el, "::after").content)).toBe("none");
    await expect(page.locator("[data-result]")).toHaveText("1.00 USD = 34.71 TRY");
    // The fixed USD/TRY pair is judged: stale on Wednesday 17:00.
    await expect(banner(page)).toHaveText("Rates may be out of date. Latest official rate: 27 Nov 2026.");
  });

  test("without JS the build-time values are readable, with no skeleton", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    try {
      const page = await context.newPage();
      await page.goto(fx("/en/"));
      await expect(page.locator("[data-result]")).toHaveText("1.00 USD = 34.71 TRY");
      expect(await page.locator("[data-result]").evaluate((el) => getComputedStyle(el, "::after").content)).toBe("none");
      await expect(page.locator(".rate-header__value")).toHaveText("34.7140");
    } finally {
      await context.close();
    }
  });

  test("parts are --space-5 apart, with and without the banner", async ({ page }) => {
    await openAt(page, MONDAY_MORNING, "/en/");
    expect(await gap(page, "main h1", "[data-rate-header]")).toBeCloseTo(SPACE_5, 0);
    expect(await gap(page, "[data-rate-header]", "[data-converter]")).toBeCloseTo(SPACE_5, 0);
    await openAt(page, WEDNESDAY_LATE, "/en/");
    expect(await gap(page, "main h1", "[data-stale-banner] > .stale-banner")).toBeCloseTo(SPACE_5, 0);
    expect(await gap(page, "[data-stale-banner] > .stale-banner", "[data-rate-header]")).toBeCloseTo(SPACE_5, 0);
  });

  test("320px: 16px margins, the bottom Navigation bar, no sideways scroll", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openAt(page, MONDAY_MORNING, "/tr/");
    const box = (await home(page).boundingBox())!;
    expect(box.x).toBeCloseTo(16, 0);
    expect(box.width).toBeCloseTo(320 - 32, 0);
    const nav = (await page.getByRole("navigation", { name: "Ana menü" }).boundingBox())!;
    expect(nav.y + nav.height).toBeCloseTo(640, 0);
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
  });

  test("1280px: at least 32px margins and content at most 960px; 800px: exactly 32px margins", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openAt(page, MONDAY_MORNING, "/en/");
    const wide = (await home(page).boundingBox())!;
    expect(wide.width).toBeLessThanOrEqual(960);
    expect(wide.x).toBeGreaterThanOrEqual(32);
    await page.setViewportSize({ width: 800, height: 800 });
    const mid = (await home(page).boundingBox())!;
    expect(mid.x).toBeCloseTo(32, 0);
    expect(mid.width).toBeCloseTo(800 - 64, 0);
  });

  for (const lang of ["tr", "en"] as const) {
    test(`/${lang}/: title and canonical`, async ({ page }) => {
      await openAt(page, MONDAY_MORNING, `/${lang}/`);
      await expect(page).toHaveTitle(`${H1[lang]} · Lira Lens`);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${siteConfig.url}/${lang}/`);
    });

    for (const scheme of ["light", "dark"] as const) {
      for (const [name, now] of [
        ["without", MONDAY_MORNING],
        ["with", WEDNESDAY_LATE],
      ] as const) {
        test(`/${lang}/ ${name} the banner has no WCAG 2.1 A/AA violations in ${scheme} mode`, async ({ page }) => {
          await page.emulateMedia({ colorScheme: scheme });
          await openAt(page, now, `/${lang}/`);
          await expect(banner(page)).toHaveCount(name === "with" ? 1 : 0);
          await expectNoAxeViolations(page);
        });
      }
    }
  }
});

test.describe("Home, real build (no rates)", () => {
  // Asserts today's empty data/; once the EVDS backfill writes data/latest.json this no longer applies.
  test.skip(existsSync("data/latest.json"), "data/latest.json exists: the real build has rates now");

  for (const lang of ["tr", "en"] as const) {
    test(`/${lang}/: h1 and the Converter's no-rate text; no Rate header, banner, number, teaser or dead link`, async ({
      page,
    }) => {
      await openAt(page, WEDNESDAY_LATE, `/${lang}/`, (p) => p);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(H1[lang]);
      await expect(header(page)).toHaveCount(0);
      await expect(banner(page)).toHaveCount(0);
      await expect(page.locator("[data-no-rate]")).toBeVisible();
      await expect(page.locator("main")).not.toContainText(/\d+[.,]\d{2}/);
      await expect(page.locator("[data-home-teasers], .home-teaser, [data-home-links]")).toHaveCount(0);
      // Every link in the content leads to a built page (the mailto: "Report an error" link aside).
      const hrefs = await page.locator("main a[href]:not([href^='mailto:'])").evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).href));
      await expect(page.locator("main a[data-report-error][href^='mailto:']")).toHaveCount(1);
      for (const href of hrefs) expect((await page.request.get(href)).status(), href).toBe(200);
      await expect(page).toHaveTitle(`${H1[lang]} · Lira Lens`);
    });
  }
});
