import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { siteConfig } from "../../site.config";
import { addStyles } from "./add-styles";

// Story 3.1: About & İletişim, the footer links and the contact line. The page is built only in the
// fixture build (reviewed fixture pages in tests/fixtures/site-pages, the third webServer in
// playwright.config.ts); in the real build the agent-written drafts are unpublished, so the real
// footer must show no About link at all (never a dead one).

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
/** The public origin the build writes into canonical and hreflang links (site.config.ts). */
const SITE = siteConfig.siteUrl;

/** site.config.ts `contact` (placeholders until launch: `npm run check:launch`). */
const CONTACT = {
  name: siteConfig.contact.name,
  residence: siteConfig.contact.residence,
  email: siteConfig.contact.email,
  phone: siteConfig.contact.phone,
  hostingName: siteConfig.contact.hosting.name,
  hostingAddress: siteConfig.contact.hosting.address,
};

const CASES = [
  {
    lang: "tr",
    h1: "Hakkımızda",
    title: "Hakkımızda · Lira Lens",
    contact: "İletişim",
    footerSources: "Kaynaklar ve yöntem",
    footerAbout: "Hakkımızda ve iletişim",
    contactLink: "Tüm iletişim bilgileri",
    lead: "yaşayan bağımsız bir geliştiricinin tek başına hazırladığı",
  },
  {
    lang: "en",
    h1: "About Lira Lens",
    title: "About · Lira Lens",
    contact: "Contact",
    footerSources: "Sources & Method",
    footerAbout: "About & contact",
    contactLink: "Full contact details",
    lead: "Lira Lens is built and run by one independent developer",
  },
] as const;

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

async function disclaimerIsLast(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const footer = document.querySelector("body > footer")!;
    const d = document.querySelector("[data-disclaimer]")!;
    return d.parentElement === footer && footer.lastElementChild === d;
  });
}

for (const c of CASES) {
  test.describe(`/${c.lang}/about/ (fixture build)`, () => {
    const path = `/${c.lang}/about/`;

    test("has one h1, landmarks, a skip link, its title, hreflang and the body text", async ({ page }) => {
      await page.goto(fx(path));
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("h1")).toHaveText(c.h1);
      await expect(page).toHaveTitle(c.title);
      await expect(page.locator("html")).toHaveAttribute("lang", c.lang);
      await expect(page.getByRole("banner")).toHaveCount(1);
      await expect(page.getByRole("main")).toHaveCount(1);
      await expect(page.getByRole("contentinfo")).toHaveCount(1);
      await page.keyboard.press("Tab");
      await expect(page.locator(".skip-link")).toBeFocused();
      await expect(page.locator(".skip-link")).toHaveAttribute("href", "#main");
      await expect(page.locator("[data-about] .content-page__body")).toContainText(c.lead);
      await expect(page.locator("[data-translation-notice]")).toHaveCount(0);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${SITE}${path}`);
      const hreflang = await page
        .locator('link[rel="alternate"][hreflang]')
        .evaluateAll((els) => els.map((el) => `${el.getAttribute("hreflang")} ${el.getAttribute("href")}`));
      // Story 7.7: the fixture build also publishes About natively in Arabic and Russian.
      expect(hreflang).toEqual([
        `tr ${SITE}/tr/about/`,
        `en ${SITE}/en/about/`,
        `ar ${SITE}/ar/about/`,
        `ru ${SITE}/ru/about/`,
        `x-default ${SITE}/`,
      ]);
      expect(await disclaimerIsLast(page)).toBe(true);
    });

    test("#contact lists name, residence, e-mail (mailto), phone and the hosting provider", async ({ page }) => {
      await page.goto(fx(`${path}#contact`));
      const section = page.locator("section#contact");
      await expect(section).toBeVisible();
      await expect(section.getByRole("heading", { level: 2 })).toHaveText(c.contact);
      await expect(section).toContainText(CONTACT.name);
      await expect(section).toContainText(CONTACT.residence);
      await expect(section).toContainText(CONTACT.phone);
      await expect(section).toContainText(CONTACT.hostingName);
      await expect(section).toContainText(CONTACT.hostingAddress);
      const email = section.getByRole("link", { name: CONTACT.email });
      await expect(email).toHaveAttribute("href", `mailto:${CONTACT.email}`);
    });

    for (const scheme of ["light", "dark"] as const) {
      test(`has no WCAG 2.1 A/AA violations in ${scheme} mode`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(fx(path));
        await expectNoAxeViolations(page);
      });
    }

    for (const v of [
      { name: "320px", width: 320, height: 640 },
      { name: "400% zoom", width: 320, height: 256 },
    ]) {
      test(`no sideways scroll at ${v.name}`, async ({ page }) => {
        await page.setViewportSize({ width: v.width, height: v.height });
        await page.goto(fx(path));
        await noSidewaysScroll(page);
      });
    }

    test("no sideways scroll at 200% text size (320px)", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(fx(path));
      await addStyles(page, "html { font-size: 200% !important; } body { font-size: 200% !important; }");
      await noSidewaysScroll(page);
    });
  });

  test.describe(`/${c.lang}/ footer (fixture build)`, () => {
    test("links About, the mailto and #contact from Home, in order, before the Disclaimer", async ({ page }) => {
      await page.goto(fx(`/${c.lang}/`));
      const footer = page.getByRole("contentinfo");
      const links = footer.locator("[data-footer-link]");
      // Sources & Method (Story 3.4) first, then About, Privacy (Story 3.2) and Terms (Story 3.3), all
      // published in the fixture build.
      await expect(links).toHaveCount(4);
      await expect(links.first()).toHaveText(c.footerSources);
      await expect(links.first()).toHaveAttribute("href", `/${c.lang}/sources/`);
      await expect(links.nth(1)).toHaveText(c.footerAbout);
      await expect(links.nth(1)).toHaveAttribute("href", `/${c.lang}/about/`);
      await expect(links.nth(2)).toHaveAttribute("href", `/${c.lang}/privacy/`);
      await expect(links.nth(3)).toHaveAttribute("href", `/${c.lang}/terms/`);
      await expect(footer.locator("[data-footer-email]")).toHaveAttribute("href", `mailto:${CONTACT.email}`);
      const contactLink = footer.getByRole("link", { name: c.contactLink });
      await expect(contactLink).toHaveAttribute("href", `/${c.lang}/about/#contact`);
      expect(await disclaimerIsLast(page)).toBe(true);
      await contactLink.click();
      await expect(page).toHaveURL(fx(`/${c.lang}/about/#contact`));
      await expect(page.locator("section#contact")).toBeInViewport();
    });

    test("footer links are underlined, at least 44×44px and show the focus ring", async ({ page }) => {
      await page.goto(fx(`/${c.lang}/`));
      const footerLinks = page.locator("[data-footer-links] a");
      const count = await footerLinks.count();
      // Sources & Method, About, Privacy, Terms, the mailto, the #contact link, and (Story 8.3: the
      // fixture build turns donations on) the donation link.
      expect(count).toBe(7);
      for (let i = 0; i < count; i++) {
        const link = footerLinks.nth(i);
        await link.scrollIntoViewIfNeeded();
        const box = (await link.boundingBox())!;
        expect(box.width, `link ${i} width`).toBeGreaterThanOrEqual(44);
        expect(box.height, `link ${i} height`).toBeGreaterThanOrEqual(44);
        expect(await link.evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain("underline");
      }
      // Keyboard focus reaches the footer links and draws the 2px ring.
      await page.locator("[data-footer-link]").first().focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      const ring = await page.locator("[data-footer-link]").first().evaluate((el) => {
        const s = getComputedStyle(el);
        return { focused: document.activeElement === el, style: s.outlineStyle, width: s.outlineWidth };
      });
      expect(ring).toEqual({ focused: true, style: "solid", width: "2px" });
    });

    for (const scheme of ["light", "dark"] as const) {
      test(`Home with the footer has no WCAG 2.1 A/AA violations in ${scheme} mode`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(fx(`/${c.lang}/`));
        await expectNoAxeViolations(page);
      });
    }

    test("the footer wraps at 320px without sideways scroll", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(fx(`/${c.lang}/`));
      await noSidewaysScroll(page);
    });
  });
}

test.describe("real build footer", () => {
  // Data-driven: today the About drafts are unpublished (no page, no footer link); once a human
  // reviews them, the page exists and the footer must link it. Either way, never a dead link.
  for (const lang of ["tr", "en"] as const) {
    test(`/${lang}/: the Sources & Method, About, Privacy, Terms and #contact links show exactly when their pages are built; the mailto always; no donation link`, async ({
      page,
      request,
    }) => {
      // Sources & Method is built since the fact-check of 2026-12-08.
      const sourcesBuilt = (await request.get(`/${lang}/sources/`)).status() === 200;
      const aboutBuilt = (await request.get(`/${lang}/about/`)).status() === 200;
      const privacyBuilt = (await request.get(`/${lang}/privacy/`)).status() === 200;
      const termsBuilt = (await request.get(`/${lang}/terms/`)).status() === 200;
      await page.goto(`/${lang}/`);
      const footer = page.getByRole("contentinfo");
      const expected = [
        ...(sourcesBuilt ? [`/${lang}/sources/`] : []),
        ...(aboutBuilt ? [`/${lang}/about/`] : []),
        ...(privacyBuilt ? [`/${lang}/privacy/`] : []),
        ...(termsBuilt ? [`/${lang}/terms/`] : []),
      ];
      expect(await footer.locator("[data-footer-link]").evaluateAll((els) => els.map((el) => el.getAttribute("href")))).toEqual(expected);
      await expect(footer.locator("[data-footer-contact-link]")).toHaveCount(aboutBuilt ? 1 : 0);
      if (aboutBuilt) {
        await expect(footer.locator("[data-footer-contact-link]")).toHaveAttribute("href", `/${lang}/about/#contact`);
      }
      await expect(footer.locator("[data-footer-email]")).toHaveAttribute("href", `mailto:${CONTACT.email}`);
      await expect(page.locator('a[href*="donat" i], a[href*="bagis" i], a[href*="bağış" i]')).toHaveCount(0);
      await expect(page.getByRole("link", { name: /bağış|donat/i })).toHaveCount(0);
      expect(await disclaimerIsLast(page)).toBe(true);
    });
  }
});
