import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page, type Request } from "@playwright/test";

// Story 7.5: the right-to-left Arabic page shell and typography. Runs against the fixture build
// (PUBLIC_LL_FIXTURE_LOCALES=ar,ru in playwright.config.ts); the real-build row reads dist/. One test
// group per row of the spec's I/O matrix; the RTL rows run in light and dark. Keep FIXTURE_ORIGIN in
// sync with FIXTURE_PORT in playwright.config.ts.
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
const DIST = fileURLToPath(new URL("../../dist/", import.meta.url));

const FONT_CSS = "/fonts/noto-sans-arabic.css";
/** A fixture Event with a marker on USD/TRY's 5Y range (tests/e2e/event-sheet.spec.ts). */
const NORMAL = "2023-06-fixture-rate-decision";
const SCHEMES = ["light", "dark"] as const;
/** The latin-cyrillic stack's first family (tokens.css --font-latin-cyrillic). */
const LATIN_FIRST = "-apple-system";

/** Records every request the page makes. */
function recordRequests(page: Page): Request[] {
  const requests: Request[] = [];
  page.on("request", (r) => requests.push(r));
  return requests;
}

/** Waits until the page and its web fonts have loaded. */
async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

const woff2Requests = (requests: Request[]) => requests.filter((r) => new URL(r.url()).pathname.endsWith(".woff2"));
const fontLinks = (page: Page) => page.locator(`link[rel="stylesheet"][href="${FONT_CSS}"]`);
const style = (page: Page, selector: string, prop: string) =>
  page.locator(selector).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

async function noSidewaysScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

async function openChart(page: Page, path: string) {
  await page.goto(fx(path));
  const chart = page.locator("[data-rate-chart]");
  await chart.scrollIntoViewIfNeeded();
  await expect(chart).toHaveAttribute("data-drawn-range", "1Y");
  await expect(chart).not.toHaveAttribute("aria-busy", "true");
}

async function setRange(page: Page, range: string) {
  await page.locator(`input[data-chart-range][value="${range}"]`).check();
  await expect(page.locator("[data-rate-chart]")).toHaveAttribute("data-drawn-range", range);
}

// The browser speaks Arabic, so no switch-suggestion notice appears on /ar/ pages.
test.use({ locale: "ar" });

for (const scheme of SCHEMES) {
  test.describe(`Arabic shell (${scheme})`, () => {
    test.use({ colorScheme: scheme });

    test("AR page font: the stylesheet is linked once, a same-origin woff2 loads, body starts with Noto Sans Arabic", async ({ page }) => {
      const requests = recordRequests(page);
      await page.goto(fx("/ar/"));
      await settle(page);
      await expect(fontLinks(page)).toHaveCount(1);
      await expect(page.locator('link[rel="preload"][as="font"]')).toHaveCount(0);
      const fonts = woff2Requests(requests);
      expect(fonts.length).toBeGreaterThan(0);
      for (const r of fonts) {
        expect(new URL(r.url()).origin).toBe(FIXTURE_ORIGIN);
        expect(new URL(r.url()).pathname).toMatch(/^\/fonts\/noto-sans-arabic-arabic-(400|700)-normal\.woff2$/);
        expect((await r.response())?.status()).toBe(200);
      }
      expect((await style(page, "body", "font-family")).trim()).toMatch(/^"Noto Sans Arabic"/);
      // A real face is loaded (document.fonts.check() is also true when no face matches at all).
      const loaded = await page.evaluate(async () => {
        await document.fonts.ready;
        return [...document.fonts].filter((f) => f.family.replace(/["']/g, "") === "Noto Sans Arabic" && f.status === "loaded").length;
      });
      expect(loaded).toBeGreaterThan(0);
      // Every web font comes from the site origin.
      for (const r of requests) if (r.resourceType() === "font" || r.resourceType() === "stylesheet") expect(new URL(r.url()).origin).toBe(FIXTURE_ORIGIN);
    });

    test("typography: Arabic ramp with letter-spacing 0, the digits-only rate hero keeps -0.5px, tabular figures, no uppercase", async ({ page }) => {
      await page.goto(fx("/ar/currency/usd/"));
      expect(await style(page, "body", "font-size")).toBe("17px");
      expect(await style(page, "body", "letter-spacing")).toMatch(/^(normal|0px)$/);
      expect(await style(page, "body", "font-variant-numeric")).toContain("tabular-nums");
      expect(await style(page, "h1", "letter-spacing")).toMatch(/^(normal|0px)$/);
      expect(await style(page, ".rate-header__pair", "letter-spacing")).toMatch(/^(normal|0px)$/);
      expect(await style(page, ".rate-header__caption", "letter-spacing")).toMatch(/^(normal|0px)$/);
      const hero = page.locator(".rate-header__value").first();
      await expect(hero).toHaveText(/^[\d.,\s]+$/);
      expect(await style(page, ".rate-header__value", "letter-spacing")).toBe("-0.5px");
      const uppercase = await page.evaluate(() =>
        [...document.querySelectorAll("body *")].filter((el) => getComputedStyle(el).textTransform === "uppercase").length,
      );
      expect(uppercase).toBe(0);
    });

    test("nested lang: a non-Arabic block inside /ar/ returns to the latin family and the 16px/1.5 body ramp", async ({ page }) => {
      await page.goto(fx(`/ar/events/${NORMAL}/`));
      // The fixture Event has no Arabic text, so its body falls back to English.
      const fallback = page.locator(".event-summary__body[lang='en'] p").first();
      await expect(fallback).toBeVisible();
      const read = (sel: string) =>
        page.locator(sel).first().evaluate((el) => {
          const s = getComputedStyle(el);
          return { family: s.fontFamily, size: s.fontSize, lineHeight: s.lineHeight, bodySize: s.getPropertyValue("--type-body-size").trim() };
        });
      for (const sel of [".event-summary__body[lang='en'] p", ".event-summary__body[lang='en']"]) {
        const s = await read(sel);
        expect(s.family.startsWith(LATIN_FIRST), `${sel}: ${s.family}`).toBe(true);
        expect(s.size).toBe("16px");
        expect(s.lineHeight).toBe("24px");
        expect(s.bodySize).toBe("16px");
      }
      // A synthetic block, and the switcher's English item (inline: latin family, its own label size).
      const injected = await page.evaluate(() => {
        const div = document.createElement("div");
        div.lang = "en";
        div.dir = "ltr";
        const p = document.createElement("p");
        p.textContent = "Showing English.";
        div.append(p);
        document.querySelector("main")!.append(div);
        const s = getComputedStyle(div.querySelector("p")!);
        return { family: s.fontFamily, size: s.fontSize, lineHeight: s.lineHeight };
      });
      expect(injected.family.startsWith(LATIN_FIRST)).toBe(true);
      expect(injected).toMatchObject({ size: "16px", lineHeight: "24px" });
      expect((await style(page, '.lang-switcher__menu a[hreflang="en"]', "font-family")).startsWith(LATIN_FIRST)).toBe(true);
      expect((await style(page, '.lang-switcher__menu a[hreflang="ru"]', "font-family")).startsWith(LATIN_FIRST)).toBe(true);
      // The Arabic shell around it keeps the Arabic family.
      // (The h1 here is the English fallback title, so it is latin too.)
      expect((await style(page, ".nav-bar__label", "font-family")).trim()).toMatch(/^"Noto Sans Arabic"/);
      expect((await style(page, "h1", "font-family")).startsWith(LATIN_FIRST)).toBe(true);
    });

    test.describe("desktop (1280×800)", () => {
      test.use({ viewport: { width: 1280, height: 800 } });

      test("mirroring on /ar/currency/usd/: Range chips, chevrons, icons, chart and the Event panel", async ({ page }) => {
        await openChart(page, "/ar/currency/usd/");
        // Range chips mirror: DOM order 1M · 1Y · 5Y · All starts at the right, so on screen, left to
        // right, they read All · 5Y · 1Y · 1M (1M at the inline start, the right edge).
        const chips = page.locator(".rate-chart__chip");
        await expect(chips).toHaveCount(4);
        const xs = await chips.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().x));
        for (let i = 1; i < xs.length; i++) expect(xs[i]!).toBeLessThan(xs[i - 1]!);
        const ranges = await page.locator("input[data-chart-range]").evaluateAll((els) => els.map((el) => (el as HTMLInputElement).value));
        expect(ranges).toEqual(["1M", "1Y", "5Y", "All"]);
        // Still one radio group driven by the arrow keys.
        const checked = page.locator("input[data-chart-range]:checked");
        await checked.focus();
        await expect(checked).toHaveValue("1Y");
        await page.keyboard.press("ArrowRight");
        const afterRight = await page.locator("input[data-chart-range]:checked").inputValue();
        expect(afterRight).not.toBe("1Y");
        await expect(page.locator("[data-rate-chart]")).toHaveAttribute("data-drawn-range", afterRight);
        await page.keyboard.press("ArrowLeft");
        await expect(page.locator("input[data-chart-range]:checked")).toHaveValue("1Y");
        await expect(page.locator("[data-rate-chart]")).toHaveAttribute("data-drawn-range", "1Y");

        // Chevrons point to the inline end: mirrored. The globe and the chart are not.
        const chevrons = page.locator(".icon--chevron:visible");
        expect(await chevrons.count()).toBeGreaterThan(0);
        for (const t of await chevrons.evaluateAll((els) => els.map((el) => getComputedStyle(el).transform))) {
          expect(t).toBe("matrix(-1, 0, 0, 1, 0, 0)");
        }
        expect(await style(page, ".icon--globe", "transform")).toBe("none");
        const plot = page.locator("[data-chart-plot]");
        await expect(plot).toHaveAttribute("dir", "ltr");
        expect(await plot.evaluate((el) => getComputedStyle(el).direction)).toBe("ltr");
        expect(await plot.evaluate((el) => {
          for (let n: Element | null = el; n; n = n.parentElement) if (getComputedStyle(n).transform !== "none") return false;
          return true;
        })).toBe(true);

        // The desktop Event panel sits on the inline end of the chart: to its left.
        const panel = (await page.locator("aside.event-panel").boundingBox())!;
        const chart = (await page.locator("[data-rate-chart]").boundingBox())!;
        expect(panel.x + panel.width).toBeLessThanOrEqual(chart.x);
      });

      test("the external-link icons on an Arabic Event page are not mirrored", async ({ page }) => {
        await page.goto(fx(`/ar/events/${NORMAL}/`));
        const icons = page.locator(".icon--external");
        expect(await icons.count()).toBeGreaterThan(0);
        for (const t of await icons.evaluateAll((els) => els.map((el) => getComputedStyle(el).transform))) expect(t).toBe("none");
      });

      test("focus on /ar/: the first Tab reaches the skip link; the Navigation bar's Tab order runs right to left", async ({ page }) => {
        await page.goto(fx("/ar/"));
        await page.keyboard.press("Tab");
        await expect(page.locator(".skip-link")).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(page.locator("header .wordmark")).toBeFocused();
        const navLinks = page.locator("header .nav-bar__link");
        const count = await navLinks.count();
        expect(count).toBeGreaterThan(1);
        const xs: number[] = [];
        for (let i = 0; i < count; i++) {
          await page.keyboard.press("Tab");
          await expect(navLinks.nth(i)).toBeFocused();
          xs.push((await navLinks.nth(i).boundingBox())!.x);
        }
        for (let i = 1; i < xs.length; i++) expect(xs[i]!).toBeLessThan(xs[i - 1]!);
        // The wordmark is at the right (inline start); the Language switcher comes next, at the left.
        await page.keyboard.press("Tab");
        await expect(page.locator(".lang-switcher summary")).toBeFocused();
        const wordmark = (await page.locator("header .wordmark").boundingBox())!;
        const switcher = (await page.locator(".lang-switcher summary").boundingBox())!;
        expect(switcher.x).toBeLessThan(xs[xs.length - 1]!);
        expect(wordmark.x).toBeGreaterThan(xs[0]!);
      });
    });

    test.describe("phone (375×740)", () => {
      test.use({ viewport: { width: 375, height: 740 } });

      test("the Currency picker sheet opens, keeps focus inside while open, Escape closes and returns focus", async ({ page }) => {
        await page.goto(fx("/ar/"));
        const chip = page.locator('[data-field="top"] [data-chip]');
        const picker = page.locator("#converter-top-picker");
        await chip.click();
        await expect(picker).toBeVisible();
        await expect(picker).toHaveAttribute("aria-modal", "true");
        await expect(page.locator("#converter-top-search")).toBeFocused();
        // The sheet covers the screen; focus never sits behind it while it is open (Tab either stays
        // inside or closes the sheet, as on TR/EN).
        for (const key of ["Tab", "Shift+Tab"]) {
          await page.goto(fx("/ar/"));
          await chip.click();
          await expect(page.locator("#converter-top-search")).toBeFocused();
          await page.keyboard.press(key);
          const ok = await picker.evaluate((el) => (el as HTMLElement).hidden || el.contains(document.activeElement));
          expect(ok, key).toBe(true);
        }
        await page.goto(fx("/ar/"));
        await chip.click();
        await expect(picker).toBeVisible();
        const box = (await picker.boundingBox())!;
        expect(Math.round(box.width)).toBe(375);
        await page.keyboard.press("Escape");
        await expect(picker).toBeHidden();
        await expect(chip).toBeFocused();
        await noSidewaysScroll(page);
      });

      test("the Event sheet opens, traps focus, Escape closes and returns focus to the marker", async ({ page }) => {
        await openChart(page, "/ar/currency/usd/");
        await setRange(page, "5Y");
        const opener = page.locator(`[data-chart-markers] a.rate-chart__marker[data-event-id="${NORMAL}"]`);
        await opener.click();
        const dialog = page.getByRole("dialog");
        await expect(dialog).toBeVisible();
        await expect(dialog).toHaveAttribute("aria-modal", "true");
        await expect(dialog.getByRole("heading", { level: 2 })).toBeFocused();
        for (let i = 0; i < 12; i++) {
          await page.keyboard.press(i % 3 === 2 ? "Shift+Tab" : "Tab");
          expect(await dialog.evaluate((el) => el.contains(document.activeElement)), `Tab ${i}`).toBe(true);
        }
        await page.keyboard.press("Escape");
        await expect(page.locator("[data-event-sheet]")).toBeHidden();
        await expect(page).toHaveURL(fx("/ar/currency/usd/"));
        await expect(opener).toBeFocused();
        await noSidewaysScroll(page);
      });
    });

    test.describe("reflow at 320px", () => {
      test.use({ viewport: { width: 320, height: 640 } });

      for (const lang of ["ar", "ru"] as const) {
        for (const path of ["", "currency/usd/", "outlook/usd/"]) {
          test(`/${lang}/${path}: no sideways scroll; nav labels are not truncated`, async ({ page }) => {
            await page.goto(fx(`/${lang}/${path}`));
            await settle(page);
            await expect(page.locator("html")).toHaveAttribute("lang", lang);
            await noSidewaysScroll(page);
            const labels = page.locator(".nav-bar__label");
            expect(await labels.count()).toBeGreaterThan(0);
            for (const label of await labels.all()) {
              const m = await label.evaluate((el) => {
                const s = getComputedStyle(el);
                return { sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight, textOverflow: s.textOverflow, text: el.textContent?.trim() ?? "" };
              });
              expect(m.text).not.toBe("");
              expect(m.sw, m.text).toBeLessThanOrEqual(m.cw + 1);
              expect(m.sh, m.text).toBeLessThanOrEqual(m.ch + 1);
              expect(m.textOverflow).not.toBe("ellipsis");
            }
          });
        }
      }
    });
  });
}

test.describe("other languages load no Arabic font", () => {
  for (const lang of ["tr", "en", "ru"] as const) {
    for (const path of ["", "currency/usd/"]) {
      test(`/${lang}/${path}: no font stylesheet, no .woff2 request${lang === "ru" ? ", latin-cyrillic body" : ""}`, async ({ page }) => {
        const requests = recordRequests(page);
        await page.goto(fx(`/${lang}/${path}`));
        await settle(page);
        // The switcher still offers العربية (fixture build), but in the system Arabic fonts only.
        await expect(page.locator('.lang-switcher__menu a[hreflang="ar"]')).toHaveCount(1);
        await expect(fontLinks(page)).toHaveCount(0);
        await expect(page.locator('link[rel="preload"][as="font"]')).toHaveCount(0);
        expect(woff2Requests(requests).map((r) => r.url())).toEqual([]);
        expect(requests.filter((r) => r.url().includes("noto-sans-arabic")).map((r) => r.url())).toEqual([]);
        expect((await style(page, "body", "font-family")).startsWith(LATIN_FIRST)).toBe(true);
      });
    }
  }
});

test.describe("real build (dist/)", () => {
  test("holds no Arabic font file or font stylesheet, and no page links one", async ({ page }) => {
    expect(existsSync(join(DIST, "tr", "index.html")), "run `npm run build` first").toBe(true);
    expect(existsSync(join(DIST, "fonts"))).toBe(false);
    expect(existsSync(join(DIST, "fonts", "OFL.txt"))).toBe(false);
    const files = readdirSync(DIST, { recursive: true, withFileTypes: true }).filter((e) => e.isFile());
    expect(files.filter((e) => /noto-sans-arabic|\.woff2?$/i.test(e.name)).map((e) => e.name)).toEqual([]);
    for (const e of files.filter((f) => f.name.endsWith(".html"))) {
      const html = readFileSync(join(e.parentPath, e.name), "utf8");
      expect(html.includes(FONT_CSS), join(e.parentPath, e.name)).toBe(false);
      expect(/rel="preload"[^>]*as="font"/.test(html), join(e.parentPath, e.name)).toBe(false);
    }
    // Served: the stylesheet address is not there.
    const res = await page.request.get(FONT_CSS);
    expect(res.status()).toBe(404);
  });
});

test.describe("budget", () => {
  test("fixture /ar/ Home on throttled 4G: real transfer ≤ 300 KB including the font", async ({ browser, browserName }) => {
    test.skip(browserName !== "chromium", "CDP network emulation is Chromium-only");
    const context = await browser.newContext({ locale: "ar" });
    const page = await context.newPage();
    try {
      const cdp = await context.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
      // Chrome DevTools' "Fast 4G"-like profile: 9 Mbps down, 1.5 Mbps up, 60ms latency.
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 60,
        downloadThroughput: (9 * 1024 * 1024) / 8,
        uploadThroughput: (1.5 * 1024 * 1024) / 8,
      });
      const urls = new Map<string, string>();
      const bytes = new Map<string, number>();
      cdp.on("Network.requestWillBeSent", (e) => urls.set(e.requestId, e.request.url));
      cdp.on("Network.loadingFinished", (e) => bytes.set(e.requestId, e.encodedDataLength));
      await page.goto(fx("/ar/"), { waitUntil: "load" });
      await settle(page);
      const total = [...bytes.values()].reduce((a, b) => a + b, 0);
      const fontBytes = [...bytes.entries()].filter(([id]) => (urls.get(id) ?? "").endsWith(".woff2")).reduce((a, [, b]) => a + b, 0);
      console.log(`rtl-shell budget: /ar/ transferred ${(total / 1024).toFixed(1)} KB (fonts ${(fontBytes / 1024).toFixed(1)} KB)`);
      expect(fontBytes).toBeGreaterThan(0);
      expect(total).toBeLessThanOrEqual(300 * 1024);
    } finally {
      await context.close();
    }
  });
});
