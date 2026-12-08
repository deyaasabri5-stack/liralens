import { expect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { siteConfig } from "../../site.config";

// Story 3.7 (FR-40): the "Report an error" link at the bottom of Home, Currency and Event Summary pages,
// and inside the Event sheet / side panel, where it names the Event's own address. Runs against the
// fixture build (synthetic rates and Events, playwright.config.ts).

/** The fixture build's preview server (playwright.config.ts FIXTURE_PORT). */
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
/** The public address the build names (site.config.ts siteUrl): the link names the page as published. */
const published = (path: string) => `${siteConfig.siteUrl.replace(/\/+$/, "")}${path}`;

const NORMAL = "2023-06-fixture-rate-decision";

const CASES = [
  { lang: "en", label: "Report an error", subject: "Error report", body: "Page: ", title: "Fixture: the central bank raises its policy rate" },
  { lang: "tr", label: "Hata bildir", subject: "Hata bildirimi", body: "Sayfa: ", title: "Test verisi: Merkez bankası politika faizini artırdı" },
] as const;

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`)).toEqual([]);
}

/** Checks `link`: a mailto: to the configured address, subject in the language, body naming `url`. */
async function expectReportLink(link: Locator, c: (typeof CASES)[number], url: string) {
  await expect(link).toHaveText(c.label);
  const href = (await link.getAttribute("href"))!;
  expect(href.startsWith("mailto:")).toBe(true);
  expect(href).toContain(siteConfig.contact.email);
  expect(href.slice(href.indexOf("?"))).not.toContain("+");
  const m = /^mailto:([^?]+)\?subject=([^&]*)&body=([^&]*)$/.exec(href)!;
  expect(m).not.toBeNull();
  expect(m[1]).toBe(siteConfig.contact.email);
  expect(decodeURIComponent(m[2]!)).toBe(c.subject);
  expect(decodeURIComponent(m[3]!)).toBe(`${c.body}${url}`);
}

/** A Currency page's own link: the last child of <main>, outside the Event sheet. */
const pageLink = (page: Page) => page.locator("main > p.report-error > a[data-report-error]");

async function expectTarget(link: Locator) {
  const box = (await link.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(await link.evaluate((el) => getComputedStyle(el).textDecorationLine)).toContain("underline");
}

test.describe("Report an error (fixture build)", () => {
  for (const c of CASES) {
    test(`/${c.lang}/currency/usd/: one link at the end of main, the Currency address, 44px, axe at 320px`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 740 });
      await page.goto(fx(`/${c.lang}/currency/usd/`));
      const link = page.locator("a[data-report-error]");
      await expect(link).toHaveCount(1);
      await expect(page.locator("footer a[data-report-error]")).toHaveCount(0);
      await expectReportLink(link, c, published(`/${c.lang}/currency/usd/`));
      // The last element of the main content.
      expect(await page.locator("main").evaluate((m) => m.lastElementChild?.classList.contains("report-error"))).toBe(true);
      await expectTarget(link);
      await link.focus();
      expect(await link.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe("none");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await expectNoAxeViolations(page);
    });

    test(`/${c.lang}/: Home ends its content with the link, outside the Rate header link`, async ({ page }) => {
      await page.goto(fx(`/${c.lang}/`));
      const link = page.locator("a[data-report-error]");
      await expect(link).toHaveCount(1);
      await expect(page.locator(".rate-header__link a[data-report-error], a a[data-report-error]")).toHaveCount(0);
      await expectReportLink(link, c, published(`/${c.lang}/`));
      await expectTarget(link);
      await expectNoAxeViolations(page);
    });

    test(`/${c.lang}/events/${NORMAL}/: the Event address, last in the Event page, dark theme axe`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: "dark" });
      await page.goto(fx(`/${c.lang}/events/${NORMAL}/`));
      const link = page.locator("a[data-report-error]");
      await expect(link).toHaveCount(1);
      await expectReportLink(link, c, published(`/${c.lang}/events/${NORMAL}/`));
      expect(await page.locator(".event-page").evaluate((d) => d.lastElementChild?.classList.contains("report-error"))).toBe(true);
      await expectTarget(link);
      await expectNoAxeViolations(page);
    });

    test(`/${c.lang}/currency/usd/?event=: the open Event sheet names the Event; after closing, the page link still names the Currency page`, async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 740 });
      await page.goto(fx(`/${c.lang}/currency/usd/?event=${NORMAL}`));
      const dialog = page.getByRole("dialog", { name: c.title });
      await expect(dialog).toBeVisible();
      const inSheet = dialog.locator("a[data-report-error]");
      await expect(inSheet).toHaveCount(1);
      await expectReportLink(inSheet, c, published(`/${c.lang}/events/${NORMAL}/`));
      await expectTarget(inSheet);
      await expectReportLink(pageLink(page), c, published(`/${c.lang}/currency/usd/`));
      await expectNoAxeViolations(page);
      await dialog.getByRole("button", { name: c.lang === "en" ? "Close" : "Kapat", exact: true }).click();
      await expect(dialog).toBeHidden();
      await expect(page.locator("a[data-report-error]:visible")).toHaveCount(1);
      await expectReportLink(pageLink(page), c, published(`/${c.lang}/currency/usd/`));
    });
  }

  test("side panel (wide screen): the panel shows the Event's link, the page keeps its own", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(fx(`/en/currency/usd/?event=${NORMAL}`));
    const panelLink = page.locator("[data-event-sheet] a[data-report-error]");
    await expect(panelLink).toHaveCount(1);
    await expectReportLink(panelLink, CASES[0], published(`/en/events/${NORMAL}/`));
    await expectReportLink(pageLink(page), CASES[0], published("/en/currency/usd/"));
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });
    test(`/en/events/${NORMAL}/: the link is there and is a plain mailto: link`, async ({ page }) => {
      await page.goto(fx(`/en/events/${NORMAL}/`));
      const link = page.locator("a[data-report-error]");
      await expect(link).toBeVisible();
      await expectReportLink(link, CASES[0], published(`/en/events/${NORMAL}/`));
    });
  });
});
