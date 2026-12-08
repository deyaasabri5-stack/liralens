import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { launchCurrencies, quotedCurrencies } from "../../src/lib/currencies";

// Story 1.13: Rate header, Change badge, Currency pages, the Currencies list, the Charts nav item
// and the published /data/ files. Most tests run against the fixture build (synthetic data from
// tests/fixtures/site-data, the third webServer in playwright.config.ts); the last block checks the
// real build with the EVDS data the pipeline wrote (Rate Dates are TCMB bulletin dates).

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

const header = (page: Page) => page.locator("[data-rate-header]");
const badge = (page: Page) => page.locator(".change-badge");

test.describe("Currency pages (fixture data)", () => {
  test("/en/currency/usd/: direct, up", async ({ page }) => {
    await page.goto(fx("/en/currency/usd/"));
    await expect(page).toHaveTitle("US dollar · USD/TRY · Lira Lens");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("USD/TRY");
    await expect(header(page).locator(".rate-header__value")).toHaveText("34.7140");
    await expect(badge(page)).toHaveText(/^\s*▲\s*\+2\.1%\s*vs 26 Nov 2026\s*$/);
    await expect(page.getByRole("img", { name: "USD/TRY rose 2.1% since 26 Nov 2026" })).toBeVisible();
    await expect(badge(page).locator(".change-badge__arrow")).toHaveAttribute("aria-hidden", "true");
    await expect(header(page).locator("[data-rate-caption]")).toHaveText("TCMB EVDS · 27 Nov 2026");
    await expect(header(page).locator("[data-derived]")).toHaveCount(0);
    await expect(page.locator("[data-no-data]")).toHaveCount(0);
  });

  test("/en/currency/basket/ (Story 5.1): the Lira Basket with its weights caption, axe clean", async ({ page }) => {
    await page.goto(fx("/en/currency/basket/"));
    await expect(page).toHaveTitle("Lira Basket · BASKET/TRY · Lira Lens");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("BASKET/TRY");
    await expect(header(page).locator(".rate-header__value")).toHaveText("36.1070");
    await expect(header(page).locator("[data-rate-caption]")).toHaveText("TCMB EVDS · 27 Nov 2026");
    await expect(header(page).locator("[data-derived]")).toHaveCount(0);
    const caption = page.locator("[data-basket-caption]");
    await expect(caption).toHaveText("Lira Basket = 50% USD + 50% EUR");
    // Directly under the Rate header.
    expect(await caption.evaluate((el) => el.previousElementSibling?.hasAttribute("data-rate-header"))).toBe(true);
    await expect(page.locator("[data-rate-chart]")).toHaveAttribute("data-url", "/data/rates/BASKET.json");
    await expect(page.locator("[data-no-data]")).toHaveCount(0);
    await expectNoAxeViolations(page);
  });

  test("/tr/currency/basket/: Turkish caption; the Basket is fresh here, so no Stale banner", async ({ page }) => {
    await page.goto(fx("/tr/currency/basket/"));
    await expect(page).toHaveTitle("Lira Sepeti · BASKET/TRY · Lira Lens");
    await expect(page.locator("[data-basket-caption]")).toHaveText("Lira Sepeti = %50 USD + %50 EUR");
    await expect(header(page).locator(".rate-header__value")).toHaveText("36,1070");
  });

  test("both Basket pages are in the sitemap (fixture build, where the Basket has data)", async ({ request }) => {
    const sitemap = await (await request.get(fx("/sitemap-0.xml"))).text();
    for (const lang of ["tr", "en"]) expect(sitemap).toMatch(new RegExp(`<loc>[^<]*/${lang}/currency/basket/</loc>`));
  });

  test("only the Basket page carries the weights caption", async ({ page }) => {
    await page.goto(fx("/en/currency/usd/"));
    await expect(page.locator("[data-basket-caption]")).toHaveCount(0);
  });

  test("/tr/currency/usd/: Turkish formats and accessible name", async ({ page }) => {
    await page.goto(fx("/tr/currency/usd/"));
    await expect(page).toHaveTitle("ABD doları · USD/TRY · Lira Lens");
    await expect(header(page).locator(".rate-header__value")).toHaveText("34,7140");
    await expect(page.getByRole("img", { name: "USD/TRY, 26 Kasım 2026 tarihinden bu yana %2,1 yükseldi" })).toBeVisible();
    await expect(header(page).locator("[data-rate-caption]")).toHaveText("TCMB EVDS · 27 Kasım 2026");
  });

  test("up and down use the up/down tokens; flat is neutral with no arrow", async ({ page }) => {
    const colors = () =>
      badge(page).evaluate((el) => {
        const s = getComputedStyle(el);
        const token = (name: string) => {
          const probe = document.createElement("span");
          probe.style.color = `var(${name})`;
          document.body.append(probe);
          const c = getComputedStyle(probe).color;
          probe.remove();
          return c;
        };
        return {
          color: s.color,
          bg: s.backgroundColor,
          up: token("--color-up"),
          upTint: token("--color-up-tint"),
          down: token("--color-down"),
          downTint: token("--color-down-tint"),
        };
      });
    await page.goto(fx("/en/currency/usd/"));
    let c = await colors();
    expect([c.color, c.bg]).toEqual([c.up, c.upTint]);

    await page.goto(fx("/en/currency/gbp/"));
    c = await colors();
    expect([c.color, c.bg]).toEqual([c.down, c.downTint]);

    await page.goto(fx("/en/currency/eur/"));
    await expect(badge(page)).toHaveText(/^\s*0\.0%\s*vs 26 Nov 2026\s*$/);
    await expect(badge(page).locator(".change-badge__arrow")).toHaveCount(0);
    await expect(page.getByRole("img", { name: "EUR/TRY unchanged since 26 Nov 2026" })).toBeVisible();
    c = await colors();
    expect([c.up, c.down, c.upTint, c.downTint]).not.toContain(c.color);
    expect([c.upTint, c.downTint]).not.toContain(c.bg);
  });

  test("/en/currency/gbp/: ECB fallback caption and its inputs", async ({ page }) => {
    await page.goto(fx("/en/currency/gbp/"));
    await expect(header(page).locator("[data-rate-caption]")).toHaveText("ECB · 27 Nov 2026");
    await expect(header(page).locator('[data-derived="calculated"]')).toHaveText("Calculated from ECB EUR/GBP and ECB EUR/TRY.");
    await expect(page.getByRole("img", { name: "GBP/TRY fell 2.3% since 26 Nov 2026" })).toBeVisible();
  });

  test("/en/currency/jod/: the peg text", async ({ page }) => {
    await page.goto(fx("/en/currency/jod/"));
    await expect(header(page).locator(".rate-header__value")).toHaveText("48.9619");
    const peg = header(page).locator('[data-derived="peg"]');
    await expect(peg).toHaveText("Calculated from USD/TRY and the official USD peg.");
    await expect(peg.locator("[lang]")).toHaveAttribute("lang", "en");
  });

  test("/en/currency/azn/: no previous Rate, so no badge", async ({ page }) => {
    await page.goto(fx("/en/currency/azn/"));
    await expect(header(page).locator(".rate-header__value")).toHaveText("20.4200");
    await expect(badge(page)).toHaveCount(0);
    await expect(header(page).locator("[data-rate-caption]")).toHaveText("TCMB EVDS · 27 Nov 2026");
  });

  test("a pair with no data: h1, the no-data status and no number", async ({ page }) => {
    await page.goto(fx("/en/currency/kwd/"));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("KWD/TRY");
    await expect(page.getByRole("status")).toHaveText(
      "No official rate has been published here yet. Rates appear after the first daily update.",
    );
    await expect(header(page)).toHaveCount(0);
  });

  test("Charts is the current nav item on a Currency page", async ({ page }) => {
    await page.goto(fx("/tr/currency/jod/"));
    const nav = page.getByRole("navigation", { name: "Ana menü" });
    await expect(nav.getByRole("link", { name: "Grafikler" })).toHaveAttribute("aria-current", "page");
    await expect(nav.getByRole("link", { name: "Grafikler" })).toHaveAttribute("href", "/tr/currencies/");
    await expect(nav.locator("[aria-current]")).toHaveCount(1);
  });
});

test.describe("Currencies list (fixture data)", () => {
  test("/en/currencies/: 13 Launch Currencies and the Lira Basket in order, then the coming-later section", async ({ page }) => {
    await page.goto(fx("/en/currencies/"));
    await expect(page).toHaveTitle("Currencies · Lira Lens");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Currencies");
    const links = page.locator("[data-currency-list] a");
    const launch = launchCurrencies().map((c) => c.code);
    expect(launch).toHaveLength(14);
    expect(quotedCurrencies()).toHaveLength(13);
    // Story 5.1: the Basket row comes right after GBP.
    expect(launch.indexOf("BASKET")).toBe(launch.indexOf("GBP") + 1);
    // Follow-up of 2026-12-08: the Turkish lira entry comes first, then the 14 Currency pages.
    await expect(links).toHaveCount(15);
    const basket = page.locator('[data-currency-list] a[data-code="BASKET"]');
    await expect(basket.locator(".currency-list__native")).toHaveText("Lira Sepeti");
    await expect(basket.locator(".currency-list__native")).toHaveAttribute("lang", "tr");
    await expect(basket.locator(".currency-list__english")).toHaveText("Lira Basket");
    expect(await links.evaluateAll((els) => els.map((el) => el.getAttribute("data-code")))).toEqual(["TRY", ...launch]);
    expect(await links.evaluateAll((els) => els.map((el) => el.getAttribute("href")))).toEqual([
      "/en/lira/",
      ...launch.map((c) => `/en/currency/${c.toLowerCase()}/`),
    ]);
    // Every Currency row shows its pair, so the lira side is always named.
    expect(await page.locator("[data-currency-list] a:not([data-lira-entry]) .currency-list__code").allTextContents()).toEqual(
      launch.map((c) => `${c}/TRY`),
    );
    expect(launch).not.toContain("TRY");

    // Native names carry their own language; English names on an English page do not.
    const jod = page.locator('[data-currency-list] a[data-code="JOD"]');
    await expect(jod.locator(".currency-list__code")).toHaveText("JOD/TRY");
    await expect(jod.locator(".currency-list__native")).toHaveAttribute("lang", "ar");
    await expect(jod.locator(".currency-list__english")).toHaveText("Jordanian dinar");
    expect(await jod.locator(".currency-list__english").getAttribute("lang")).toBeNull();

    await expect(page.getByRole("heading", { level: 2, name: "Coming later" })).toBeVisible();
    const later = page.locator("[data-coming-later] li");
    await expect(later).toHaveCount(13);
    await expect(later.first()).toHaveText("Turkmenistan manat");
    await expect(page.locator("[data-coming-later] a")).toHaveCount(0);
    await expect(page.getByText("These appear here once a licensed official source publishes their rates.")).toBeVisible();
  });

  test("/tr/currencies/: Turkish title, English names tagged en, Phase-2 names in Turkish", async ({ page }) => {
    await page.goto(fx("/tr/currencies/"));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Para birimleri");
    await expect(page.locator('[data-currency-list] a[data-code="AZN"] .currency-list__english')).toHaveAttribute("lang", "en");
    await expect(page.locator("[data-coming-later] li").first()).toHaveText("Türkmenistan manatı");
    const nav = page.getByRole("navigation", { name: "Ana menü" });
    await expect(nav.getByRole("link", { name: "Grafikler" })).toHaveAttribute("aria-current", "page");
    await expect(nav.locator("[aria-current]")).toHaveCount(1);
  });

  test("a list row links to its Currency page", async ({ page }) => {
    await page.goto(fx("/en/currencies/"));
    await page.locator('[data-currency-list] a[data-code="USD"]').click();
    await expect(page).toHaveURL(fx("/en/currency/usd/"));
  });
});

test.describe("published data (fixture build)", () => {
  test("/data/latest.json, meta.json, rates and calendars are served", async ({ request }) => {
    const latest = await request.get(fx("/data/latest.json"));
    expect(latest.status()).toBe(200);
    const body = (await latest.json()) as Record<string, { latest: { value: number } }>;
    expect(body["USD/TRY"]?.latest.value).toBe(34.714);
    for (const path of ["/data/meta.json", "/data/rates/USD.json", "/data/calendar/tcmb.json", "/data/calendar/target.json"]) {
      expect((await request.get(fx(path))).status(), path).toBe(200);
    }
  });

  test("/data/series/cpi-yoy.json and policy-rate.json are served (Story 6.4)", async ({ request }) => {
    for (const [path, series] of [["/data/series/cpi-yoy.json", "cpi-yoy"], ["/data/series/policy-rate.json", "policy-rate"]] as const) {
      const res = await request.get(fx(path));
      expect(res.status(), path).toBe(200);
      const body = (await res.json()) as { series: string }[];
      expect(body.length, path).toBeGreaterThan(0);
      expect(body.every((o) => o.series === series), path).toBe(true);
    }
  });

  test("not-found pages link to the Currencies list", async ({ page }) => {
    await page.goto(fx("/en/404.html"));
    await expect(page.getByRole("main").getByRole("link", { name: "Currencies", exact: true })).toHaveAttribute(
      "href",
      "/en/currencies/",
    );
  });
});

test.describe("accessibility (fixture build)", () => {
  for (const path of ["/tr/currency/usd/", "/en/currency/usd/", "/tr/currency/jod/", "/en/currency/jod/", "/tr/currencies/", "/en/currencies/"]) {
    for (const scheme of ["light", "dark"] as const) {
      test(`${path} has no WCAG 2.1 A/AA violations in ${scheme} mode`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(fx(path));
        await expectNoAxeViolations(page);
      });
    }

    test(`${path} has no sideways scroll at 320px`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(fx(path));
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    });
  }

  for (const path of ["/en/currency/gbp/", "/en/currency/eur/", "/en/currency/kwd/"]) {
    test(`${path} has no WCAG 2.1 A/AA violations (down, flat and no-data states)`, async ({ page }) => {
      await page.goto(fx(path));
      await expectNoAxeViolations(page);
    });
  }
});

test.describe("real build (EVDS data)", () => {
  // The real build reads data/ as the pipeline wrote it; expected values come from data/latest.json,
  // so the checks hold after every daily refresh.
  test.skip(!existsSync("data/latest.json"), "no data/latest.json: the real build has no rates");

  test("/en/currency/usd/ shows the Rate header, not the no-data state", async ({ page }) => {
    await page.goto("/en/currency/usd/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("USD/TRY");
    await expect(header(page)).toHaveCount(1);
    await expect(page.locator("[data-no-data]")).toHaveCount(0);
  });

  test("publishes the calendars and latest.json exactly as data/ holds them", async ({ request }) => {
    expect((await request.get("/data/calendar/tcmb.json")).status()).toBe(200);
    expect((await request.get("/data/calendar/target.json")).status()).toBe(200);
    // Story 4.1: the Upcoming Event calendar is published unchanged.
    const events = await request.get("/data/calendar/events.json");
    expect(events.status()).toBe(200);
    expect(await events.text()).toBe(readFileSync(fileURLToPath(new URL("../../data/calendar/events.json", import.meta.url)), "utf8"));
    const latest = await request.get("/data/latest.json");
    expect(latest.status()).toBe(200);
    expect(await latest.json()).toEqual(JSON.parse(readFileSync(fileURLToPath(new URL("../../data/latest.json", import.meta.url)), "utf8")));
  });

  test("every Launch Currency has a page in each language", async ({ request }) => {
    for (const lang of ["tr", "en"]) {
      for (const c of launchCurrencies()) {
        const path = `/${lang}/currency/${c.code.toLowerCase()}/`;
        expect((await request.get(path)).status(), path).toBe(200);
      }
    }
  });
});
