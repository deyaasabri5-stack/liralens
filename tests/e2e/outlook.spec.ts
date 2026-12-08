import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { siteConfig } from "../../site.config";

// Stories 5.5, 5.6 and 5.7: the Outlook pages (5.7: the Survey Marker panel on USD/TRY), against the fixture build (synthetic Outlook and rates files from
// tests/fixtures/site-data, and the reviewed explanation copy from tests/fixtures/site-fixed). The
// last test checks the real build, whose explanation is a draft, so it has no Outlook page.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
/** The public origin the build writes into canonical and hreflang links (site.config.ts). */
const SITE = siteConfig.siteUrl;

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

async function noSidewaysScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

const chart = (page: Page) => page.locator("[data-outlook-chart]");
const plot = (page: Page) => page.locator("[data-outlook-plot]");

/** Opens `path` and waits until the plot is drawn. */
async function openDrawn(page: Page, path: string) {
  await page.goto(fx(path));
  await plot(page).scrollIntoViewIfNeeded();
  await expect(chart(page)).toHaveAttribute("data-outlook-state", "drawn");
  await expect(chart(page)).not.toHaveAttribute("aria-busy", /.*/);
}

const SLUGS = ["usd", "eur", "gbp", "basket"] as const;

test.describe("Outlook pages (fixture build)", () => {
  test("the 8 pages exist; JPY and the other pairs have none", async ({ request }) => {
    for (const lang of ["tr", "en"]) {
      for (const slug of SLUGS) expect((await request.get(fx(`/${lang}/outlook/${slug}/`))).status(), `${lang}/${slug}`).toBe(200);
      for (const slug of ["jpy", "azn", "try"]) expect((await request.get(fx(`/${lang}/outlook/${slug}/`))).status(), `${lang}/${slug}`).toBe(404);
    }
  });

  test("/en/outlook/usd/: h1, title, canonical, hreflang and description", async ({ page }) => {
    await page.goto(fx("/en/outlook/usd/"));
    await expect(page).toHaveTitle("USD/TRY Outlook · Lira Lens");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("USD/TRY Outlook");
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE}/en/outlook/usd/`);
    const hreflang = await page
      .locator('link[rel="alternate"][hreflang]')
      .evaluateAll((els) => els.map((el) => `${el.getAttribute("hreflang")} ${el.getAttribute("href")}`));
    // The fixture build also enables ar and ru (Story 7.2, PUBLIC_LL_FIXTURE_LOCALES).
    expect(hreflang).toEqual([
      `tr ${SITE}/tr/outlook/usd/`,
      `en ${SITE}/en/outlook/usd/`,
      `ar ${SITE}/ar/outlook/usd/`,
      `ru ${SITE}/ru/outlook/usd/`,
      `x-default ${SITE}/`,
    ]);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /USD\/TRY Outlook/);
  });

  test("/tr/outlook/basket/: Turkish h1 and title", async ({ page }) => {
    await page.goto(fx("/tr/outlook/basket/"));
    await expect(page).toHaveTitle("BASKET/TRY Görünümü · Lira Lens");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("BASKET/TRY Görünümü");
  });

  test("every Outlook page is in the sitemap", async ({ request }) => {
    const sitemap = await (await request.get(fx("/sitemap-0.xml"))).text();
    for (const lang of ["tr", "en"]) {
      for (const slug of SLUGS) expect(sitemap).toContain(`<loc>${SITE}/${lang}/outlook/${slug}/</loc>`);
    }
  });

  test("the summary is server-rendered and describes the plot", async ({ page }) => {
    await page.goto(fx("/en/outlook/usd/"));
    const summary = page.locator("[data-outlook-summary]");
    await expect(summary).toHaveText(
      /^No-Change Line at 34\.7140\. Over 20 trading days, past moves stayed between \d+\.\d{4} and \d+\.\d{4} in 8 of 10 cases\.$/,
    );
    const id = await summary.getAttribute("id");
    await expect(plot(page)).toHaveAttribute("aria-describedby", id ?? "");
    await expect(plot(page)).toHaveAttribute("aria-label", "USD/TRY Outlook chart");
    await expect(plot(page)).toHaveAttribute("aria-roledescription", "chart");
    await expect(plot(page)).toHaveAttribute("role", "img");
    await expect(plot(page)).toHaveAttribute("tabindex", "0");
    await expect(page.locator("[data-outlook-caption]")).toHaveText("TCMB EVDS · 27 Nov 2026");
  });

  test("the content order: h1, chart, explanation, method link", async ({ page }) => {
    await page.goto(fx("/en/outlook/basket/"));
    const order = await page.locator("main").evaluate((main) =>
      [...main.querySelectorAll("h1, [data-basket-caption], [data-outlook-chart], [data-outlook-explanation], [data-outlook-method-link]")].map(
        (el) => el.tagName.toLowerCase() + (el.hasAttribute("data-basket-caption") ? ".basket" : ""),
      ),
    );
    expect(order).toEqual(["h1", "p.basket", "section", "section", "a"]);
  });

  test("the Basket caption sits under the h1 on BASKET only", async ({ page }) => {
    await page.goto(fx("/en/outlook/basket/"));
    const caption = page.locator("[data-basket-caption]");
    await expect(caption).toHaveText("Lira Basket = 50% USD + 50% EUR");
    expect(await caption.evaluate((el) => el.previousElementSibling?.tagName)).toBe("H1");
    await page.goto(fx("/en/outlook/usd/"));
    await expect(page.locator("[data-basket-caption]")).toHaveCount(0);
  });

  test("the explanation is visible, filled, and links to #outlook-method", async ({ page }) => {
    await page.goto(fx("/en/outlook/usd/"));
    const explanation = page.locator("[data-outlook-explanation]");
    await expect(explanation).toBeVisible();
    await expect(explanation.locator(".fixed-text:visible")).toHaveText(
      "The shaded area shows how far USD/TRY has moved over 20 trading days in the past. It is not a forecast and not a probability. Nobody can reliably predict exchange rates.",
    );
    const link = page.locator("[data-outlook-method-link]");
    await expect(link).toHaveText("How this is calculated →");
    await expect(link).toHaveAttribute("href", "/en/sources/#outlook-method");
    await link.click();
    await expect(page).toHaveURL(fx("/en/sources/#outlook-method"));
    await expect(page.locator("#outlook-method")).toBeVisible();
  });

  test("GBP: the held 60 horizon is absent from the summary, the table and the chart", async ({ page }) => {
    await openDrawn(page, "/en/outlook/gbp/");
    await expect(page.locator("[data-outlook-row]")).toHaveCount(2);
    await expect(page.locator('[data-outlook-row="60"]')).toHaveCount(0);
    await expect(page.locator("[data-outlook-summary]")).not.toContainText("60 trading days");
    await expect(page.locator('[data-outlook-table] th[scope="row"]')).not.toContainText(["60 trading days"]);
    const data = JSON.parse((await page.locator("script[data-outlook-data]").textContent()) ?? "{}") as { bands: { days: number }[] };
    expect(data.bands.map((b) => b.days)).toEqual([5, 20]);
    await expect(plot(page).locator("g.outlook-chart__band")).toHaveCount(2);
  });

  test("the SVG draws in a dir=ltr plot with bands, edges and the No-Change Line, and no midpoint line", async ({ page }) => {
    await openDrawn(page, "/en/outlook/usd/");
    await expect(plot(page)).toHaveAttribute("dir", "ltr");
    const svg = plot(page).locator("svg");
    await expect(svg).toHaveCount(1);
    await expect(page.locator("[data-outlook-skeleton]")).toBeHidden();
    await expect(svg.locator("g.outlook-chart__band")).toHaveCount(3);
    await expect(svg.locator("g.outlook-chart__edge")).toHaveCount(3);
    await expect(svg.locator("g.outlook-chart__edge--selected")).toHaveCount(1);
    await expect(svg.locator("g.outlook-chart__edge--selected path")).toHaveCount(2);
    await expect(svg.locator("g.outlook-chart__no-change path")).toHaveCount(1);
    await expect(svg.locator("g.outlook-chart__history path")).toHaveCount(1);
    await expect(svg.locator("g.outlook-chart__label text")).toHaveText(/^20 trading days: \d+\.\d{4}–\d+\.\d{4}$/);
    // Every mark is one of the known kinds: no midpoint and no single future line.
    const kinds = await svg.evaluate((el) =>
      [...el.querySelectorAll("g[class]")]
        .flatMap((g) => [...g.classList])
        .filter((c) => c.startsWith("outlook-chart__"))
        .filter((c, i, all) => all.indexOf(c) === i)
        .sort(),
    );
    expect(kinds).toEqual(
      [
        "outlook-chart__band",
        "outlook-chart__band--dim",
        "outlook-chart__band--selected",
        "outlook-chart__edge",
        "outlook-chart__edge--unselected",
        "outlook-chart__edge--selected",
        "outlook-chart__grid",
        "outlook-chart__history",
        "outlook-chart__label",
        "outlook-chart__no-change",
      ].sort(),
    );
    // The selected edges are solid; the others dashed.
    expect(await svg.locator("g.outlook-chart__edge--selected").getAttribute("stroke-dasharray")).toBeNull();
    await expect(svg.locator("g.outlook-chart__edge--unselected").first()).toHaveAttribute("stroke-dasharray", "4 3");
    await expect(svg.locator("g.outlook-chart__no-change")).toHaveAttribute("stroke-dasharray", "6 4");
  });

  test("the plot is focusable", async ({ page }) => {
    await openDrawn(page, "/en/outlook/eur/");
    await plot(page).focus();
    await expect(plot(page)).toBeFocused();
  });

  for (const [path, scheme] of [
    ["/en/outlook/usd/", "light"],
    ["/en/outlook/usd/", "dark"],
    ["/tr/outlook/gbp/", "light"],
    ["/tr/outlook/gbp/", "dark"],
  ] as const) {
    test(`${path}: no axe violations with the chart drawn and the table open (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await openDrawn(page, path);
      await expectNoAxeViolations(page);
      await page.locator("[data-outlook-table] summary").click();
      await expect(page.locator("[data-outlook-table] table")).toBeVisible();
      await expectNoAxeViolations(page);
    });
  }

  for (const v of [
    { name: "320px", width: 320, height: 640 },
    { name: "200% zoom", width: 640, height: 400 },
  ]) {
    test(`no sideways scroll at ${v.name}, chart drawn and table open`, async ({ page }) => {
      await page.setViewportSize({ width: v.width, height: v.height });
      for (const path of ["/en/outlook/usd/", "/tr/outlook/gbp/"]) {
        await openDrawn(page, path);
        await page.locator("[data-outlook-table] summary").click();
        await noSidewaysScroll(page);
      }
    });
  }

  test("a failed draw chunk hides the plot area; summary and table stay", async ({ page }) => {
    await page.route("**/outlook-chart-draw*", (route) => route.abort("failed"));
    await page.goto(fx("/en/outlook/usd/"));
    // The section, not the plot: the plot is hidden as soon as the draw fails.
    await chart(page).scrollIntoViewIfNeeded();
    await expect(chart(page)).toHaveAttribute("data-outlook-state", "failed");
    await expect(page.locator("[data-outlook-stage]")).toBeHidden();
    await expect(chart(page)).not.toHaveAttribute("aria-busy", /.*/);
    await expect(page.locator("[data-outlook-summary]")).toBeVisible();
    await page.locator("[data-outlook-table] summary").click();
    await expect(page.locator("[data-outlook-row]")).toHaveCount(3);
  });

  test("redraws at the new width on resize", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openDrawn(page, "/en/outlook/usd/");
    const svgWidth = () => page.evaluate(() => document.querySelector("[data-outlook-plot] svg")?.getAttribute("width"));
    const narrow = await svgWidth();
    expect(narrow).toBeTruthy();
    await page.setViewportSize({ width: 900, height: 640 });
    await expect.poll(svgWidth).not.toBe(narrow);
    await noSidewaysScroll(page);
  });

  test("without JS: summary and table work; the plot area is hidden", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(fx("/en/outlook/usd/"));
    await expect(page.locator("[data-outlook-summary]")).toBeVisible();
    await expect(page.locator("[data-outlook-stage]")).toBeHidden();
    const table = page.locator("[data-outlook-table] table");
    await expect(table).toBeHidden();
    await page.getByText("View as table").click();
    await expect(table).toBeVisible();
    await expect(table.locator("caption")).toHaveText("USD/TRY: the No-Change Line and the Historical Range Bands from the rate of 27 Nov 2026");
    await expect(table.locator('th[scope="col"]')).toHaveText(["Horizon", "End date", "Lower", "Upper", "No-Change Line"]);
    await expect(table.locator('tbody th[scope="row"]')).toHaveText(["5 trading days", "20 trading days", "60 trading days"]);
    await expect(table.locator("tbody tr").first().locator("td").last()).toHaveText("34.7140");
    await expect(chart(page)).not.toHaveAttribute("aria-busy", /.*/);
    await context.close();
  });
});

test.describe("Horizon chips, caution and held notes (fixture build, Story 5.6)", () => {
  const chips = (page: Page) => page.getByRole("group", { name: "Horizon" });
  const radio = (page: Page, days: number) => chips(page).getByRole("radio", { name: `${days} trading days`, exact: true });
  const summary = (page: Page) => page.locator("[data-outlook-summary]");
  const shownExplanation = (page: Page) => page.locator("[data-outlook-explanation] .fixed-text:visible");

  test("USD: a Horizon group of three named radios, 20 checked, no notes, right after the h2", async ({ page }) => {
    await page.goto(fx("/en/outlook/usd/"));
    await expect(chips(page)).toBeVisible();
    await expect(chips(page).getByRole("radio")).toHaveCount(3);
    for (const d of [5, 20, 60]) await expect(radio(page, d)).toBeEnabled();
    await expect(radio(page, 20)).toBeChecked();
    await expect(radio(page, 5)).not.toBeChecked();
    await expect(chips(page).locator("[aria-disabled]")).toHaveCount(0);
    await expect(page.locator("[data-outlook-note]")).toHaveCount(0);
    expect(await page.locator("[data-outlook-chips]").evaluate((el) => el.previousElementSibling?.tagName)).toBe("H2");
    await expect(page.locator(".outlook-chart__chip-unit")).toHaveText("trading days");
    await expect(page.locator(".outlook-chart__chip-unit")).toHaveAttribute("aria-hidden", "true");
  });

  test("chips are at least 44px high", async ({ page }) => {
    await page.goto(fx("/en/outlook/gbp/"));
    for (const box of await page.locator(".outlook-chart__chip").evaluateAll((els) => els.map((el) => el.getBoundingClientRect()))) {
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.width).toBeGreaterThanOrEqual(44);
    }
  });

  test("GBP: 20 checked with its caution note and link; 60 held, aria-disabled, focusable, with its held note", async ({ page }) => {
    await page.goto(fx("/en/outlook/gbp/"));
    await expect(radio(page, 20)).toBeChecked();
    const caution = page.locator('[data-outlook-note="20"]');
    await expect(caution).toHaveAttribute("data-note-kind", "caution");
    await expect(caution).toHaveText(
      /^20 trading days — Shown with a caution: in the 2021 test this range held 64\.8% of the time \(target 80%\)\. See the test results →$/,
    );
    await expect(caution.getByRole("link")).toHaveAttribute("href", "/en/sources/#outlook-backtest");
    await expect(radio(page, 20)).toHaveAttribute("aria-describedby", (await caution.getAttribute("id")) ?? "");

    const held = page.locator('[data-outlook-note="60"]');
    await expect(held).toHaveAttribute("data-note-kind", "held");
    await expect(held).toHaveText("60 trading days — Not shown: didn't pass our accuracy check. See why →");
    await expect(held.getByRole("link", { name: "See why →" })).toHaveAttribute("href", "/en/sources/#outlook-backtest");
    await expect(radio(page, 60)).toHaveAttribute("aria-disabled", "true");
    await expect(radio(page, 60)).not.toHaveAttribute("disabled", /.*/);
    await expect(radio(page, 60)).toHaveAttribute("aria-describedby", (await held.getAttribute("id")) ?? "");
    await expect(page.locator(".outlook-chart__chip--held .icon--info")).toHaveCount(1);
    await radio(page, 60).focus();
    await expect(radio(page, 60)).toBeFocused();

    await held.getByRole("link").click();
    await expect(page).toHaveURL(fx("/en/sources/#outlook-backtest"));
  });

  test("GBP (TR): the 20 caution note names 2021 in Turkish, with the link", async ({ page }) => {
    await page.goto(fx("/tr/outlook/gbp/"));
    const caution = page.locator('[data-outlook-note="20"]');
    await expect(caution).toHaveText(
      /^20 işlem günü — Uyarıyla gösteriliyor: 2021 testinde bu aralık zamanın %64,8 kadarında tuttu \(hedef %80\)\. Test sonuçlarını gör →$/,
    );
    await expect(caution.getByRole("link")).toHaveAttribute("href", "/tr/sources/#outlook-backtest");
    await expect(page.getByRole("group", { name: "Süre" }).getByRole("radio", { name: "20 işlem günü" })).toBeChecked();
  });

  test("EUR: 20 held, so 5 is checked and summarised; a held note for 20", async ({ page }) => {
    await openDrawn(page, "/en/outlook/eur/");
    await expect(radio(page, 5)).toBeChecked();
    await expect(radio(page, 20)).toHaveAttribute("aria-disabled", "true");
    await expect(page.locator("[data-outlook-note]")).toHaveCount(1);
    await expect(page.locator('[data-outlook-note="20"]')).toHaveText(/^20 trading days — Not shown/);
    await expect(summary(page)).toContainText("Over 5 trading days");
    await expect(shownExplanation(page)).toContainText("over 5 trading days");
    await expect(chart(page)).toHaveAttribute("data-selected-days", "5");
    await expect(plot(page).locator("g.outlook-chart__label text")).toHaveText(/^5 trading days: /);
    await expect(page.locator("[data-outlook-row]")).toHaveCount(2);
  });

  test("USD: clicking 60 swaps the summary, the explanation and the drawn label; focus stays on the chip", async ({ page }) => {
    await openDrawn(page, "/en/outlook/usd/");
    const before = await summary(page).textContent();
    await radio(page, 60).click();
    await expect(radio(page, 60)).toBeChecked();
    await expect(radio(page, 60)).toBeFocused();
    await expect(summary(page)).toHaveText(/^No-Change Line at 34\.7140\. Over 60 trading days, past moves stayed between \d+\.\d{4} and \d+\.\d{4} in 8 of 10 cases\.$/);
    expect(await summary(page).textContent()).not.toBe(before);
    await expect(shownExplanation(page)).toHaveCount(1);
    await expect(shownExplanation(page)).toContainText("over 60 trading days in the past");
    await expect(chart(page)).toHaveAttribute("data-selected-days", "60");
    await expect(plot(page).locator("g.outlook-chart__label text")).toHaveText(/^60 trading days: \d+\.\d{4}–\d+\.\d{4}$/);
    await expect(plot(page).locator("g.outlook-chart__edge--selected")).toHaveCount(1);
    // The table lists every visible horizon, whatever is selected.
    await expect(page.locator("[data-outlook-row]")).toHaveCount(3);
  });

  test("USD: ArrowRight from 20 selects 60 and focus stays on the chip", async ({ page }) => {
    await openDrawn(page, "/en/outlook/usd/");
    await radio(page, 20).focus();
    await page.keyboard.press("ArrowRight");
    await expect(radio(page, 60)).toBeChecked();
    await expect(radio(page, 60)).toBeFocused();
    await expect(summary(page)).toContainText("Over 60 trading days");
    await expect(plot(page).locator("g.outlook-chart__label text")).toHaveText(/^60 trading days: /);
  });

  test("GBP: ArrowRight onto the held 60 puts the check back on 20; nothing else changes; focus on 60", async ({ page }) => {
    await openDrawn(page, "/en/outlook/gbp/");
    const before = await summary(page).textContent();
    await radio(page, 20).focus();
    await page.keyboard.press("ArrowRight");
    await expect(radio(page, 60)).toBeFocused();
    await expect(radio(page, 20)).toBeChecked();
    await expect(radio(page, 60)).not.toBeChecked();
    await expect(summary(page)).toHaveText(before ?? "");
    await expect(chart(page)).toHaveAttribute("data-selected-days", "20");
    await expect(plot(page).locator("g.outlook-chart__label text")).toHaveText(/^20 trading days: /);
    // A click on the held chip is reverted too (force: Playwright treats aria-disabled as not enabled).
    await radio(page, 60).click({ force: true });
    await expect(radio(page, 20)).toBeChecked();
    await expect(radio(page, 60)).not.toBeChecked();
  });

  for (const path of ["/en/outlook/usd/", "/en/outlook/gbp/", "/en/outlook/eur/"]) {
    test(`${path}: no axe violations, also after a selection change`, async ({ page }) => {
      await openDrawn(page, path);
      await expectNoAxeViolations(page);
      const target = path.includes("eur") ? 60 : 5;
      await radio(page, target).click();
      await expect(chart(page)).toHaveAttribute("data-selected-days", String(target));
      await expectNoAxeViolations(page);
    });
  }

  test("no sideways scroll at 320px and 200% zoom with notes (GBP)", async ({ page }) => {
    for (const [width, height] of [
      [320, 640],
      [640, 400],
    ] as const) {
      await page.setViewportSize({ width, height });
      await openDrawn(page, "/en/outlook/gbp/");
      await noSidewaysScroll(page);
    }
  });

  test("without JS: the chips are hidden; the notes stay", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    await page.goto(fx("/en/outlook/gbp/"));
    await expect(page.locator("[data-outlook-chips]")).toBeHidden();
    await expect(page.locator("[data-outlook-note]")).toHaveCount(2);
    await expect(page.locator('[data-outlook-note="60"]')).toBeVisible();
    await expect(page.locator("[data-outlook-explanation] .fixed-text:visible")).toContainText("over 20 trading days");
    await context.close();
  });
});

test.describe("All-held Outlook (fixture BASKET/TRY, every horizon held; user decision 2026-12-07)", () => {
  const explanation = (page: Page) => page.locator("[data-outlook-explanation]");
  const shown = (page: Page) => explanation(page).locator(".fixed-text:visible");
  const EN =
    "This page would normally show a shaded area: how far BASKET/TRY has moved over a set number of trading days in the past. Before we show such a range, we test it on past periods to see how often the rate stayed inside it. Right now no range passed that test, so we show none rather than a range we cannot back up. Even when it is shown, a range is not a forecast and not a probability. Nobody can reliably predict exchange rates.";

  test("EN: the all-held line, then the separate all-held explanation instead of 'The shaded area shows…'; no table", async ({ page }) => {
    await page.goto(fx("/en/outlook/basket/"));
    await expect(explanation(page).locator("[data-outlook-all-held]")).toHaveText(
      "No shaded area is shown for BASKET/TRY right now: none of the ranges passed our accuracy check.",
    );
    await expect(shown(page)).toHaveCount(1);
    await expect(shown(page)).toHaveText(EN);
    await expect(shown(page)).toHaveAttribute("data-outlook-explanation-all-held", "");
    await expect(explanation(page)).not.toContainText("The shaded area shows");
    await expect(page.locator("[data-outlook-method-link]")).toBeVisible();
    await expect(page.locator("[data-outlook-table]")).toHaveCount(0);
  });

  test("TR: the Turkish all-held explanation", async ({ page }) => {
    await page.goto(fx("/tr/outlook/basket/"));
    await expect(shown(page)).toHaveText(/^Bu sayfada normalde gölgeli bir alan yer alır: BASKET\/TRY kurunun geçmişte .*Kimse döviz kurlarını güvenilir biçimde tahmin edemez\.\s*$/);
    await expect(shown(page)).toHaveAttribute("lang", "tr");
    await expect(explanation(page)).not.toContainText("Gölgeli alan, ");
  });

  test("every chip is held and none is checked; clicking a held chip leaves none checked", async ({ page }) => {
    await openDrawn(page, "/en/outlook/basket/");
    const radios = page.getByRole("group", { name: "Horizon" }).getByRole("radio");
    await expect(radios).toHaveCount(3);
    for (const r of await radios.all()) {
      await expect(r).toHaveAttribute("aria-disabled", "true");
      await expect(r).not.toBeChecked();
    }
    await expect(page.locator('[data-outlook-note][data-note-kind="held"]')).toHaveCount(3);
    await radios.nth(1).click({ force: true });
    for (const r of await radios.all()) await expect(r).not.toBeChecked();
    await expect(shown(page)).toHaveText(EN);
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`/tr/outlook/basket/: no axe violations (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await openDrawn(page, "/tr/outlook/basket/");
      await expectNoAxeViolations(page);
    });
  }
});

test.describe("Survey Marker panel (fixture build, Story 5.7)", () => {
  const panel = (page: Page) => page.locator("[data-survey-marker]");

  test("USD (EN): a Card with its h2, the year-end sentence, the target date and the source caption", async ({ page }) => {
    await page.goto(fx("/en/outlook/usd/"));
    await expect(panel(page)).toHaveCount(1);
    await expect(panel(page)).toBeVisible();
    const title = panel(page).locator("h2");
    await expect(title).toHaveText("What surveyed professionals expect");
    await expect(panel(page)).toHaveAttribute("aria-labelledby", (await title.getAttribute("id")) ?? "");
    await expect(page.getByRole("region", { name: "What surveyed professionals expect" })).toHaveCount(1);
    await expect(panel(page).locator("[data-survey-sentence]")).toHaveText(
      "Professionals surveyed by TCMB expect 42.50 by year-end (median of the answers, survey of 13 Nov 2026).",
    );
    await expect(panel(page).locator("[data-survey-target]")).toHaveText("Target date: 31 Dec 2026");
    await expect(panel(page).locator("[data-survey-note]")).toHaveText("This survey is shown separately and is not used for the shaded ranges.");
    await expect(panel(page).locator("[data-survey-caption]")).toHaveText("TCMB Survey of Market Participants");
  });

  test("USD (TR): the Turkish panel", async ({ page }) => {
    await page.goto(fx("/tr/outlook/usd/"));
    await expect(panel(page).locator("h2")).toHaveText("Ankete katılan profesyonellerin beklentisi");
    await expect(panel(page).locator("[data-survey-sentence]")).toHaveText(
      "TCMB'nin anketine katılan profesyoneller yıl sonu için 42,50 bekliyor (yanıtların medyanı, 13 Kasım 2026 anketi).",
    );
    await expect(panel(page).locator("[data-survey-target]")).toContainText("Hedef tarih:");
  });

  test("USD: below the chart and before the explanation, outside the chart element", async ({ page }) => {
    await openDrawn(page, "/en/outlook/usd/");
    const order = await page.locator("main").evaluate((main) =>
      [...main.querySelectorAll("[data-outlook-chart], [data-survey-marker], [data-outlook-explanation]")].map((el) =>
        el.hasAttribute("data-outlook-chart") ? "chart" : el.hasAttribute("data-survey-marker") ? "survey" : "explanation",
      ),
    );
    expect(order).toEqual(["chart", "survey", "explanation"]);
    await expect(chart(page).locator("[data-survey-marker]")).toHaveCount(0);
    // Never drawn on the chart: the plot holds no survey text.
    await expect(plot(page)).not.toContainText(/42\.5|survey/i);
    const chartBox = (await chart(page).boundingBox())!;
    const panelBox = (await panel(page).boundingBox())!;
    expect(panelBox.y).toBeGreaterThanOrEqual(chartBox.y + chartBox.height);
  });

  test("EUR, GBP and BASKET have no panel", async ({ page }) => {
    for (const slug of ["eur", "gbp", "basket"]) {
      await page.goto(fx(`/en/outlook/${slug}/`));
      await expect(panel(page), slug).toHaveCount(0);
      await expect(page.locator("main"), slug).not.toContainText("surveyed");
    }
  });

  for (const scheme of ["light", "dark"] as const) {
    test(`USD: no axe violations with the panel (${scheme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await openDrawn(page, "/en/outlook/usd/");
      await expect(panel(page)).toBeVisible();
      await expectNoAxeViolations(page);
    });
  }

  test("USD: no sideways scroll at 320px and 200% zoom with the panel", async ({ page }) => {
    for (const [width, height] of [
      [320, 640],
      [640, 400],
    ] as const) {
      await page.setViewportSize({ width, height });
      await openDrawn(page, "/en/outlook/usd/");
      await expect(panel(page)).toBeVisible();
      await noSidewaysScroll(page);
    }
  });
});

// While a language's explanation is unpublished (a draft), the real build has no Outlook page in it.
for (const lang of ["tr", "en"] as const) {
  test(`the real build has no /${lang}/outlook/ page while the ${lang} explanation is a draft`, () => {
    const text = readFileSync(fileURLToPath(new URL(`../../src/content/fixed/outlook-explanation/${lang}.md`, import.meta.url)), "utf8");
    const published = /^factChecked: true$/m.test(text) && /^languageReviewed: true$/m.test(text);
    test.skip(published, `the ${lang} explanation is reviewed`);
    const others = (["tr", "en"] as const).filter((l) => l !== lang);
    // A reviewed text in another language would publish this language through the fallback.
    for (const other of others) {
      const o = readFileSync(fileURLToPath(new URL(`../../src/content/fixed/outlook-explanation/${other}.md`, import.meta.url)), "utf8");
      test.skip(/^factChecked: true$/m.test(o) && /^languageReviewed: true$/m.test(o), `the ${other} explanation is reviewed (fallback)`);
    }
    const dist = fileURLToPath(new URL("../../dist/", import.meta.url));
    expect(existsSync(`${dist}${lang}/index.html`)).toBe(true);
    expect(existsSync(`${dist}${lang}/outlook`)).toBe(false);
  });
}
