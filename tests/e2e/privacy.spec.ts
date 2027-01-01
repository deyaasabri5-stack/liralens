import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { LOCALE_CODES, siteConfig } from "../../site.config";
import { PREF_KEYS } from "../../src/lib/prefs";
import { PROCESSORS } from "../../src/lib/processors";
import { TEMPLATES } from "./a11y-helpers";
import { addStyles } from "./add-styles";

// Story 3.2: the Privacy page, its footer link, and the no-cookie / no-third-party promise. The page
// is built only in the fixture build (tests/fixtures/site-pages/privacy: legal-reviewed, TR
// published, EN not language-reviewed, so /en/privacy/ is the translation fallback). In the real
// build the agent-written drafts are unpublished.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
/** The public origin the build writes into canonical and hreflang links (site.config.ts). */
const SITE = siteConfig.siteUrl;
const CONTACT = siteConfig.contact;

const CASES = [
  {
    lang: "tr",
    h1: "Gizlilik ve Aydınlatma Metni",
    title: "Gizlilik · Lira Lens",
    footerSources: "Kaynaklar ve yöntem",
    footerAbout: "Hakkımızda ve iletişim",
    footerPrivacy: "Gizlilik",
    footerTerms: "Kullanım koşulları",
    newTab: "yeni sekmede açılır",
    fallback: false,
  },
  {
    lang: "en",
    h1: "Privacy",
    title: "Privacy · Lira Lens",
    footerSources: "Sources & Method",
    footerAbout: "About & contact",
    footerPrivacy: "Privacy",
    footerTerms: "Terms of use",
    newTab: "opens in a new tab",
    fallback: true,
  },
] as const;

/** The TR body text, shown on both pages (EN falls back to it). */
const TR_LEAD = "6698 sayılı Kişisel Verilerin Korunması Kanunu";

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

for (const c of CASES) {
  test.describe(`/${c.lang}/privacy/ (fixture build)`, () => {
    const path = `/${c.lang}/privacy/`;

    test("has one h1, its title, landmarks and the TR body; canonical and hreflang point to /tr/privacy/ only", async ({ page }) => {
      await page.goto(fx(path));
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("h1")).toHaveText(c.h1);
      await expect(page).toHaveTitle(c.title);
      await expect(page.locator("html")).toHaveAttribute("lang", c.lang);
      await expect(page.getByRole("main")).toHaveCount(1);
      await expect(page.getByRole("contentinfo")).toHaveCount(1);
      const body = page.locator("[data-privacy] .content-page__body");
      await expect(body).toContainText(TR_LEAD);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE}/tr/privacy/`);
      const hreflang = await page
        .locator('link[rel="alternate"][hreflang]')
        .evaluateAll((els) => els.map((el) => `${el.getAttribute("hreflang")} ${el.getAttribute("href")}`));
      if (c.fallback) {
        // The fallback page: the Translation notice, the body marked lang="tr", no hreflang.
        await expect(page.locator("[data-translation-notice]")).toHaveCount(1);
        await expect(page.locator("[data-translation-notice]")).toHaveAttribute("role", "status");
        await expect(body).toHaveAttribute("lang", "tr");
        expect(hreflang).toEqual([]);
      } else {
        await expect(page.locator("[data-translation-notice]")).toHaveCount(0);
        // Story 7.7: the fixture build also publishes Privacy natively in Arabic.
        expect(hreflang).toEqual([`tr ${SITE}/tr/privacy/`, `ar ${SITE}/ar/privacy/`, `x-default ${SITE}/`]);
      }
    });

    test("#controller shows the site.config.ts contact details", async ({ page }) => {
      await page.goto(fx(`${path}#controller`));
      const section = page.locator("section#controller");
      await expect(section).toBeVisible();
      for (const value of [CONTACT.name, CONTACT.residence, CONTACT.phone, CONTACT.hosting.name, CONTACT.hosting.address]) {
        await expect(section).toContainText(value);
      }
      await expect(section.getByRole("link", { name: CONTACT.email })).toHaveAttribute("href", `mailto:${CONTACT.email}`);
    });

    test("#device-storage lists every PREF_KEYS key", async ({ page }) => {
      await page.goto(fx(path));
      const keys = await page.locator("section#device-storage code").allTextContents();
      expect(keys).toEqual(Object.values(PREF_KEYS));
    });

    test("#processors links each policy in a new tab, with the icon and the hidden 'opens in a new tab'", async ({ page }) => {
      await page.goto(fx(path));
      const links = page.locator("section#processors a[data-processor-policy]");
      await expect(links).toHaveCount(PROCESSORS.length);
      for (const [i, p] of PROCESSORS.entries()) {
        const link = links.nth(i);
        await expect(link).toHaveAttribute("href", p.policyUrl);
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link).toHaveAttribute("rel", "noopener noreferrer");
        await expect(link.locator("svg.icon--external")).toHaveCount(1);
        await expect(link.locator(".visually-hidden")).toHaveText(` (${c.newTab})`);
        const box = (await link.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
    });

    test("the footer links Privacy right after About & contact, and the Disclaimer stays last", async ({ page }) => {
      await page.goto(fx(path));
      const links = page.getByRole("contentinfo").locator("[data-footer-link]");
      // Sources & Method (Story 3.4) comes first and Terms (Story 3.3) follows Privacy: both are
      // published in the fixture build too.
      await expect(links).toHaveText([c.footerSources, c.footerAbout, c.footerPrivacy, c.footerTerms]);
      expect(await links.evaluateAll((els) => els.map((el) => el.getAttribute("href")))).toEqual([
        `/${c.lang}/sources/`,
        `/${c.lang}/about/`,
        `/${c.lang}/privacy/`,
        `/${c.lang}/terms/`,
      ]);
      const last = await page.evaluate(() => {
        const footer = document.querySelector("body > footer")!;
        return footer.lastElementChild === document.querySelector("[data-disclaimer]");
      });
      expect(last).toBe(true);
    });

    for (const scheme of ["light", "dark"] as const) {
      test(`has no WCAG 2.1 A/AA violations at 320px in ${scheme} mode`, async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(fx(path));
        await expectNoAxeViolations(page);
      });
    }

    test("no sideways scroll at 320px, 400% zoom and 200% text", async ({ page }) => {
      for (const height of [640, 256]) {
        await page.setViewportSize({ width: 320, height });
        await page.goto(fx(path));
        await noSidewaysScroll(page);
      }
      await page.setViewportSize({ width: 320, height: 640 });
      await addStyles(page, "html { font-size: 200% !important; }");
      await noSidewaysScroll(page);
    });
  });
}

test("the sitemap lists /tr/privacy/ and not the /en/privacy/ fallback (fixture build)", async ({ request }) => {
  const sitemap = await (await request.get(fx("/sitemap-0.xml"))).text();
  expect(sitemap).toContain(`<loc>${SITE}/tr/privacy/</loc>`);
  expect(sitemap).not.toContain("/en/privacy/");
});

// Story 8.2: the fixture build has analytics on, so its pages ask for the Umami beacon. The browser can
// never reach Umami (playwright.config.ts --host-resolver-rules), but the request may be made: Umami's
// origin is the one third-party host allowed. Nothing else leaves the site, and nothing sets a cookie.
const UMAMI = siteConfig.umami.origin;
/** The values of PREF_KEYS: the only localStorage keys the site may write (NFR-7). */
const ALLOWED_STORAGE = Object.values(PREF_KEYS) as string[];

/** Records every request to a host other than the fixture site and Umami's origin. */
function foreignRequests(page: Page): string[] {
  const foreign: string[] = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.protocol === "data:" || url.protocol === "blob:") return;
    if (url.origin !== FIXTURE_ORIGIN && url.origin !== UMAMI) foreign.push(req.url());
  });
  return foreign;
}

async function expectNoCookiesAndOnlyPrefs(page: Page): Promise<void> {
  expect(await page.context().cookies()).toEqual([]);
  expect(await page.evaluate(() => document.cookie)).toBe("");
  const keys = await page.evaluate(() => Object.keys(localStorage));
  for (const key of keys) expect(ALLOWED_STORAGE, `localStorage key ${key}`).toContain(key);
}

test.describe("no cookies and no third-party requests but Umami (fixture build)", () => {
  for (const lang of ["tr", "en"] as const) {
    for (const path of [`/${lang}/`, `/${lang}/currency/usd/`, `/${lang}/privacy/`]) {
      test(`${path} sets no cookie and requests only its own origin (and Umami's)`, async ({ page, context }) => {
        const foreign = foreignRequests(page);
        await page.goto(fx(path));
        await page.waitForLoadState("networkidle");
        expect(await context.cookies()).toEqual([]);
        expect(await page.evaluate(() => document.cookie)).toBe("");
        expect(foreign).toEqual([]);
      });
    }
  }

  test("every template in every enabled locale: no cookie, no third-party host but Umami, only the PREF_KEYS in localStorage", async ({ page }) => {
    test.setTimeout(240_000);
    const foreign = foreignRequests(page);
    // The fixture build enables all four (PUBLIC_LL_FIXTURE_LOCALES=ar,ru).
    for (const lang of LOCALE_CODES) {
      for (const template of TEMPLATES) {
        const response = await page.goto(fx(`/${lang}/${template}`));
        if (response?.status() === 404) continue; // a template not built in this language
        await page.waitForLoadState("networkidle");
        await expectNoCookiesAndOnlyPrefs(page);
      }
    }
    expect(foreign).toEqual([]);
  });

  test("the visitor journey (convert, picker, chart scrub, Event Summary, language switch) sets no cookie and stores only the PREF_KEYS", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const foreign = foreignRequests(page);
    // Convert an amount and open the picker on Home.
    await page.goto(fx("/en/"));
    await page.locator("#converter-top").fill("250");
    await expect(page.locator("[data-result]")).not.toBeEmpty();
    await page.locator('[data-field="top"] [data-chip]').click();
    await expect(page.locator("#converter-top-search")).toBeVisible();
    await page.keyboard.press("Escape");
    // Scrub the chart, then open an Event Summary from the list.
    await page.goto(fx("/en/currency/usd/"));
    const chart = page.locator("[data-rate-chart]");
    await chart.scrollIntoViewIfNeeded();
    await expect(chart).toHaveAttribute("data-drawn-range", "1Y");
    const box = (await page.locator("[data-chart-plot]").boundingBox())!;
    for (const f of [0.2, 0.5, 0.8]) await page.mouse.move(box.x + box.width * f, box.y + box.height / 2, { steps: 3 });
    await page.locator('input[data-chart-range][value="5Y"]').check();
    await expect(chart).toHaveAttribute("data-drawn-range", "5Y");
    await page.locator('[data-events-in-range] li[data-event-id="2023-06-fixture-rate-decision"] a').click();
    await expect(page.locator("[data-event-sheet]")).toBeVisible();
    // Switch the language.
    await page.keyboard.press("Escape");
    await page.locator("header .lang-switcher summary").click();
    await page.locator('header .lang-switcher__menu a[data-set-lang="tr"]').click();
    await expect(page).toHaveURL(/\/tr\//);
    await page.waitForLoadState("networkidle");
    await expectNoCookiesAndOnlyPrefs(page);
    expect(await page.evaluate(() => localStorage.getItem("ll.lang"))).toBe("tr");
    expect(foreign).toEqual([]);
  });
});
