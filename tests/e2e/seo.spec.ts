import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { siteConfig } from "../../site.config";
import { launchCurrencies } from "../../src/lib/currencies";
import { loadSiteData } from "../../src/lib/data/load";
import { readFileSync, readdirSync } from "node:fs";

/** The pairs the real build (data/) has Rates for; `{}` until the EVDS backfill lands. */
const REAL_LATEST = loadSiteData("data").latest;
/** The real Events whose EN text is published (both review flags true), read from the folders. */
const PUBLISHED_EVENT_IDS = readdirSync("src/content/events", { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .filter((id) => /^factChecked: true\nlanguageReviewed: true$/m.test(readFileSync(`src/content/events/${id}/en.md`, "utf8")));

/** The Learn Articles published on 2027-01-01 (official-vs-street-rates waits for its legal review). */
const PUBLISHED_ARTICLE_IDS = [
  "how-tcmb-rates-affect-the-lira",
  "lira-in-2018-and-2021",
  "what-is-inflation",
  "what-moves-a-currency",
  "why-cant-anyone-predict-the-dollar",
];

// Story 1.12: titles, canonical, hreflang and OG on every page; the sitemap and robots.txt; the
// localized not-found pages and, through `wrangler dev`, their HTTP 404 statuses.

const SITE = siteConfig.siteUrl;
/** The second Playwright webServer (playwright.config.ts): `wrangler dev` with not_found_handling. */
const WRANGLER_ORIGIN = "http://127.0.0.1:8788";

interface Expected {
  title: string;
  description: string;
  lang: string;
  /** `null` on noindex pages: no canonical, hreflang or og:url, and robots noindex. */
  canonical: string | null;
  hreflang: Record<string, string>;
  ogLocale: string;
  ogLocaleAlternates: string[];
}

const HREFLANG_HOMES = { tr: `${SITE}/tr/`, en: `${SITE}/en/`, ar: `${SITE}/ar/`, ru: `${SITE}/ru/`, "x-default": `${SITE}/` };
const ROOT_404_TITLE = "Sayfa bulunamadı / Page not found / الصفحة غير موجودة / Страница не найдена · Lira Lens";
const NF_TR = "Bu sayfa Lira Lens'te bulunamadı.";
const NF_EN = "This page was not found on Lira Lens.";

const PAGES: Record<string, Expected> = {
  "/": {
    title: "Lira Lens",
    description: "Lira Lens, Türk lirasının değerini resmî kurlarla, kaynağı ve tarihiyle gösterir. Bir dil seçin.",
    lang: "tr",
    canonical: `${SITE}/`,
    hreflang: HREFLANG_HOMES,
    ogLocale: "tr_TR",
    ogLocaleAlternates: ["en_GB", "ar_AR", "ru_RU"],
  },
  "/tr/": {
    title: "Liranın bugünü · Lira Lens",
    description: "Türk lirasının bugünkü değeri: resmî kurlar, her biri kaynağı ve tarihiyle.",
    lang: "tr",
    canonical: `${SITE}/tr/`,
    hreflang: HREFLANG_HOMES,
    ogLocale: "tr_TR",
    ogLocaleAlternates: ["en_GB", "ar_AR", "ru_RU"],
  },
  "/en/": {
    title: "The lira today · Lira Lens",
    description: "What the Turkish lira is worth today: official rates, each with its source and date.",
    lang: "en",
    canonical: `${SITE}/en/`,
    hreflang: HREFLANG_HOMES,
    ogLocale: "en_GB",
    ogLocaleAlternates: ["tr_TR", "ar_AR", "ru_RU"],
  },
  "/ar/": {
    title: "الليرة اليوم · Lira Lens",
    description: "قيمة الليرة التركية اليوم: أسعار رسمية، لكل منها مصدرها وتاريخها.",
    lang: "ar",
    canonical: `${SITE}/ar/`,
    hreflang: HREFLANG_HOMES,
    ogLocale: "ar_AR",
    ogLocaleAlternates: ["tr_TR", "en_GB", "ru_RU"],
  },
  "/ru/": {
    title: "Лира сегодня · Lira Lens",
    description: "Сколько стоит турецкая лира сегодня: официальные курсы, у каждого указаны источник и дата.",
    lang: "ru",
    canonical: `${SITE}/ru/`,
    hreflang: HREFLANG_HOMES,
    ogLocale: "ru_RU",
    ogLocaleAlternates: ["tr_TR", "en_GB", "ar_AR"],
  },
  "/404.html": {
    title: ROOT_404_TITLE,
    description: NF_TR,
    lang: "tr",
    canonical: null,
    hreflang: {},
    ogLocale: "tr_TR",
    ogLocaleAlternates: [],
  },
  "/tr/404.html": {
    title: "Sayfa bulunamadı · Lira Lens",
    description: NF_TR,
    lang: "tr",
    canonical: null,
    hreflang: {},
    ogLocale: "tr_TR",
    ogLocaleAlternates: [],
  },
  "/en/404.html": {
    title: "Page not found · Lira Lens",
    description: NF_EN,
    lang: "en",
    canonical: null,
    hreflang: {},
    ogLocale: "en_GB",
    ogLocaleAlternates: [],
  },
};

/** On `/`, block the redirect script so the page stays put. */
async function open(page: Page, path: string) {
  if (path === "/") await page.route("**/_astro/index.astro_astro_type_script_*.js", (route) => route.abort());
  return page.goto(path);
}

const meta = (page: Page, property: string) => page.locator(`head meta[property="${property}"]`);

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

for (const [path, want] of Object.entries(PAGES)) {
  test(`${path}: title, description, canonical, hreflang, robots and OG`, async ({ page }) => {
    await open(page, path);
    await expect(page).toHaveTitle(want.title);
    await expect(page.locator("head title")).toHaveCount(1);
    await expect(page.locator("html")).toHaveAttribute("lang", want.lang);
    await expect(page.locator('head meta[name="description"]')).toHaveAttribute("content", want.description);

    const canonical = page.locator('head link[rel="canonical"]');
    const alternates = await page
      .locator("head link[rel=alternate][hreflang]")
      .evaluateAll((els) => els.map((el) => [el.getAttribute("hreflang"), el.getAttribute("href")]));
    expect(Object.fromEntries(alternates)).toEqual(want.hreflang);
    if (want.canonical === null) {
      await expect(canonical).toHaveCount(0);
      await expect(page.locator('head meta[name="robots"]')).toHaveAttribute("content", "noindex");
      await expect(meta(page, "og:url")).toHaveCount(0);
    } else {
      await expect(canonical).toHaveAttribute("href", want.canonical);
      await expect(page.locator('head meta[name="robots"]')).toHaveCount(0);
      await expect(meta(page, "og:url")).toHaveAttribute("content", want.canonical);
    }

    await expect(meta(page, "og:type")).toHaveAttribute("content", "website");
    await expect(meta(page, "og:site_name")).toHaveAttribute("content", "Lira Lens");
    await expect(meta(page, "og:title")).toHaveAttribute("content", want.title);
    await expect(meta(page, "og:description")).toHaveAttribute("content", want.description);
    await expect(meta(page, "og:locale")).toHaveAttribute("content", want.ogLocale);
    const ogAlternates = await meta(page, "og:locale:alternate").evaluateAll((els) =>
      els.map((el) => el.getAttribute("content")),
    );
    expect(ogAlternates).toEqual(want.ogLocaleAlternates);
  });
}

test("the sitemap lists each language's Home, Currencies list, Turkish lira page, the Currency pages that have data, What's Ahead, Sources & Method, the Events list, every published Event and the Learn index and Articles", async ({ request }) => {
  const index = await request.get("/sitemap-index.xml");
  expect(index.status()).toBe(200);
  const sitemaps = [...(await index.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
  expect(sitemaps.length).toBeGreaterThan(0);
  const locs: string[] = [];
  for (const loc of sitemaps) {
    expect(loc.startsWith(`${SITE}/`)).toBe(true);
    const sitemap = await request.get(new URL(loc).pathname);
    expect(sitemap.status()).toBe(200);
    locs.push(...[...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!));
  }
  const expected = (["tr", "en", "ar", "ru"] as const).flatMap((lang) => [
    `${SITE}/${lang}/`,
    `${SITE}/${lang}/currencies/`,
    // The Turkish lira page (follow-up of 2026-12-08): indexable while the Basket has data, as in the real build.
    ...(Object.hasOwn(REAL_LATEST, "BASKET/TRY") ? [`${SITE}/${lang}/lira/`] : []),
    // A Currency page with no Rate yet is noindex and out of the sitemap (Story 1.13).
    ...launchCurrencies()
      .filter((c) => Object.hasOwn(REAL_LATEST, `${c.code}/TRY`))
      .map((c) => `${SITE}/${lang}/currency/${c.code.toLowerCase()}/`),
    // Published since the fact-check of 2026-12-08: What's Ahead, Sources & Method, the Events list and
    // every published Event (src/content/events with both TR/EN flags true).
    `${SITE}/${lang}/ahead/`,
    `${SITE}/${lang}/sources/`,
    `${SITE}/${lang}/events/`,
    ...PUBLISHED_EVENT_IDS.map((id) => `${SITE}/${lang}/events/${id}/`),
    `${SITE}/${lang}/learn/`,
    ...PUBLISHED_ARTICLE_IDS.map((id) => `${SITE}/${lang}/learn/${id}/`),
  ]);
  expect(locs.sort()).toEqual(expected.sort());
});

// Story 7.4: the not-an-official-translation line belongs to /ar/ and /ru/ pages only.
test("the real build has the not-an-official-translation line on ar/ru pages only", async ({ page }) => {
  for (const path of ["/", "/tr/", "/en/", "/ar/", "/ru/", "/en/currency/usd/", "/ar/currency/usd/", "/404.html", "/ru/404.html"]) {
    await page.goto(path);
    await expect(page.locator("[data-unofficial-translation]"), path).toHaveCount(/^\/(ar|ru)\//.test(path) ? 1 : 0);
    await expect(page.locator("[data-disclaimer]"), path).toHaveCount(1);
  }
});

test("robots.txt allows everything and names the sitemap", async ({ request }) => {
  const response = await request.get("/robots.txt");
  expect(response.status()).toBe(200);
  expect((await response.text()).trim().split("\n")).toEqual([
    "User-agent: *",
    "Allow: /",
    `Sitemap: ${SITE}/sitemap-index.xml`,
  ]);
});

const LOCALIZED_404 = [
  { path: "/tr/404.html", lang: "tr", h1: "Sayfa bulunamadı", body: "Bu sayfa yok ya da kaldırıldı.", home: "Ana sayfa", href: "/tr/", currencies: "Para birimleri" },
  { path: "/en/404.html", lang: "en", h1: "Page not found", body: "This page doesn't exist or was removed.", home: "Home", href: "/en/", currencies: "Currencies" },
  { path: "/ar/404.html", lang: "ar", h1: "الصفحة غير موجودة", body: "هذه الصفحة غير موجودة أو أُزيلت.", home: "الصفحة الرئيسية", href: "/ar/", currencies: "العملات" },
  { path: "/ru/404.html", lang: "ru", h1: "Страница не найдена", body: "Такой страницы нет, или она была удалена.", home: "Главная", href: "/ru/", currencies: "Валюты" },
] as const;

test.describe("not-found pages", () => {
  for (const nf of LOCALIZED_404) {
    test(`${nf.path}: h1, text, Home and Currencies links`, async ({ page }) => {
      await page.goto(nf.path);
      await expect(page.locator("html")).toHaveAttribute("lang", nf.lang);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(nf.h1);
      await expect(page.locator("main p").first()).toHaveText(nf.body);
      await expect(page.getByRole("main").getByRole("link", { name: nf.home, exact: true })).toHaveAttribute("href", nf.href);
      await expect(page.getByRole("main").getByRole("link", { name: nf.currencies, exact: true })).toHaveAttribute(
        "href",
        `${nf.href}currencies/`,
      );
      await expect(page.locator(".lang-notice")).toHaveCount(0);
    });
  }

  test("/404.html: Turkish h1 and text, the other languages’ text, then links to each Home and Currencies list", async ({ page }) => {
    await page.goto("/404.html");
    await expect(page.locator("html")).toHaveAttribute("lang", "tr");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sayfa bulunamadı");
    const paragraphs = page.locator("main > p");
    await expect(paragraphs).toHaveText(["Bu sayfa yok ya da kaldırıldı.", "This page doesn't exist or was removed.", "هذه الصفحة غير موجودة أو أُزيلت.", "Такой страницы нет, или она была удалена."]);
    await expect(paragraphs.nth(1)).toHaveAttribute("lang", "en");
    const links = page.locator("main a");
    await expect(links).toHaveCount(8);
    await expect(links).toHaveText(["Ana sayfa", "Home", "الصفحة الرئيسية", "Главная", "Para birimleri", "Currencies", "العملات", "Валюты"]);
    const expected = [
      ["/tr/", "tr"],
      ["/en/", "en"],
      ["/ar/", "ar"],
      ["/ru/", "ru"],
      ["/tr/currencies/", "tr"],
      ["/en/currencies/", "en"],
      ["/ar/currencies/", "ar"],
      ["/ru/currencies/", "ru"],
    ] as const;
    for (const [i, [href, code]] of expected.entries()) {
      await expect(links.nth(i)).toHaveAttribute("href", href);
      await expect(links.nth(i)).toHaveAttribute("hreflang", code);
      await expect(links.nth(i)).toHaveAttribute("lang", code);
    }
  });

  for (const path of ["/404.html", "/tr/404.html", "/en/404.html", "/ar/404.html", "/ru/404.html"]) {
    for (const scheme of ["light", "dark"] as const) {
      test(`${path} has no WCAG 2.1 A/AA violations in ${scheme} mode`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(path);
        await expectNoAxeViolations(page);
      });
    }

    test(`${path} has no sideways scroll at 320px`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(path);
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    });
  }
});

// Cloudflare's `not_found_handling: "404-page"` (wrangler.jsonc) serves the nearest ancestor
// 404.html with status 404. `wrangler dev` applies it locally; astro preview does not.
test.describe("HTTP 404 through wrangler dev", () => {
  const CASES = [
    { path: "/tr/foo/", title: "Sayfa bulunamadı · Lira Lens", lang: "tr" },
    { path: "/en/foo/", title: "Page not found · Lira Lens", lang: "en" },
    { path: "/ar/foo/", title: "الصفحة غير موجودة · Lira Lens", lang: "ar" },
    { path: "/ru/foo/", title: "Страница не найдена · Lira Lens", lang: "ru" },
    { path: "/foo", title: ROOT_404_TITLE, lang: "tr" },
  ] as const;

  for (const c of CASES) {
    test(`${c.path} → 404 with the ${c.lang === "tr" && c.title.includes("/") ? "root" : c.lang} not-found page`, async ({ page }) => {
      const response = await page.goto(`${WRANGLER_ORIGIN}${c.path}`);
      expect(response?.status()).toBe(404);
      await expect(page).toHaveTitle(c.title);
      await expect(page.locator("html")).toHaveAttribute("lang", c.lang);
    });
  }

  test("a real page is still 200", async ({ page }) => {
    const response = await page.goto(`${WRANGLER_ORIGIN}/en/`);
    expect(response?.status()).toBe(200);
  });
});
