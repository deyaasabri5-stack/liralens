import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { SOURCES, localizedSourceText } from "../../src/lib/sources";
import { siteConfig } from "../../site.config";
import { addStyles } from "./add-styles";

// Story 3.3: the Terms of use page and its footer link. The page is built only in the fixture build
// (tests/fixtures/site-pages/terms: legal-reviewed, TR published, EN not language-reviewed, so
// /en/terms/ is the translation fallback). In the real build the agent-written drafts are unpublished.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
/** The public origin the build writes into canonical and hreflang links (site.config.ts). */
const SITE = siteConfig.siteUrl;

const CASES = [
  {
    lang: "tr",
    h1: "Kullanım Koşulları",
    title: "Kullanım Koşulları · Lira Lens",
    footer: ["Kaynaklar ve yöntem", "Hakkımızda ve iletişim", "Gizlilik", "Kullanım koşulları"],
    disclaimerLink: "Yasal uyarı",
    newTab: "yeni sekmede açılır",
    fallback: false,
  },
  {
    lang: "en",
    h1: "Terms of use",
    title: "Terms of use · Lira Lens",
    footer: ["Sources & Method", "About & contact", "Privacy", "Terms of use"],
    disclaimerLink: "Disclaimer",
    newTab: "opens in a new tab",
    fallback: true,
  },
] as const;

/** The TR body text, shown on both pages (EN falls back to it). */
const TR_LEAD = "Türkiye Cumhuriyeti hukukuna tabidir";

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
  test.describe(`/${c.lang}/terms/ (fixture build)`, () => {
    const path = `/${c.lang}/terms/`;

    test("has one h1, its title, landmarks and the TR body; canonical and hreflang point to /tr/terms/ only", async ({ page }) => {
      await page.goto(fx(path));
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("h1")).toHaveText(c.h1);
      await expect(page).toHaveTitle(c.title);
      await expect(page.locator("html")).toHaveAttribute("lang", c.lang);
      await expect(page.getByRole("main")).toHaveCount(1);
      await expect(page.getByRole("contentinfo")).toHaveCount(1);
      const body = page.locator("[data-terms] .content-page__body");
      await expect(body).toContainText(TR_LEAD);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE}/tr/terms/`);
      const hreflang = await page
        .locator('link[rel="alternate"][hreflang]')
        .evaluateAll((els) => els.map((el) => `${el.getAttribute("hreflang")} ${el.getAttribute("href")}`));
      if (c.fallback) {
        await expect(page.locator("[data-translation-notice]")).toHaveCount(1);
        await expect(page.locator("[data-translation-notice]")).toHaveAttribute("role", "status");
        await expect(body).toHaveAttribute("lang", "tr");
        expect(hreflang).toEqual([]);
      } else {
        await expect(page.locator("[data-translation-notice]")).toHaveCount(0);
        // Story 7.7: the fixture build also publishes Terms natively in Russian.
        expect(hreflang).toEqual([`tr ${SITE}/tr/terms/`, `ru ${SITE}/ru/terms/`, `x-default ${SITE}/`]);
      }
    });

    test("#not-advice links to the Disclaimer, which is the page's last element", async ({ page }) => {
      await page.goto(fx(path));
      const link = page.locator("section#not-advice a");
      await expect(link).toHaveCount(1);
      await expect(link).toHaveText(c.disclaimerLink);
      await expect(link).toHaveAttribute("href", "#disclaimer");
      await link.click();
      await expect(page).toHaveURL(fx(`${path}#disclaimer`));
      const target = page.locator("#disclaimer");
      await expect(target).toHaveCount(1);
      await expect(target).toHaveAttribute("data-disclaimer", "");
      await expect(target).toBeInViewport();
      const last = await page.evaluate(() => {
        const footer = document.querySelector("body > footer")!;
        return footer.lastElementChild === document.getElementById("disclaimer");
      });
      expect(last).toBe(true);
    });

    test("#data-sources lists every Data Source as an external link with the icon and hidden text, and links Sources & Method", async ({ page }) => {
      await page.goto(fx(path));
      const links = page.locator("section#data-sources a[data-source-link]");
      await expect(links).toHaveCount(SOURCES.length);
      for (const [i, s] of SOURCES.entries()) {
        const link = links.nth(i);
        await expect(link).toHaveAttribute("href", s.url);
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link).toHaveAttribute("rel", "noopener noreferrer");
        await expect(link).toContainText(localizedSourceText(s.label, c.lang));
        await expect(link.locator("svg.icon--external")).toHaveCount(1);
        await expect(link.locator(".visually-hidden")).toHaveText(` (${c.newTab})`);
        const box = (await link.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      // Story 3.4: Sources & Method is published in the fixture build, so the link is on and live.
      const sourcesLink = page.locator("section#data-sources [data-sources-page-link]");
      await expect(sourcesLink).toHaveCount(1);
      await expect(sourcesLink).toHaveAttribute("href", `/${c.lang}/sources/#data-sources`);
      expect((await sourcesLink.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await sourcesLink.click();
      await expect(page).toHaveURL(fx(`/${c.lang}/sources/#data-sources`));
      await expect(page.locator("section#data-sources")).toBeInViewport();
    });

    test("the footer links Terms right after Privacy, and the Disclaimer stays last", async ({ page }) => {
      await page.goto(fx(path));
      const links = page.getByRole("contentinfo").locator("[data-footer-link]");
      await expect(links).toHaveText([...c.footer]);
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

test("the footer of the fixture Home links Terms after Privacy, with the Disclaimer last", async ({ page }) => {
  await page.goto(fx("/en/"));
  const links = page.getByRole("contentinfo").locator("[data-footer-link]");
  expect(await links.evaluateAll((els) => els.map((el) => el.getAttribute("data-footer-link")))).toEqual(["sources", "about", "privacy", "terms"]);
  const last = await page.evaluate(() => document.querySelector("body > footer")!.lastElementChild?.id);
  expect(last).toBe("disclaimer");
});

test("the sitemap lists /tr/terms/ and not the /en/terms/ fallback (fixture build)", async ({ request }) => {
  const sitemap = await (await request.get(fx("/sitemap-0.xml"))).text();
  expect(sitemap).toContain(`<loc>${SITE}/tr/terms/</loc>`);
  expect(sitemap).not.toContain("/en/terms/");
});
