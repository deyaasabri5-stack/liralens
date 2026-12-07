import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { siteConfig } from "../../site.config";
import { PREF_KEYS } from "../../src/lib/prefs";
import { PROCESSORS } from "../../src/lib/processors";

// Story 3.2: the Privacy page, its footer link, and the no-cookie / no-third-party promise. The page
// is built only in the fixture build (tests/fixtures/site-pages/privacy: legal-reviewed, TR
// published, EN not language-reviewed, so /en/privacy/ is the translation fallback). In the real
// build the agent-written drafts are unpublished.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
/** The public origin the build writes into canonical and hreflang links (site.config.ts). */
const SITE = "https://lira-lens.workers.dev";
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
      await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
      await noSidewaysScroll(page);
    });
  });
}

test("the sitemap lists /tr/privacy/ and not the /en/privacy/ fallback (fixture build)", async ({ request }) => {
  const sitemap = await (await request.get(fx("/sitemap-0.xml"))).text();
  expect(sitemap).toContain(`<loc>${SITE}/tr/privacy/</loc>`);
  expect(sitemap).not.toContain("/en/privacy/");
});

test.describe("no cookies and no third-party requests (fixture build)", () => {
  for (const lang of ["tr", "en"] as const) {
    for (const path of [`/${lang}/`, `/${lang}/currency/usd/`, `/${lang}/privacy/`]) {
      test(`${path} sets no cookie and requests only its own origin`, async ({ page, context }) => {
        const foreign: string[] = [];
        page.on("request", (req) => {
          const url = new URL(req.url());
          if (url.protocol !== "data:" && url.protocol !== "blob:" && url.origin !== FIXTURE_ORIGIN) foreign.push(req.url());
        });
        await page.goto(fx(path));
        await page.waitForLoadState("networkidle");
        expect(await context.cookies()).toEqual([]);
        expect(await page.evaluate(() => document.cookie)).toBe("");
        expect(foreign).toEqual([]);
      });
    }
  }
});
