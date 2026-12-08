import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { siteConfig } from "../../site.config";

// Story 6.3 (and 6.6, 6.7, 6.8): the six real Learn Articles, through their reviewed copies in the fixture build
// (tests/fixtures/site-learn/learn, kept identical to src/content/learn by
// tests/unit/learn-articles.test.ts). The real build publishes neither (learn-index.spec.ts checks its
// empty Learn index). The fixture build has the Outlook pages (LL_FIXED_DIR) and Sources & Method
// (LL_PAGES_DIR), so the prediction Article's `#page-` links resolve to them. Story 6.6: the
// inflation and interest-rate Articles chart tests/fixtures/site-data/series (LL_DATA_DIR), and the
// fixture build has a What's Ahead page (LL_UPCOMING_DIR), so the rate Article's Ahead link resolves.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

const REAL = [
  "what-moves-a-currency",
  "why-cant-anyone-predict-the-dollar",
  "what-is-inflation",
  "how-tcmb-rates-affect-the-lira",
  "lira-in-2018-and-2021",
  "official-vs-street-rates",
];
const PREDICT = "why-cant-anyone-predict-the-dollar";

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
    title: "Why can't anyone predict the dollar?",
    sentence: "Nobody can reliably predict exchange rates.",
    outlook: "USD/TRY Outlook",
    sources: "Sources & Method",
    newTab: " (opens in a new tab)",
  },
  {
    lang: "tr",
    title: "Neden kimse doları tahmin edemiyor?",
    sentence: "Kimse döviz kurlarını güvenilir biçimde tahmin edemez.",
    outlook: "USD/TRY Görünümü",
    sources: "Kaynaklar ve Yöntem",
    newTab: " (yeni sekmede açılır)",
  },
] as const;

test.describe("The real Learn Articles (fixture build, reviewed copies)", () => {
  for (const c of CASES) {
    test(`/${c.lang}/learn/: the six real Articles come first, in order 1–6`, async ({ page }) => {
      await page.goto(fx(`/${c.lang}/learn/`));
      const hrefs = await page.locator("a.learn-card").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
      expect(hrefs.slice(0, 6)).toEqual(REAL.map((id) => `/${c.lang}/learn/${id}/`));
    });

    const path = `/${c.lang}/learn/${PREDICT}/`;

    test(`${path}: one h1, the "nobody can predict" sentence, same-tab site links, external citations`, async ({ page, request }) => {
      await page.goto(fx(path));
      await expect(page).toHaveTitle(`${c.title} · Lira Lens`);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.title);
      await expect(page.locator("[data-translation-notice]")).toHaveCount(0);
      const body = page.locator("[data-learn-body]");
      await expect(body.getByText(c.sentence, { exact: true })).toHaveCount(1);

      // Site links: through routes.ts, same tab, no ↗, and the target page exists.
      const outlook = body.getByRole("link", { name: c.outlook, exact: true });
      const sources = body.getByRole("link", { name: c.sources, exact: true });
      await expect(outlook).toHaveAttribute("href", `/${c.lang}/outlook/usd/`);
      await expect(sources).toHaveAttribute("href", `/${c.lang}/sources/`);
      for (const link of [outlook, sources]) {
        expect(await link.getAttribute("target")).toBeNull();
        await expect(link.locator(".cite__mark")).toHaveCount(0);
        expect((await request.get(fx((await link.getAttribute("href"))!))).status()).toBe(200);
      }
      await expect(body.locator('a[href^="#"]')).toHaveCount(0);

      // Citations: external, new tab, ↗ hidden from AT plus the visually hidden text.
      const cites = body.locator("a.cite");
      expect(await cites.count()).toBeGreaterThan(0);
      for (const cite of await cites.all()) {
        await expect(cite).toHaveAttribute("href", /^https:\/\//);
        await expect(cite).toHaveAttribute("target", "_blank");
        await expect(cite).toHaveAttribute("rel", "noopener noreferrer");
        await expect(cite.locator(".cite__mark")).toHaveText("↗");
        await expect(cite.locator(".cite__mark")).toHaveAttribute("aria-hidden", "true");
        await expect(cite.locator(".visually-hidden")).toHaveText(c.newTab);
      }
    });

    for (const scheme of ["light", "dark"] as const) {
      for (const v of [
        { name: "320px", width: 320, height: 640 },
        { name: "desktop", width: 1280, height: 800 },
      ]) {
        test(`${path}: axe clean at ${v.name} in ${scheme} mode`, async ({ page }) => {
          await page.setViewportSize({ width: v.width, height: v.height });
          await page.emulateMedia({ colorScheme: scheme });
          await page.goto(fx(path));
          await expectNoAxeViolations(page);
          if (v.width === 320) await noSidewaysScroll(page);
        });
      }
    }
  }
});

// Story 6.6: the inflation and interest-rate Articles with their official charts.
const INFLATION = "what-is-inflation";
const RATES = "how-tcmb-rates-affect-the-lira";

const CHART_CASES = [
  {
    lang: "en",
    inflationTitle: "What is inflation and why is Türkiye's so high?",
    ratesTitle: "How do TCMB interest rates affect the lira?",
    events: "Past TCMB rate decisions",
    // Markdown smart quotes render the apostrophe as ’.
    ahead: "What’s Ahead",
    cpiCaption: /^TÜİK via TCMB EVDS · /,
  },
  {
    lang: "tr",
    inflationTitle: "Enflasyon nedir ve Türkiye'de neden bu kadar yüksek?",
    ratesTitle: "TCMB faizleri lirayı nasıl etkiler?",
    events: "Geçmiş TCMB faiz kararları",
    ahead: "Yaklaşan tarihler",
    cpiCaption: /^TÜİK \(TCMB EVDS üzerinden\) · /,
  },
] as const;

const charts = (page: Page) => page.locator("[data-series-chart]");

/** Scrolls to each chart in turn and waits until it is drawn. */
async function expectChartsDrawn(page: Page): Promise<void> {
  expect(await charts(page).count()).toBeGreaterThan(0);
  for (const chart of await charts(page).all()) {
    await chart.scrollIntoViewIfNeeded();
    await expect(chart).toHaveAttribute("data-series-state", "drawn");
    await expect(chart).not.toHaveAttribute("aria-busy", /.*/);
  }
}

test.describe("The inflation and interest-rate Articles (fixture build, reviewed copies)", () => {
  for (const c of CHART_CASES) {
    const inflationPath = `/${c.lang}/learn/${INFLATION}/`;
    const ratesPath = `/${c.lang}/learn/${RATES}/`;

    test(`${inflationPath}: one h1, one drawn CPI chart credited to TÜİK`, async ({ page }) => {
      await page.goto(fx(inflationPath));
      await expect(page).toHaveTitle(`${c.inflationTitle} · Lira Lens`);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.inflationTitle);
      await expect(charts(page)).toHaveCount(1);
      await expect(charts(page).first()).toHaveAttribute("data-series", "cpi-yoy");
      await expectChartsDrawn(page);
      await expect(charts(page).first().locator("[data-series-caption]")).toHaveText(c.cpiCaption);
    });

    test(`${ratesPath}: two drawn charts (policy rate first), same-tab Events and Ahead links`, async ({ page, request }) => {
      await page.goto(fx(ratesPath));
      await expect(page).toHaveTitle(`${c.ratesTitle} · Lira Lens`);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.ratesTitle);
      await expect(charts(page)).toHaveCount(2);
      await expect(charts(page).first()).toHaveAttribute("data-series", "policy-rate");
      await expectChartsDrawn(page);
      await expect(charts(page).first().locator("[data-series-caption]")).toHaveText(/^TCMB EVDS · /);
      await expect(charts(page).nth(1)).toHaveAttribute("data-series", "cpi-yoy");
      await expect(charts(page).nth(1).locator("[data-series-caption]")).toHaveText(c.cpiCaption);

      const body = page.locator("[data-learn-body]");
      const events = body.getByRole("link", { name: c.events, exact: true });
      const ahead = body.getByRole("link", { name: c.ahead, exact: true });
      // What routes.ts eventsPath(lang, {type: "tcmb-decision"}) and aheadPath(lang) return (routes.ts
      // cannot be imported here: it loads JSON without an import attribute; routes.test.ts pins both).
      await expect(events).toHaveAttribute("href", `/${c.lang}/events/?type=tcmb-decision`);
      await expect(ahead).toHaveAttribute("href", `/${c.lang}/ahead/`);
      for (const link of [events, ahead]) {
        expect(await link.getAttribute("target")).toBeNull();
        await expect(link.locator(".cite__mark")).toHaveCount(0);
        expect((await request.get(fx((await link.getAttribute("href"))!))).status()).toBe(200);
      }
      await expect(body.locator('a[href^="#"]')).toHaveCount(0);
    });

    for (const path of [inflationPath, ratesPath]) {
      for (const scheme of ["light", "dark"] as const) {
        for (const v of [
          { name: "320px", width: 320, height: 640 },
          { name: "desktop", width: 1280, height: 800 },
        ]) {
          test(`${path}: axe clean with the charts drawn at ${v.name} in ${scheme} mode`, async ({ page }) => {
            await page.setViewportSize({ width: v.width, height: v.height });
            await page.emulateMedia({ colorScheme: scheme });
            await page.goto(fx(path));
            await expectChartsDrawn(page);
            await expectNoAxeViolations(page);
            if (v.width === 320) await noSidewaysScroll(page);
          });
        }
      }
    }
  }
});

// Story 6.7: the 2018 and 2021 Article. Its reviewed copy links fixture Events in place of the
// (unreviewed) real ones (tests/unit/learn-articles.test.ts EVENT_MAP); 2022-03-fixture-euro-move is
// published in TR only, so the EN page links its EN address, which shows the TR text with the notice.
const LIRA = "lira-in-2018-and-2021";

const LIRA_CASES = [
  {
    lang: "en",
    title: "What happened to the lira in 2018 and 2021?",
    events: [
      ["the August 2018 episode", "2022-03-fixture-euro-move"],
      ["the September 2018 rate decision", "2023-06-fixture-rate-decision"],
      ["the November 2021 rate cut", "2025-03-fixture-rate-decision"],
      ["the December 2021 deposit scheme", "2025-03-fixture-other"],
    ],
    usd: "USD/TRY page",
  },
  {
    lang: "tr",
    title: "2018 ve 2021'de liraya ne oldu?",
    events: [
      ["Ağustos 2018 dönemi", "2022-03-fixture-euro-move"],
      ["Eylül 2018 faiz kararı", "2023-06-fixture-rate-decision"],
      ["Kasım 2021 faiz indirimi", "2025-03-fixture-rate-decision"],
      ["Aralık 2021 mevduat düzenlemesi", "2025-03-fixture-other"],
    ],
    usd: "USD/TRY sayfasında",
  },
] as const;

test.describe("The 2018 and 2021 Article (fixture build, reviewed copy)", () => {
  for (const c of LIRA_CASES) {
    const path = `/${c.lang}/learn/${LIRA}/`;

    test(`${path}: one h1, no chart, four same-tab Event links and the USD/TRY Currency link`, async ({ page, request }) => {
      await page.goto(fx(path));
      await expect(page).toHaveTitle(`${c.title} · Lira Lens`);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.title);
      await expect(page.locator("[data-translation-notice]")).toHaveCount(0);
      await expect(charts(page)).toHaveCount(0);

      const body = page.locator("[data-learn-body]");
      // What routes.ts eventPath(lang, id) and currencyPath(lang, "USD") return (routes.test.ts pins both).
      await expect(body.locator('a[href*="/events/"]')).toHaveCount(4);
      const links = [];
      for (const [name, id] of c.events) {
        const link = body.getByRole("link", { name, exact: true });
        await expect(link).toHaveAttribute("href", `/${c.lang}/events/${id}/`);
        links.push(link);
      }
      const usd = body.getByRole("link", { name: c.usd, exact: true });
      await expect(usd).toHaveAttribute("href", `/${c.lang}/currency/usd/`);
      links.push(usd);
      for (const link of links) {
        expect(await link.getAttribute("target")).toBeNull();
        await expect(link.locator(".cite__mark")).toHaveCount(0);
        expect((await request.get(fx((await link.getAttribute("href"))!))).status()).toBe(200);
      }
      await expect(body.locator('a[href^="#"]')).toHaveCount(0);
    });

    for (const scheme of ["light", "dark"] as const) {
      for (const v of [
        { name: "320px", width: 320, height: 640 },
        { name: "desktop", width: 1280, height: 800 },
      ]) {
        test(`${path}: axe clean at ${v.name} in ${scheme} mode`, async ({ page }) => {
          await page.setViewportSize({ width: v.width, height: v.height });
          await page.emulateMedia({ colorScheme: scheme });
          await page.goto(fx(path));
          await expectNoAxeViolations(page);
          if (v.width === 320) await noSidewaysScroll(page);
        });
      }
    }
  }
});

// Story 6.8: the street-rates Article. It requires a legal review; its copy in the fixture build adds
// `legalReviewed: true` (tests/unit/learn-articles.test.ts), so the legal-reviewed path is built there.
// The real Article (no legalReviewed) has no page; the synthetic legal-pending fixture stays a 404.
const STREET = "official-vs-street-rates";
const LEGAL_PENDING = "fixture-legal-pending";
/** `wrangler dev` serving the real dist/ (playwright.config.ts WRANGLER_PORT). */
const WRANGLER_ORIGIN = "http://127.0.0.1:8788";
/** The public origin the build writes into canonical and hreflang links (site.config.ts). */
const SITE = siteConfig.siteUrl;

const STREET_CASES = [
  { lang: "en", title: "Official vs street exchange rates: what's the difference?", sentence: "Nobody can reliably predict exchange rates, official or street." },
  { lang: "tr", title: "Resmî kur ve sokak kuru: fark nedir?", sentence: "Hiç kimse döviz kurlarını, resmî ya da sokak kuru olsun, güvenilir biçimde tahmin edemez." },
] as const;

test.describe("The street-rates Article (fixture build, legally reviewed copy)", () => {
  for (const c of STREET_CASES) {
    const path = `/${c.lang}/learn/${STREET}/`;

    test(`${path}: one h1, no chart, no premium list, external citations; listed 6th, after the five`, async ({ page }) => {
      await page.goto(fx(path));
      await expect(page).toHaveTitle(`${c.title} · Lira Lens`);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(c.title);
      await expect(page.locator("[data-translation-notice]")).toHaveCount(0);
      await expect(charts(page)).toHaveCount(0);
      // The Article declares no streetPremiums: no "Street-rate premiums" list.
      await expect(page.locator("[data-learn-premiums]")).toHaveCount(0);
      const body = page.locator("[data-learn-body]");
      await expect(body).toContainText(c.sentence);
      await expect(body.locator('a[href^="#"]')).toHaveCount(0);
      const cites = body.locator("a.cite");
      expect(await cites.count()).toBeGreaterThan(0);
      for (const cite of await cites.all()) {
        await expect(cite).toHaveAttribute("href", /^https:\/\//);
        await expect(cite).toHaveAttribute("target", "_blank");
      }

      await page.goto(fx(`/${c.lang}/learn/`));
      const hrefs = await page.locator("a.learn-card").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
      expect(hrefs.indexOf(path)).toBe(5);
      expect(hrefs.slice(0, 5)).toEqual(REAL.slice(0, 5).map((id) => `/${c.lang}/learn/${id}/`));
    });

    for (const scheme of ["light", "dark"] as const) {
      for (const v of [
        { name: "320px", width: 320, height: 640 },
        { name: "desktop", width: 1280, height: 800 },
      ]) {
        test(`${path}: axe clean at ${v.name} in ${scheme} mode`, async ({ page }) => {
          await page.setViewportSize({ width: v.width, height: v.height });
          await page.emulateMedia({ colorScheme: scheme });
          await page.goto(fx(path));
          await expectNoAxeViolations(page);
          await noSidewaysScroll(page);
        });
      }
    }
  }

  test("the reviewed Article is in the sitemap; the legal-pending fixture is a 404, not listed and not in the sitemap", async ({ page, request }) => {
    const sitemap = await (await request.get(fx("/sitemap-0.xml"))).text();
    for (const lang of ["tr", "en"]) {
      expect(sitemap).toContain(`<loc>${SITE}/${lang}/learn/${STREET}/</loc>`);
      expect((await request.get(fx(`/${lang}/learn/${LEGAL_PENDING}/`))).status()).toBe(404);
      await page.goto(fx(`/${lang}/learn/`));
      await expect(page.locator(`a[href*="/learn/${LEGAL_PENDING}/"]`)).toHaveCount(0);
    }
    expect(sitemap).not.toContain(`/learn/${LEGAL_PENDING}/`);
  });
});

test.describe("The street-rates Article (real build)", () => {
  test("the real Article is not legally reviewed: no page (404) in either language, not in the sitemap", async ({ request }) => {
    for (const lang of ["tr", "en"]) {
      expect((await request.get(`${WRANGLER_ORIGIN}/${lang}/learn/${STREET}/`)).status(), lang).toBe(404);
    }
    const sitemap = await request.get(`${WRANGLER_ORIGIN}/sitemap-0.xml`);
    expect(sitemap.status()).toBe(200);
    expect(await sitemap.text()).not.toContain(`/learn/${STREET}/`);
  });
});
