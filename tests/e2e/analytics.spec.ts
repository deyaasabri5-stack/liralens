import { expect, test, type Page } from "@playwright/test";
import { siteConfig } from "../../site.config";
import { TRACK_EVENTS } from "../../src/lib/track";

// Story 8.2: the four anonymous analytics events, on the fixture build (PUBLIC_LL_FIXTURE_ANALYTICS=umami
// in playwright.config.ts, so every page carries the deferred Umami beacon).
//
// The harness (D9): the real Umami host never resolves (playwright.config.ts --host-resolver-rules);
// here `{umami.origin}/script.js` is answered by a stub whose `umami.track` sends each call with a
// `keepalive` fetch to `{umami.origin}/api/send` (as the real tracker does), which this file records.
// The fixture site is served under the production origin (siteConfig.siteUrl) by routing every
// request to the fixture preview server, so track()'s production-host check is exercised.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const SITE = siteConfig.siteUrl;
const UMAMI = siteConfig.umami.origin;
const prod = (path: string) => `${SITE}${path}`;

const STUB = `(() => {
  const origin = ${JSON.stringify(UMAMI)};
  window.umami = {
    track(name, data) {
      fetch(origin + "/api/send", { method: "POST", keepalive: true, body: JSON.stringify({ name, data }) });
    },
  };
})();`;

type Sent = { name: string; data: Record<string, unknown> };

/** Routes the production origin to the fixture server and stubs Umami; returns the recorded events and foreign requests. */
async function harness(page: Page): Promise<{ events: Sent[]; foreign: string[] }> {
  const events: Sent[] = [];
  const foreign: string[] = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.protocol === "data:" || url.protocol === "blob:") return;
    if (url.origin !== SITE && url.origin !== UMAMI) foreign.push(req.url());
  });
  await page.route(`${UMAMI}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/script.js") return route.fulfill({ contentType: "application/javascript", body: STUB });
    if (url.pathname === "/api/send") {
      events.push(JSON.parse(route.request().postData() ?? "{}") as Sent);
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" });
    }
    return route.fulfill({ status: 404, body: "" });
  });
  await page.route(`${SITE}/**`, async (route) => {
    const url = new URL(route.request().url());
    try {
      const response = await route.fetch({ url: `${FIXTURE_ORIGIN}${url.pathname}${url.search}` });
      await route.fulfill({ response });
    } catch {
      // The page navigated away mid-request (e.g. a language switch): nothing left to answer.
    }
  });
  return { events, foreign };
}

const named = (events: Sent[], name: string) => events.filter((e) => e.name === name);

/** Every recorded event is one of the four, with only `pair`/`lang` props. */
function expectOnlyFourEvents(events: Sent[]): void {
  for (const e of events) {
    expect(TRACK_EVENTS as readonly string[]).toContain(e.name);
    for (const key of Object.keys(e.data)) expect(["pair", "lang"]).toContain(key);
  }
}

const rateChart = (page: Page) => page.locator("[data-rate-chart]");

/** Waits a little so a wrongly repeated event would have arrived. */
const settle = (page: Page) => page.waitForTimeout(300);

test.describe("analytics events on the production host (fixture build, stubbed beacon)", () => {
  test("the beacon is one deferred script in <head> with the website id and the production domain", async ({ page }) => {
    await harness(page);
    await page.goto(prod("/en/"));
    const beacon = page.locator(`head script[src="${UMAMI}/script.js"]`);
    await expect(beacon).toHaveCount(1);
    await expect(beacon).toHaveAttribute("defer", "");
    await expect(beacon).toHaveAttribute("data-website-id", siteConfig.umami.websiteId);
    await expect(beacon).toHaveAttribute("data-domains", new URL(SITE).hostname);
    await expect(beacon).toHaveAttribute("data-exclude-search", "true");
    await expect(beacon).toHaveAttribute("data-exclude-hash", "true");
    await expect(page.locator(`body script[src^="${UMAMI}"]`)).toHaveCount(0);
  });

  test("History chart: chart_view once with the pair, after it is drawn and in view, also after a range change", async ({ page }) => {
    const { events, foreign } = await harness(page);
    await page.goto(prod("/en/currency/usd/"));
    await rateChart(page).scrollIntoViewIfNeeded();
    await expect(rateChart(page)).toHaveAttribute("data-drawn-range", "1Y");
    await expect.poll(() => named(events, "chart_view")).toEqual([{ name: "chart_view", data: { pair: "USD/TRY", lang: "en" } }]);
    await page.locator('input[data-chart-range][value="5Y"]').check();
    await expect(rateChart(page)).toHaveAttribute("data-drawn-range", "5Y");
    await page.setViewportSize({ width: 900, height: 700 });
    await settle(page);
    expect(named(events, "chart_view")).toHaveLength(1);
    expectOnlyFourEvents(events);
    expect(events.map((e) => e.name)).toEqual(["chart_view"]);
    expect(foreign).toEqual([]);
  });

  test("Learn charts: chart_view with no pair, once per chart as each comes into view", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 400 });
    const { events } = await harness(page);
    await page.goto(prod("/en/learn/fixture-both-languages/"));
    const charts = page.locator("[data-series-chart]");
    await expect(charts).toHaveCount(2);
    // Wait for the first chart to be drawn (it is within the lazy-load lookahead, but below the fold)
    // before scrolling. Its skeleton is shorter than the drawn chart, so scrolling it into view while
    // it is still loading can bring the second chart into view for a moment, which (correctly) sends
    // that chart's chart_view first. Drawn, the first chart is taller than this 400px viewport, so
    // centring it keeps the second chart out of view.
    await expect(charts.nth(0)).toHaveAttribute("data-series-state", "drawn");
    await settle(page);
    expect(named(events, "chart_view")).toEqual([]);
    for (let i = 0; i < 2; i++) {
      await charts.nth(i).scrollIntoViewIfNeeded();
      await expect(charts.nth(i)).toHaveAttribute("data-series-state", "drawn");
      await expect.poll(() => named(events, "chart_view").length).toBe(i + 1);
    }
    await charts.nth(0).scrollIntoViewIfNeeded();
    await settle(page);
    expect(named(events, "chart_view")).toEqual([
      { name: "chart_view", data: { lang: "en" } },
      { name: "chart_view", data: { lang: "en" } },
    ]);
    expectOnlyFourEvents(events);
  });

  test("Outlook page: outlook_view once with BASKET/TRY, and the Outlook chart's chart_view with its pair", async ({ page }) => {
    const { events, foreign } = await harness(page);
    await page.goto(prod("/en/outlook/basket/"));
    await expect.poll(() => named(events, "outlook_view")).toEqual([{ name: "outlook_view", data: { pair: "BASKET/TRY", lang: "en" } }]);
    const outlook = page.locator("[data-outlook-chart]");
    await outlook.scrollIntoViewIfNeeded();
    await expect(outlook).toHaveAttribute("data-outlook-state", "drawn");
    await expect.poll(() => named(events, "chart_view")).toEqual([{ name: "chart_view", data: { pair: "BASKET/TRY", lang: "en" } }]);
    await settle(page);
    expect(named(events, "outlook_view")).toHaveLength(1);
    expectOnlyFourEvents(events);
    expect(foreign).toEqual([]);
  });

  test.describe("event_open", () => {
    const NORMAL = "2023-06-fixture-rate-decision";

    test("phone sheet: a marker opens the Event Summary and sends event_open with no pair", async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 740 });
      const { events } = await harness(page);
      await page.goto(prod("/tr/currency/usd/"));
      await rateChart(page).scrollIntoViewIfNeeded();
      await expect(rateChart(page)).toHaveAttribute("data-drawn-range", "1Y");
      await page.locator('input[data-chart-range][value="5Y"]').check();
      await expect(rateChart(page)).toHaveAttribute("data-drawn-range", "5Y");
      await page.locator(`[data-chart-markers] a.rate-chart__marker[data-event-id="${NORMAL}"]`).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect.poll(() => named(events, "event_open")).toEqual([{ name: "event_open", data: { lang: "tr" } }]);
      expectOnlyFourEvents(events);
    });

    test("desktop panel: a list row sends event_open", async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      const { events } = await harness(page);
      await page.goto(prod("/en/currency/usd/"));
      await rateChart(page).scrollIntoViewIfNeeded();
      await page.locator('input[data-chart-range][value="5Y"]').check();
      await expect(rateChart(page)).toHaveAttribute("data-drawn-range", "5Y");
      await page.locator(`[data-events-in-range] li[data-event-id="${NORMAL}"] a`).click();
      await expect.poll(() => named(events, "event_open")).toEqual([{ name: "event_open", data: { lang: "en" } }]);
    });

    test("?event= deep link sends event_open", async ({ page }) => {
      const { events } = await harness(page);
      await page.goto(prod(`/en/currency/usd/?event=${NORMAL}`));
      await expect.poll(() => named(events, "event_open")).toEqual([{ name: "event_open", data: { lang: "en" } }]);
    });

    test("the standalone Event Summary page sends event_open once", async ({ page }) => {
      const { events } = await harness(page);
      await page.goto(prod(`/en/events/${NORMAL}/`));
      await expect.poll(() => named(events, "event_open")).toEqual([{ name: "event_open", data: { lang: "en" } }]);
      await settle(page);
      expect(named(events, "event_open")).toHaveLength(1);
      expectOnlyFourEvents(events);
    });
  });

  test("language_switch: sends the chosen language, recorded across the navigation, which it never blocks", async ({ page }) => {
    const { events, foreign } = await harness(page);
    await page.goto(prod("/tr/"));
    await page.locator("header .lang-switcher summary").click();
    await page.locator('header .lang-switcher__menu a[data-set-lang="en"]').click();
    await expect(page).toHaveURL(prod("/en/"));
    await expect.poll(() => named(events, "language_switch")).toEqual([{ name: "language_switch", data: { lang: "en" } }]);
    expectOnlyFourEvents(events);
    expect(foreign).toEqual([]);
  });

  test("choosing the current language sends nothing", async ({ page }) => {
    const { events } = await harness(page);
    await page.goto(prod("/tr/"));
    await page.locator("header .lang-switcher summary").click();
    await page.locator('header .lang-switcher__menu a[data-set-lang="tr"]').click();
    await page.waitForLoadState("load");
    await settle(page);
    expect(named(events, "language_switch")).toEqual([]);
  });

  test("an Umami beacon that fails to load breaks nothing (no page error, no event)", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await harness(page);
    await page.route(`${UMAMI}/script.js`, (route) => route.fulfill({ status: 404, body: "" }));
    await page.goto(prod("/en/outlook/basket/"));
    await page.locator("[data-outlook-chart]").scrollIntoViewIfNeeded();
    await expect(page.locator("[data-outlook-chart]")).toHaveAttribute("data-outlook-state", "drawn");
    expect(errors).toEqual([]);
  });
});

test("off the production host (localhost) track() sends nothing, even with the beacon loaded", async ({ page }) => {
  const events: unknown[] = [];
  await page.route(`${UMAMI}/**`, async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === "/script.js") return route.fulfill({ contentType: "application/javascript", body: STUB });
    events.push(route.request().postData());
    return route.fulfill({ status: 200, body: "{}" });
  });
  await page.goto(`${FIXTURE_ORIGIN}/en/outlook/basket/`);
  await expect.poll(() => page.evaluate(() => typeof (window as { umami?: unknown }).umami)).toBe("object");
  await page.locator("[data-outlook-chart]").scrollIntoViewIfNeeded();
  await expect(page.locator("[data-outlook-chart]")).toHaveAttribute("data-outlook-state", "drawn");
  await settle(page);
  expect(events).toEqual([]);
});

test("the real build (analytics off) has no Umami script and no Umami origin in its HTML", async ({ request }) => {
  for (const path of ["/tr/", "/en/", "/en/currency/usd/", "/tr/currencies/", "/en/events/"]) {
    // The CSP meta tag names the origin (it is allowed, never requested), so it is left out.
    const html = (await (await request.get(path)).text()).replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, "");
    expect(html, path).not.toContain(UMAMI);
    expect(html, path).not.toContain("data-website-id");
  }
});
