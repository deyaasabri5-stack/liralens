import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { siteConfig } from "../../site.config";

// Story 6.2: the Learn index and its entry points (nav Learn item, Home Learn link). The fixture build
// (tests/fixtures/site-learn/learn, LL_LEARN_DIR in playwright.config.ts) lists eight Articles: the
// reviewed copies of the six real ones (Stories 6.3, 6.6, 6.7 and 6.8, orders 1–6), then two synthetic ones; the real build has none, so its index shows the empty state and neither the nav
// nor Home links to it. The empty state's Sources & Method link appears only while that page is built.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
/** The public origin the build writes into canonical and hreflang links (site.config.ts). */
const SITE = siteConfig.siteUrl;

const REAL = [
  "what-moves-a-currency",
  "why-cant-anyone-predict-the-dollar",
  "what-is-inflation",
  "how-tcmb-rates-affect-the-lira",
  "lira-in-2018-and-2021",
  "official-vs-street-rates",
];
const BOTH = "fixture-both-languages";
const EN_ONLY = "fixture-english-only";
const UNPUBLISHED = ["fixture-unpublished", "fixture-legal-pending"];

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

const CASES = [
  {
    lang: "en",
    h1: "Learn",
    nav: "Main",
    tab: "Learn",
    home: "Learn: short, sourced explainers",
    titles: [
      "What moves a currency?",
      "Why can't anyone predict the dollar?",
      "What is inflation and why is Türkiye's so high?",
      "How do TCMB interest rates affect the lira?",
      "What happened to the lira in 2018 and 2021?",
      "Official vs street exchange rates: what's the difference?",
      "Fixture: what moves a currency",
      "Fixture: an English-only article",
    ],
    fallbackTag: null,
  },
  {
    lang: "tr",
    h1: "Öğren",
    nav: "Ana menü",
    tab: "Öğren",
    home: "Öğren: kısa, kaynaklı açıklamalar",
    titles: [
      "Bir para birimini ne hareket ettirir?",
      "Neden kimse doları tahmin edemiyor?",
      "Enflasyon nedir ve Türkiye'de neden bu kadar yüksek?",
      "TCMB faizleri lirayı nasıl etkiler?",
      "2018 ve 2021'de liraya ne oldu?",
      "Resmî kur ve sokak kuru: fark nedir?",
      "Test verisi: Bir para birimini ne etkiler",
      "Fixture: an English-only article",
    ],
    fallbackTag: "In English",
  },
] as const;

const cards = (page: Page) => page.locator("a.learn-card");

test.describe("Learn index (fixture build)", () => {
  for (const c of CASES) {
    const path = `/${c.lang}/learn/`;

    test(`${path}: title, h1, cards in order with hrefs, h2 titles and chevrons; unpublished not listed`, async ({ page }) => {
      await page.goto(fx(path));
      await expect(page).toHaveTitle(`${c.h1} · Lira Lens`);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.h1);
      await expect(page.locator("[data-learn-empty]")).toHaveCount(0);
      await expect(cards(page)).toHaveCount(8);
      expect(await cards(page).evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual([
        ...REAL.map((id) => `/${c.lang}/learn/${id}/`),
        `/${c.lang}/learn/${BOTH}/`,
        `/${c.lang}/learn/${EN_ONLY}/`,
      ]);
      await expect(page.locator("a.learn-card h2")).toHaveText([...c.titles]);
      for (const card of await cards(page).all()) {
        await expect(card.locator("svg.icon--chevron")).toHaveAttribute("aria-hidden", "true");
        expect((await card.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }
      for (const id of UNPUBLISHED) await expect(page.locator(`a[href*="/learn/${id}/"]`)).toHaveCount(0);
    });

    test(`${path}: the fallback tag only on the fallback Article, with the shown language`, async ({ page }) => {
      await page.goto(fx(path));
      const tags = page.locator("[data-learn-lang-tag]");
      if (c.fallbackTag === null) {
        await expect(tags).toHaveCount(0);
        return;
      }
      await expect(tags).toHaveCount(1);
      const card = page.locator(`[data-learn-card="${EN_ONLY}"]`);
      await expect(card.locator("[data-learn-lang-tag]")).toHaveText(c.fallbackTag);
      await expect(card.locator("[data-learn-lang-tag]")).toHaveAttribute("lang", "en");
      await expect(card.locator("h2")).toHaveAttribute("lang", "en");
      await expect(card.locator(".learn-card__description")).toHaveAttribute("lang", "en");
      expect(await page.locator(`[data-learn-card="${BOTH}"] h2`).getAttribute("lang")).toBeNull();
    });

    for (const width of [375, 1280]) {
      test(`${path}: the nav Learn item is current on the index and on an Article at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        for (const at of [path, `/${c.lang}/learn/${BOTH}/`]) {
          await page.goto(fx(at));
          const nav = page.getByRole("navigation", { name: c.nav });
          const tab = nav.getByRole("link", { name: c.tab, exact: true });
          await expect(tab).toHaveAttribute("aria-current", "page");
          await expect(tab).toHaveAttribute("href", path);
          await expect(nav.locator("[aria-current]")).toHaveCount(1);
        }
        // On Home the tab is there, last, and not current.
        await page.goto(fx(`/${c.lang}/`));
        const nav = page.getByRole("navigation", { name: c.nav });
        expect((await nav.locator(".nav-bar__label").allTextContents()).at(-1)).toBe(c.tab);
        expect(await nav.getByRole("link", { name: c.tab, exact: true }).getAttribute("aria-current")).toBeNull();
      });
    }

    test(`/${c.lang}/: the Home Learn link opens the index`, async ({ page }) => {
      await page.goto(fx(`/${c.lang}/`));
      const link = page.locator('[data-home-links] a[data-home-link="learn"]');
      await expect(link).toHaveCount(1);
      await expect(link).toHaveText(c.home);
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await link.click();
      await expect(page).toHaveURL(fx(path));
    });
  }

  test("the index is in the sitemap in both languages", async ({ request }) => {
    const sitemap = await (await request.get(fx("/sitemap-0.xml"))).text();
    expect(sitemap).toContain(`<loc>${SITE}/en/learn/</loc>`);
    expect(sitemap).toContain(`<loc>${SITE}/tr/learn/</loc>`);
  });

  test("Tab moves through the cards in visual order, each with a visible focus ring", async ({ page }) => {
    await page.goto(fx("/en/learn/"));
    // A first Tab puts the page in keyboard mode, then focus jumps to the heading area.
    await page.keyboard.press("Tab");
    await page.locator("h1").evaluate((h) => {
      h.setAttribute("tabindex", "-1");
      (h as HTMLElement).focus();
    });
    const order = [...REAL, BOTH, EN_ONLY];
    const tops: number[] = [];
    for (let i = 0; i < order.length; i++) {
      await page.keyboard.press("Tab");
      const focused = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement;
        const s = getComputedStyle(el);
        return {
          isCard: el.classList.contains("learn-card"),
          href: el.getAttribute("href"),
          top: el.getBoundingClientRect().top + window.scrollY,
          style: s.outlineStyle,
          width: parseFloat(s.outlineWidth),
        };
      });
      expect(focused.isCard).toBe(true);
      expect(focused.style).not.toBe("none");
      expect(focused.width).toBeGreaterThan(0);
      expect(focused.href).toBe(`/en/learn/${order[i]}/`);
      if (i > 0) expect(focused.top).toBeGreaterThan(tops[i - 1]!);
      tops.push(focused.top);
    }
  });

  for (const scheme of ["light", "dark"] as const) {
    for (const width of [320, 1280]) {
      test(`/tr/learn/: no WCAG 2.1 A/AA violations at ${width}px in ${scheme} mode`, async ({ page }) => {
        await page.setViewportSize({ width, height: width === 320 ? 640 : 800 });
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(fx("/tr/learn/"));
        await expectNoAxeViolations(page);
      });
    }
  }

  test("no sideways scroll at 320px", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    for (const lang of ["tr", "en"]) {
      await page.goto(fx(`/${lang}/learn/`));
      await noSidewaysScroll(page);
    }
  });
});

test.describe("Learn index (real build)", () => {
  for (const lang of ["tr", "en"] as const) {
    test(`/${lang}/learn/: the empty state (noindex); no nav Learn item and no Home Learn link`, async ({ page, request }) => {
      const res = await page.goto(`/${lang}/learn/`);
      expect(res!.status()).toBe(200);
      await expect(page.locator("[data-learn-empty]")).toBeVisible();
      await expect(page.locator("[data-learn-empty] p")).toHaveText(lang === "en" ? "Articles are on the way." : "Yazılar hazırlanıyor.");
      await expect(page.locator('[data-learn-empty-link="home"]')).toHaveAttribute("href", `/${lang}/`);
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /^noindex/);
      // Sources & Method is linked exactly while that page is built (never a dead link).
      const sources = page.locator('[data-learn-empty-link="sources"]');
      const sourcesBuilt = (await request.get(`/${lang}/sources/`)).status() === 200;
      await expect(sources).toHaveCount(sourcesBuilt ? 1 : 0);
      if (sourcesBuilt) await expect(sources).toHaveAttribute("href", `/${lang}/sources/`);
      await expect(page.locator("a.learn-card")).toHaveCount(0);
      await expect(page.locator(`nav a[href="/${lang}/learn/"]`)).toHaveCount(0);
      await page.goto(`/${lang}/`);
      await expect(page.locator(`a[href^="/${lang}/learn/"]`)).toHaveCount(0);
    });
  }

  for (const scheme of ["light", "dark"] as const) {
    test(`/en/learn/ empty state: no WCAG 2.1 A/AA violations at 320px in ${scheme} mode`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/en/learn/");
      await expectNoAxeViolations(page);
      await noSidewaysScroll(page);
    });
  }
});
