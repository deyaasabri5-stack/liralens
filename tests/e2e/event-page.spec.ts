import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { siteConfig } from "../../site.config";

// Story 2.6: the standalone Event Summary page. Built only in the fixture build (synthetic Events
// from tests/fixtures/site-events/events, the third webServer in playwright.config.ts); the real
// build has no published Event, so through wrangler dev every Event address is a 404.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
/** `wrangler dev` serving the real dist/ (playwright.config.ts WRANGLER_PORT). */
const WRANGLER_ORIGIN = "http://127.0.0.1:8788";
/** The public origin the build writes into canonical and hreflang links (site.config.ts). */
const SITE = siteConfig.siteUrl;

const NORMAL = "2023-06-fixture-rate-decision";
const UNCLEAR = "2024-08-fixture-unclear-move";
const TR_ONLY = "2022-03-fixture-euro-move";

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

const chart = (page: Page) => page.locator("[data-rate-chart]");

/** Opens an Event page and waits for its centred chart to be drawn. */
async function open(page: Page, path: string) {
  await page.goto(fx(path));
  await chart(page).scrollIntoViewIfNeeded();
  await expect(chart(page)).toHaveAttribute("data-drawn-range", "1Y");
  await expect(chart(page)).not.toHaveAttribute("aria-busy", "true");
}

async function disclaimerIsLast(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const footer = document.querySelector("footer")!;
    const d = document.querySelector("[data-disclaimer]")!;
    // Story 8.4: the fixture build (ads on) ends <body> with the consent banner, after the footer.
    const bodyChildren = [...document.body.children].filter((el) => el.tagName !== "SCRIPT" && !el.hasAttribute("data-consent-banner"));
    return d.parentElement === footer && footer.lastElementChild === d && bodyChildren.at(-1) === footer;
  });
}

const CASES = [
  {
    lang: "en",
    title: "Fixture: the central bank raises its policy rate",
    date: "22 Jun 2023",
    newTab: " (opens in a new tab)",
    sources: "Sources",
    currency: "Full USD/TRY history",
    chartName: "USD/TRY history chart, 90 days either side of 22 Jun 2023",
    between: "between 24 Mar 2023 and 20 Sept 2023",
  },
  {
    lang: "tr",
    title: "Test verisi: Merkez bankası politika faizini artırdı",
    date: "22 Haziran 2023",
    newTab: " (yeni sekmede açılır)",
    sources: "Kaynaklar",
    currency: "USD/TRY geçmişinin tamamı",
    chartName: "USD/TRY geçmiş grafiği, 22 Haziran 2023 öncesi ve sonrası 90 gün",
    between: "24 Mart 2023 ile 20 Eylül 2023 arasında",
  },
] as const;

test.describe("Event page (fixture Events)", () => {
  for (const c of CASES) {
    test(`/${c.lang}/events/${NORMAL}/: h1, sources official first, new-tab text, chart, Disclaimer last, axe`, async ({ page }) => {
      const path = `/${c.lang}/events/${NORMAL}/`;
      await open(page, path);
      await expect(page).toHaveTitle(`${c.title} · Lira Lens`);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.title);
      await expect(page.locator(".event-summary__date")).toHaveText(c.date);
      await expect(page.locator("[data-event-body]")).toBeVisible();
      await expect(page.locator("[data-cause-unclear]")).toHaveCount(0);
      await expect(page.getByRole("heading", { level: 2, name: c.sources })).toBeVisible();

      // Official first (official, official, news, data), each opening in a new tab with hidden text.
      const rows = page.locator("[data-event-sources] > li");
      expect(await rows.evaluateAll((els) => els.map((el) => el.getAttribute("data-source-kind")))).toEqual([
        "official",
        "official",
        "news",
        "data",
      ]);
      const links = rows.locator("a");
      await expect(links).toHaveCount(4);
      for (const link of await links.all()) {
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link).toHaveAttribute("rel", "noopener");
        await expect(link.locator(".visually-hidden")).toHaveText(c.newTab);
        const hiddenBox = (await link.locator(".visually-hidden").boundingBox())!;
        expect(hiddenBox.width).toBeLessThanOrEqual(2);
        expect(hiddenBox.height).toBeLessThanOrEqual(2);
        await expect(link.locator("svg")).toHaveAttribute("aria-hidden", "true");
      }

      // Every inline citation points at a source row on the page.
      const citations = await page.locator('[data-event-body] a[href^="#src-"]').evaluateAll((els) =>
        els.map((el) => el.getAttribute("href")!.slice(1)),
      );
      expect(citations.length).toBeGreaterThan(0);
      for (const id of citations) await expect(page.locator(`li#${id}`)).toHaveCount(1);

      // hreflang: both native languages plus x-default; canonical is the page itself.
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE}${path}`);
      const hreflangs = await page.locator('link[rel="alternate"][hreflang]').evaluateAll((els) =>
        els.map((el) => `${el.getAttribute("hreflang")} ${el.getAttribute("href")}`),
      );
      expect(hreflangs).toEqual([
        `tr ${SITE}/tr/events/${NORMAL}/`,
        `en ${SITE}/en/events/${NORMAL}/`,
        `x-default ${SITE}/`,
      ]);
      await expect(page.locator("[data-translation-notice]")).toHaveCount(0);

      // The small chart: USD/TRY, no Range chips, centred on the Rate Date (±90 days).
      await expect(chart(page)).toHaveAttribute("data-pair", "USD/TRY");
      await expect(chart(page).locator("[data-chart-range]")).toHaveCount(0);
      await expect(page.locator("[data-chart-plot]")).toHaveAttribute("data-window-start", "2023-03-24");
      await expect(page.locator("[data-chart-plot]")).toHaveAttribute("data-window-end", "2023-09-20");
      await expect(page.locator("[data-chart-plot]")).toHaveAttribute("aria-label", c.chartName);
      await expect(page.locator("[data-chart-summary]")).toContainText(c.between);
      await expect(page.getByRole("link", { name: c.currency })).toHaveAttribute("href", `/${c.lang}/currency/usd/`);

      expect(await disclaimerIsLast(page)).toBe(true);
      await expectNoAxeViolations(page);
    });

    test(`/${c.lang}/events/${UNCLEAR}/: the cause-unclear sentence above the sources, no body, axe`, async ({ page }) => {
      await open(page, `/${c.lang}/events/${UNCLEAR}/`);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("[data-event-body]")).toHaveCount(0);
      const sentence = page.locator("[data-cause-unclear]");
      await expect(sentence).toHaveText(
        c.lang === "en"
          ? "The cause of this move is unclear. Here is what was happening at the time:"
          : "Bu hareketin nedeni belirsiz. O sırada yaşananlar şunlar:",
      );
      // Directly above the sources.
      expect(await sentence.evaluate((el) => el.nextElementSibling?.classList.contains("event-summary__sources"))).toBe(true);
      await expect(page.locator("[data-event-sources] > li").first()).toHaveAttribute("data-source-kind", "official");
      expect(await disclaimerIsLast(page)).toBe(true);
      await expectNoAxeViolations(page);
    });
  }

  test(`/en/events/${TR_ONLY}/: TR content, Translation notice, canonical to /tr/, no hreflang, EUR chart`, async ({ page }) => {
    await open(page, `/en/events/${TR_ONLY}/`);
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Test verisi: Euro karşısında bir hareket");
    await expect(page.locator("h1")).toHaveAttribute("lang", "tr");
    await expect(page.locator("[data-translation-notice]")).toContainText("Not yet available in English.");
    await expect(page.locator("[data-translation-notice] a")).toHaveAttribute("href", `/tr/events/${TR_ONLY}/`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE}/tr/events/${TR_ONLY}/`);
    await expect(page.locator('link[rel="alternate"][hreflang]')).toHaveCount(0);
    await expect(chart(page)).toHaveAttribute("data-pair", "EUR/TRY");
    await expect(page.getByRole("link", { name: "Full EUR/TRY history" })).toHaveAttribute("href", "/en/currency/eur/");
    expect(await disclaimerIsLast(page)).toBe(true);
    await expectNoAxeViolations(page);

    // The native TR page is indexable with hreflang tr only; the fallback stays out of the sitemap.
    await page.goto(fx(`/tr/events/${TR_ONLY}/`));
    await expect(page.locator("[data-translation-notice]")).toHaveCount(0);
    const hreflangs = await page.locator('link[rel="alternate"][hreflang]').evaluateAll((els) => els.map((el) => el.getAttribute("hreflang")));
    expect(hreflangs).toEqual(["tr", "x-default"]);
    const sitemap = await (await page.request.get(fx("/sitemap-0.xml"))).text();
    expect(sitemap).toContain(`<loc>${SITE}/tr/events/${TR_ONLY}/</loc>`);
    expect(sitemap).not.toContain(`/en/events/${TR_ONLY}/`);
    expect(sitemap).toContain(`<loc>${SITE}/en/events/${NORMAL}/</loc>`);
  });
});

test.describe("Share (fixture Events)", () => {
  const path = `/en/events/${NORMAL}/`;
  const url = `${FIXTURE_ORIGIN}${path}`;
  const button = (page: Page) => page.getByRole("button", { name: "Share" });

  test("Web Share present: called with the page title and the absolute Event URL", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __shared: unknown[] };
      w.__shared = [];
      Object.defineProperty(Navigator.prototype, "share", {
        configurable: true,
        value: async (data: unknown) => {
          w.__shared.push(data);
        },
      });
    });
    await page.goto(fx(path));
    await button(page).click();
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __shared: unknown[] }).__shared))
      .toEqual([{ title: "Fixture: the central bank raises its policy rate · Lira Lens", url }]);
    await expect(page.locator("[data-toast-message]")).toBeHidden();
    await expect(page.locator("[data-share-field]")).toBeHidden();
  });

  test("Web Share cancelled (AbortError): nothing happens", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, "share", {
        configurable: true,
        value: async () => {
          throw new DOMException("cancelled", "AbortError");
        },
      });
      Object.defineProperty(Navigator.prototype, "clipboard", {
        configurable: true,
        get: () => ({
          writeText: async () => {
            (window as unknown as { __copied: boolean }).__copied = true;
          },
        }),
      });
    });
    await page.goto(fx(path));
    await button(page).click();
    await expect(page.locator("[data-toast-message]")).toBeHidden();
    await expect(page.locator("[data-share-field]")).toBeHidden();
    expect(await page.evaluate(() => (window as unknown as { __copied?: boolean }).__copied)).toBeUndefined();
  });

  test("no Web Share: copies the URL and shows the Link copied Toast for about 4 s", async ({ page }) => {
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
    await page.goto(fx(path));
    await expect(button(page)).toBeVisible();
    await expect(button(page)).toHaveClass(/button-primary/);
    await button(page).click();
    const toast = page.getByRole("status").filter({ hasText: "Link copied" });
    await expect(toast).toBeVisible();
    await expect(page.locator("[data-toast]")).toHaveAttribute("role", "status");
    expect(await page.evaluate(() => (window as unknown as { __copied: string }).__copied)).toBe(url);
    await expect(page.locator("[data-share-field]")).toBeHidden();
    await expect(page.locator("[data-toast-message]")).toBeHidden({ timeout: 6_000 });
    await expectNoAxeViolations(page);
  });

  test("Turkish Toast text", async ({ page }) => {
    await page.addInitScript(() => {
      delete (Navigator.prototype as { share?: unknown }).share;
      Object.defineProperty(Navigator.prototype, "clipboard", { configurable: true, get: () => ({ writeText: async () => {} }) });
    });
    await page.goto(fx(`/tr/events/${NORMAL}/`));
    await page.getByRole("button", { name: "Paylaş" }).click();
    await expect(page.locator("[data-toast-message]")).toHaveText("Bağlantı kopyalandı");
  });

  test("clipboard blocked: a labelled read-only field with the URL, focused and selected", async ({ page }) => {
    await page.addInitScript(() => {
      delete (Navigator.prototype as { share?: unknown }).share;
      Object.defineProperty(Navigator.prototype, "clipboard", {
        configurable: true,
        get: () => ({ writeText: async () => Promise.reject(new DOMException("blocked", "NotAllowedError")) }),
      });
    });
    await page.goto(fx(path));
    await button(page).click();
    const field = page.getByRole("textbox", { name: "Link to this page" });
    await expect(field).toBeVisible();
    await expect(field).toHaveValue(url);
    await expect(field).toHaveAttribute("readonly", "");
    await expect(field).toBeFocused();
    expect(await field.evaluate((el: HTMLInputElement) => [el.selectionStart, el.selectionEnd])).toEqual([0, url.length]);
    await expect(page.locator("[data-toast-message]")).toBeHidden();
    await expectNoAxeViolations(page);
  });

  test("phone width: the Toast sits above the bottom Navigation bar, no sideways scroll", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 320, height: 640 } });
    const page = await context.newPage();
    await page.addInitScript(() => {
      delete (Navigator.prototype as { share?: unknown }).share;
      Object.defineProperty(Navigator.prototype, "clipboard", { configurable: true, get: () => ({ writeText: async () => {} }) });
    });
    await page.goto(fx(path));
    await page.getByRole("button", { name: "Share" }).click();
    const toast = page.locator("[data-toast-message]");
    await expect(toast).toBeVisible();
    const toastBox = (await toast.boundingBox())!;
    const navBox = (await page.locator(".nav-bar").boundingBox())!;
    expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(navBox.y);
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    await context.close();
  });
});

// The real build publishes no Event: every Event address is the localized not-found page (404).
test.describe("Event pages in the real build (wrangler dev)", () => {
  const CASES_404 = [
    { path: "/tr/events/does-not-exist/", title: "Sayfa bulunamadı · Lira Lens", lang: "tr" },
    { path: "/en/events/does-not-exist/", title: "Page not found · Lira Lens", lang: "en" },
  ] as const;
  for (const c of CASES_404) {
    test(`${c.path} → 404 with the ${c.lang} not-found page`, async ({ page }) => {
      const response = await page.goto(`${WRANGLER_ORIGIN}${c.path}`);
      expect(response?.status()).toBe(404);
      await expect(page).toHaveTitle(c.title);
      await expect(page.locator("html")).toHaveAttribute("lang", c.lang);
    });
  }
});
