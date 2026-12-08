import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PLOT_MARKER } from "../../scripts/check-budgets.ts";

// Story 8.6 (NFR-1, NFR-2, AD-9, AD-17): the performance audit in the browser. Every data-heavy test
// runs on the FIXTURE build (FIXTURE_ORIGIN, AR/RU on; playwright.config.ts), because the real build
// has no rate data yet. The numbers are local lab numbers on a throttled mobile profile, not
// production: production Lighthouse and field data are LIVE STEPs (docs/launch/checklist.md,
// "Performance budget audit (Story 8.6)").
//
// Profile: 360×800 mobile viewport with touch, cache disabled, CDP network at 4G (9 Mbps down,
// 1.5 Mbps up, 60 ms RTT, the same profile as rtl-shell.spec.ts) and 4× CPU slowdown. Chromium only
// (the project runs Chromium; CDP is Chromium's).
//
// The charts on these fixture pages sit inside the first viewport (or the controllers' one-viewport
// IntersectionObserver margin), so their draw module loads without any scroll. The "no Plot before
// scrolling" check is therefore: Home and What's Ahead request no draw module or Plot chunk at all,
// and on chart pages no such request starts before the page is ready (Plot never delays the first
// render). That Plot is never in any page's initial JS is proven on every built page by
// scripts/check-budgets.ts.

// In file order on one worker per file; a failing route does not skip the later ones.
test.describe.configure({ mode: "default" });

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
const FIXTURE_DIST = fileURLToPath(new URL("../../dist-fixtures/", import.meta.url));

const LANGS = ["tr", "en", "ar", "ru"] as const;
/** The 3-second target (NFR-1) for the content a visitor came for. */
const READY_BUDGET_MS = 3000;

/** Per route: what must be visible for the page to count as ready (Rate header, Converter, Rate Date and source where the page has them). */
const ROUTES = [
  {
    name: "Home",
    path: "",
    ready: ["[data-rate-header] .rate-header__value", "[data-rate-caption]", "[data-rate-source-link]", "[data-converter]"],
    chart: null,
    plotBox: null,
  },
  {
    name: "Currency",
    path: "currency/usd/",
    ready: ["[data-rate-header] .rate-header__value", "[data-rate-caption]", "[data-rate-source-link]"],
    chart: "[data-rate-chart]",
    plotBox: "[data-chart-plot]",
  },
  { name: "Outlook", path: "outlook/usd/", ready: ["h1", "[data-outlook-caption]"], chart: "[data-outlook-chart]", plotBox: "[data-outlook-stage]" },
  { name: "What's Ahead", path: "ahead/", ready: ["h1", "[data-upcoming-row] time", "[data-upcoming-sources]"], chart: null, plotBox: null },
  { name: "Learn", path: "learn/fixture-both-languages/", ready: ["h1", "[data-learn-sources]"], chart: "[data-series-chart]", plotBox: "[data-series-plot]" },
] as const;

/**
 * The built chunks that carry Observable Plot (PLOT_MARKER) and the chart draw modules, by file name.
 * Read on first use, after the fixture server has built dist-fixtures/.
 */
let lazyChunks: string[] | null = null;
function lazyChartChunks(): string[] {
  if (lazyChunks === null) {
    const dir = join(FIXTURE_DIST, "_astro");
    lazyChunks = readdirSync(dir).filter(
      (f) => f.endsWith(".js") && (/-chart-draw\./.test(f) || readFileSync(join(dir, f), "utf8").includes(PLOT_MARKER)),
    );
  }
  return lazyChunks;
}
const isLazyChartChunk = (url: string) => lazyChartChunks().some((f) => new URL(url).pathname === `/_astro/${f}`);

/** A throttled mobile context: 360×800 with touch, cache off, 4G, 4× CPU. */
async function mobileContext(browser: Browser, lang: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true, locale: lang });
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
  return { context, page };
}

/**
 * Records, in the page, the `performance.now()` of the first frame in which every `selectors`
 * element is rendered (checkVisibility) with text, as `window.__llReadyAt`.
 */
async function watchReady(page: Page, selectors: readonly string[]) {
  await page.addInitScript((list: string[]) => {
    const w = window as unknown as { __llReadyAt?: number };
    const ready = () =>
      list.every((selector) => {
        const el = document.querySelector(selector);
        return el !== null && el.checkVisibility() && (el.textContent ?? "").trim() !== "";
      });
    const tick = () => {
      if (ready()) w.__llReadyAt = performance.now();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, [...selectors]);
}

/** The start times (ms since navigation) of the page's requests for draw modules or Plot chunks. */
const lazyChartStarts = (page: Page) =>
  page.evaluate(
    (files) =>
      performance
        .getEntriesByType("resource")
        .filter((e) => files.some((f) => new URL(e.name).pathname === `/_astro/${f}`))
        .map((e) => e.startTime),
    lazyChartChunks(),
  );

const timings: string[] = [];

test.describe("mobile-throttled load (fixture build: 360×800, 4G, 4× CPU)", () => {
  test("the Plot and draw-module chunks are found in dist-fixtures", () => {
    expect(lazyChartChunks().filter((f) => /-chart-draw\./.test(f))).toHaveLength(3);
    expect(lazyChartChunks().length).toBeGreaterThan(3);
  });

  for (const route of ROUTES) {
    for (const lang of LANGS) {
      const path = `/${lang}/${route.path}`;
      test(`${route.name} ${path}: ready in ≤ ${READY_BUDGET_MS} ms, no Plot before it`, async ({ browser }) => {
        const { context, page } = await mobileContext(browser, lang);
        try {
          const lazy: string[] = [];
          page.on("request", (r) => {
            if (isLazyChartChunk(r.url())) lazy.push(new URL(r.url()).pathname);
          });
          await watchReady(page, route.ready);
          const response = await page.goto(fx(path));
          expect(response?.status()).toBe(200);
          await page.waitForFunction(() => (window as unknown as { __llReadyAt?: number }).__llReadyAt !== undefined, null, {
            timeout: 15_000,
          });
          const readyAt = await page.evaluate(() => (window as unknown as { __llReadyAt: number }).__llReadyAt);
          const loadAt = await page.evaluate(() => (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming).loadEventEnd);
          timings.push(`${path}: ready ${readyAt.toFixed(0)} ms`);
          console.log(`performance: ${path}: ready ${readyAt.toFixed(0)} ms (load event ${loadAt.toFixed(0)} ms)`);
          expect(readyAt, `${path} ready time`).toBeLessThanOrEqual(READY_BUDGET_MS);

          if (route.name === "Home") {
            const converter = page.locator("[data-converter]");
            await expect(converter).not.toHaveAttribute("aria-busy", "true");
            const result = page.locator("[data-result]");
            await expect(result).not.toHaveText("—");
            const before = (await result.textContent()) ?? "";
            await page.locator("#converter-top").fill("100");
            await expect(result).not.toHaveText(before);
            await expect(result).not.toHaveText("—");
            await expect(result).toHaveText(/\S/);
          }

          await page.waitForLoadState("load");
          // Give any IntersectionObserver callback a few frames.
          await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 500))));
          if (route.chart === null) {
            // No chart on the page: no draw module or Plot chunk at all, without scrolling.
            expect(lazy, `${path} lazy chart requests`).toEqual([]);
          } else {
            // A chart within reach loads its draw module, but only after the page is ready.
            for (const start of await lazyChartStarts(page)) expect(start, `${path}: a Plot chunk started before ready`).toBeGreaterThan(readyAt);
          }
        } finally {
          await context.close();
        }
      });
    }
  }

  test.afterAll(() => {
    if (timings.length > 0) console.log(`performance: ready times\n  ${timings.join("\n  ")}`);
  });
});

test.describe("charts reserve their space (fixture build, throttled)", () => {
  for (const route of ROUTES.filter((r) => r.chart !== null)) {
    for (const lang of LANGS) {
      const path = `/${lang}/${route.path}`;
      test(`${route.name} ${path}: aria-busy before drawing, same plot height after, CLS < 0.1`, async ({ browser }) => {
        const { context, page } = await mobileContext(browser, lang);
        try {
          // The build's own clock (LL_BUILD_NOW): the Rates are fresh. (Since 2026-12-08 a browser-found
          // Stale banner takes the built Rate Date line's place with no shift: tests/e2e/stale.spec.ts.)
          await page.clock.setFixedTime(MONDAY_MORNING);
          // In the page, from the first byte: the layout-shift total, and every state of the first chart
          // region (aria-busy, whether its plot box holds a drawn <svg>, the plot box height), in order.
          await page.addInitScript(
            ([chart, plotBox]) => {
              const w = window as unknown as { __llShift: number; __llStates: { busy: string | null; drawn: boolean; height: number }[] };
              w.__llShift = 0;
              w.__llStates = [];
              new PerformanceObserver((list) => {
                for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
                  if (!entry.hadRecentInput) w.__llShift += entry.value;
                }
              }).observe({ type: "layout-shift", buffered: true });
              const record = () => {
                const region = document.querySelector(chart);
                const box = region?.querySelector(plotBox);
                if (!region || !box) return;
                const state = { busy: region.getAttribute("aria-busy"), drawn: box.querySelector("svg") !== null, height: box.getBoundingClientRect().height };
                const last = w.__llStates[w.__llStates.length - 1];
                if (!last || last.busy !== state.busy || last.drawn !== state.drawn) w.__llStates.push(state);
              };
              new MutationObserver(record).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-busy"] });
            },
            [route.chart!, route.plotBox!] as const,
          );
          await page.goto(fx(path));
          await page.waitForLoadState("load");
          // A visitor reads the top first: scroll only after the page has settled.
          await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 1000))));
          const region = page.locator(route.chart!).first();
          await region.scrollIntoViewIfNeeded();
          await expect(region.locator(route.plotBox!).first().locator("svg").first()).toBeAttached({ timeout: 15_000 });
          await expect(region).not.toHaveAttribute("aria-busy", "true");
          await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 300))));
          const states = await page.evaluate(
            () => (window as unknown as { __llStates: { busy: string | null; drawn: boolean; height: number }[] }).__llStates,
          );
          const firstDrawn = states.findIndex((st) => st.drawn);
          expect(firstDrawn, `${path}: the plot is drawn (${JSON.stringify(states)})`).toBeGreaterThanOrEqual(0);
          const busyBefore = states.slice(0, firstDrawn).find((st) => st.busy === "true");
          expect(busyBefore, `${path}: aria-busy="true" before the plot is drawn (${JSON.stringify(states)})`).toBeDefined();
          const before = busyBefore!.height;
          const after = (await region.locator(route.plotBox!).first().boundingBox())!.height;
          const shift = await page.evaluate(() => (window as unknown as { __llShift: number }).__llShift);
          console.log(`performance: ${path}: plot box ${before.toFixed(1)} → ${after.toFixed(1)} px, layout shift ${shift.toFixed(4)}`);
          expect(Math.abs(after - before), `${path} plot box height ${before} → ${after}`).toBeLessThanOrEqual(1);
          expect(shift, `${path} layout shift`).toBeLessThan(0.1);
        } finally {
          await context.close();
        }
      });
    }
  }
});

/** A moment in Europe/Istanbul (UTC+3 all year), as in stale.spec.ts. */
const ist = (local: string) => new Date(`${local}+03:00`);
/** The fixture Rates (Fri 27 Nov 2026) are fresh on Monday morning and stale by Wednesday 17:00. */
const MONDAY_MORNING = ist("2026-11-30T09:00:00");
const WEDNESDAY_LATE = ist("2026-12-02T17:00:00");

test.describe("offline, no service worker, no polling (fixture build)", () => {
  // HTML revalidates on every load, so a real offline reload is not guaranteed (AD-17: offline is
  // best-effort). This replays the stored copy, as a browser cache would serve it, while offline.
  test("/en/ offline: a copy served from the browser cache (replayed) still shows the Rate Date and the Stale banner", async ({ browser }) => {
    const context = await browser.newContext();
    const page = await context.newPage();
    try {
      // Store every same-origin response of the first load: the HTML and its assets.
      const stored = new Map<string, { status: number; headers: Record<string, string>; body: Buffer }>();
      const pending: Promise<void>[] = [];
      page.on("response", (response) => {
        if (!response.url().startsWith(FIXTURE_ORIGIN)) return;
        pending.push(
          response.body().then(
            (body) => void stored.set(response.url(), { status: response.status(), headers: response.headers(), body }),
            () => undefined, // A redirect or an aborted response has no body: nothing to store.
          ),
        );
      });
      await page.clock.setFixedTime(MONDAY_MORNING);
      await page.goto(fx("/en/"));
      await page.waitForLoadState("load");
      await expect(page.locator("[data-stale-banner] > .stale-banner")).toHaveCount(0);
      await expect(page.locator("[data-converter]")).not.toHaveAttribute("aria-busy", "true");
      await Promise.all(pending);
      expect(stored.has(fx("/en/"))).toBe(true);

      await context.setOffline(true);
      const served: string[] = [];
      await context.route("**/*", async (route) => {
        const hit = stored.get(route.request().url());
        if (hit === undefined) return route.abort("internetdisconnected");
        served.push(route.request().url());
        return route.fulfill({ status: hit.status, headers: hit.headers, body: hit.body });
      });
      await page.clock.setFixedTime(WEDNESDAY_LATE);
      await page.reload();
      await page.waitForLoadState("load");
      expect(served).toContain(fx("/en/"));
      await expect(page.locator("[data-rate-caption]")).toContainText("27 Nov 2026");
      const banner = page.locator("[data-stale-banner] > .stale-banner");
      await expect(banner).toBeVisible();
      await expect(banner).toHaveText("Rates may be out of date. Latest official rate: 27 Nov 2026.");
    } finally {
      await context.close();
    }
  });

  for (const path of ["/en/", "/en/currency/usd/", "/ar/outlook/usd/", "/ru/learn/fixture-both-languages/"]) {
    test(`${path}: no service worker is registered`, async ({ page, context }) => {
      await page.goto(fx(path));
      await page.waitForLoadState("load");
      await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 300)));
      expect(await page.evaluate(async () => ("serviceWorker" in navigator ? (await navigator.serviceWorker.getRegistrations()).length : 0))).toBe(0);
      expect(await page.evaluate(() => ("serviceWorker" in navigator ? navigator.serviceWorker.controller : null))).toBeNull();
      expect(context.serviceWorkers()).toEqual([]);
    });
  }

  for (const path of ["/en/", "/tr/currency/usd/"]) {
    test(`${path}: 3 hours later, no new /data/ request and the Rate is unchanged (UX-DR74)`, async ({ page }) => {
      const data: string[] = [];
      page.on("request", (r) => {
        if (new URL(r.url()).pathname.startsWith("/data/")) data.push(new URL(r.url()).pathname);
      });
      await page.clock.install({ time: MONDAY_MORNING });
      await page.goto(fx(path));
      await page.waitForLoadState("load");
      const value = page.locator("[data-rate-header] .rate-header__value");
      await expect(value).toHaveText(/\d/);
      if (path.includes("/currency/")) {
        const chart = page.locator("[data-rate-chart]");
        await chart.scrollIntoViewIfNeeded();
        await expect(chart).toHaveAttribute("data-drawn-range", "1Y");
      }
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));
      const rate = await value.textContent();
      const before = [...data];
      await page.clock.fastForward("03:00:00");
      await page.clock.runFor(1000);
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(null))));
      expect(data, "no /data/ request after 3 hours").toEqual(before);
      await expect(value).toHaveText(rate ?? "");
    });
  }
});
