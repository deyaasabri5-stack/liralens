import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Story 5.8: the ways into the Outlook. Fixture build (the reviewed explanation copy, so the Outlook
// pages are built): the Home link, the "See the outlook" row, the pointer line and "See the full
// history". The last block checks the real build, whose explanation is a draft: no link at all.

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

async function noSidewaysScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
}

const LABELS = {
  en: { home: "See the USD/TRY outlook", row: "See the outlook", history: "See the full history", basket: "the Lira Basket" },
  tr: { home: "USD/TRY görünümüne bak", row: "Görünüme bak", history: "Geçmişin tamamını gör", basket: "Lira Sepeti" },
} as const;

test.describe("Ways into the Outlook (fixture build)", () => {
  for (const lang of ["tr", "en"] as const) {
    test(`/${lang}/: the Home Outlook link opens the USD/TRY Outlook; no Outlook in the nav bar`, async ({ page }) => {
      await page.goto(fx(`/${lang}/`));
      const link = page.locator('[data-home-links] a[data-home-link="outlook"]');
      await expect(link).toHaveCount(1);
      await expect(link).toHaveText(LABELS[lang].home);
      await expect(link.locator("svg.icon--chevron")).toHaveAttribute("aria-hidden", "true");
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expect(page.locator("header a[href*='/outlook/'], nav a[href*='/outlook/']")).toHaveCount(0);
      await link.click();
      await expect(page).toHaveURL(fx(`/${lang}/outlook/usd/`));
    });

    test(`/${lang}/currency/sar/: the pointer line; clicking EUR opens the EUR/TRY Outlook`, async ({ page }) => {
      await page.goto(fx(`/${lang}/currency/sar/`));
      await expect(page.locator("[data-outlook-link]")).toHaveCount(0);
      const line = page.locator("[data-outlook-pointer]");
      await expect(line).toHaveText(
        lang === "en"
          ? "An Outlook is available for USD, EUR, GBP and the Lira Basket."
          : "USD, EUR, GBP ve Lira Sepeti için Görünüm sayfası var.",
      );
      expect(await line.locator("a").evaluateAll((as) => as.map((a) => a.getAttribute("href")))).toEqual([
        `/${lang}/outlook/usd/`,
        `/${lang}/outlook/eur/`,
        `/${lang}/outlook/gbp/`,
        `/${lang}/outlook/basket/`,
      ]);
      await expect(line.locator("a").last()).toHaveText(LABELS[lang].basket);
      // Inline links stay underlined.
      expect(await line.locator("a").first().evaluate((a) => getComputedStyle(a).textDecorationLine)).toBe("underline");
      await line.getByRole("link", { name: "EUR", exact: true }).click();
      await expect(page).toHaveURL(fx(`/${lang}/outlook/eur/`));
    });

    test(`/${lang}/outlook/gbp/: "See the full history" leads back to the GBP page`, async ({ page }) => {
      await page.goto(fx(`/${lang}/outlook/gbp/`));
      const back = page.locator("[data-history-link]");
      await expect(back).toHaveText(LABELS[lang].history);
      await expect(back).toHaveAttribute("href", `/${lang}/currency/gbp/`);
      // Directly after the explanation.
      expect(await back.evaluate((a) => a.parentElement?.previousElementSibling?.hasAttribute("data-outlook-explanation"))).toBe(true);
      await back.click();
      await expect(page).toHaveURL(fx(`/${lang}/currency/gbp/`));
    });
  }

  for (const slug of ["usd", "eur", "gbp", "basket"]) {
    test(`/en/currency/${slug}/: the "See the outlook" row, no pointer, before "Report an error"`, async ({ page }) => {
      await page.goto(fx(`/en/currency/${slug}/`));
      const row = page.locator("[data-outlook-link]");
      await expect(row).toHaveText(LABELS.en.row);
      await expect(row).toHaveAttribute("href", `/en/outlook/${slug}/`);
      await expect(page.locator("[data-outlook-pointer]")).toHaveCount(0);
      expect(
        await row.evaluate((a) => a.compareDocumentPosition(document.querySelector("[data-report-error]")!) & Node.DOCUMENT_POSITION_FOLLOWING),
      ).toBeTruthy();
    });
  }

  test("the row is a 44px target, not underlined, and its chevron mirrors under dir=rtl", async ({ page }) => {
    await page.goto(fx("/en/currency/usd/"));
    const row = page.locator("[data-outlook-link]");
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await row.evaluate((a) => getComputedStyle(a).textDecorationLine)).toBe("none");
    const chevron = row.locator("svg.icon--chevron");
    expect(await chevron.evaluate((el) => getComputedStyle(el).transform)).toBe("none");
    await page.evaluate(() => document.documentElement.setAttribute("dir", "rtl"));
    expect(await chevron.evaluate((el) => getComputedStyle(el).transform)).toBe("matrix(-1, 0, 0, 1, 0, 0)");
  });

  test("the back link is a 44px target too", async ({ page }) => {
    await page.goto(fx("/en/outlook/usd/"));
    expect((await page.locator("[data-history-link]").boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });

  for (const path of ["/en/currency/usd/", "/tr/currency/sar/", "/en/currency/sar/"]) {
    for (const scheme of ["light", "dark"] as const) {
      test(`${path} is axe clean in ${scheme} mode with the row or the pointer`, async ({ page }) => {
        await page.emulateMedia({ colorScheme: scheme });
        await page.goto(fx(path));
        await expect(page.locator("[data-outlook-link], [data-outlook-pointer]")).toHaveCount(1);
        await expectNoAxeViolations(page);
      });
    }

    test(`${path} has no sideways scroll at 320px`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(fx(path));
      await noSidewaysScroll(page);
    });
  }
});

// The real build: while the explanation is a draft in both languages, no Outlook page is built, so
// nothing links to one.
const reviewed = (lang: string) => {
  const text = readFileSync(fileURLToPath(new URL(`../../src/content/fixed/outlook-explanation/${lang}.md`, import.meta.url)), "utf8");
  return /^factChecked: true$/m.test(text) && /^languageReviewed: true$/m.test(text);
};

test.describe("Ways into the Outlook (real build)", () => {
  test.skip(reviewed("tr") || reviewed("en"), "an Outlook explanation is reviewed: the real build has Outlook pages");

  for (const lang of ["tr", "en"] as const) {
    test(`/${lang}/: no Outlook Home link (only Turkish lira and Learn); USD and SAR pages: no row, no pointer, no /outlook/ link`, async ({ page }) => {
      await page.goto(`/${lang}/`);
      expect(await page.locator("[data-home-links] a").evaluateAll((as) => as.map((a) => a.getAttribute("data-home-link")))).toEqual(["lira", "learn"]);
      await expect(page.locator("a[href*='/outlook/']")).toHaveCount(0);
      for (const slug of ["usd", "sar"]) {
        await page.goto(`/${lang}/currency/${slug}/`);
        await expect(page.locator("[data-outlook-link], [data-outlook-pointer]")).toHaveCount(0);
        await expect(page.locator("a[href*='/outlook/']")).toHaveCount(0);
      }
    });
  }
});
