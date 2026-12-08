import { expect, test } from "@playwright/test";
import { A11Y_TEMPLATES, REFLOW_MODES, expectReflow, fx, noSidewaysScroll, openInMode } from "./a11y-helpers";

// Story 7.12 (D2, D3): every Content Page template in Arabic and Russian reflows in four modes on the
// fixture build: 320×740, 400% zoom (320×256), 200% text (every --type-*-size token doubled, the Arabic
// ramp too) and the WCAG 1.4.12 text-spacing override. Each: no sideways scroll, no clipped text.
// The 200%-text row also runs on TR and EN for the two pages Story 5.5 found scrolling sideways.

for (const lang of ["ar", "ru"] as const) {
  test.describe(`/${lang}/ reflow`, () => {
    // The browser speaks the page language: no switch-suggestion notice.
    test.use({ locale: lang });

    for (const template of A11Y_TEMPLATES) {
      for (const mode of REFLOW_MODES) {
        test(`/${lang}/${template} at ${mode}: no sideways scroll, no clipped text`, async ({ page }) => {
          await openInMode(page, fx(`/${lang}/${template}`), mode);
          await expectReflow(page);
        });
      }
    }
  });
}

test.describe("200% text on TR and EN Currency and Outlook pages (Story 5.5 regression)", () => {
  for (const lang of ["tr", "en"] as const) {
    test.describe(`/${lang}/`, () => {
      test.use({ locale: lang });
      for (const path of ["currency/usd/", "outlook/usd/"]) {
        test(`/${lang}/${path}: no sideways scroll at 200% text`, async ({ page }) => {
          await openInMode(page, fx(`/${lang}/${path}`), "200% text");
          await expectReflow(page);
        });
      }
    });
  }
});

test.describe("short screen (400% zoom, 320×256)", () => {
  for (const lang of ["ar", "ru"] as const) {
    test(`/${lang}/currency/usd/: the header and the Navigation bar are not sticky or fixed`, async ({ page }) => {
      await openInMode(page, fx(`/${lang}/currency/usd/`), "400% zoom");
      for (const sel of ["header", "nav"]) {
        const position = await page.locator(sel).first().evaluate((el) => getComputedStyle(el).position);
        expect(["static", "relative"], `${sel}: ${position}`).toContain(position);
      }
    });
  }

  test("/ar/currency/usd/: the Event Summary sheet opens full screen", async ({ page }) => {
    await openInMode(page, fx("/ar/currency/usd/"), "400% zoom");
    const chart = page.locator("[data-rate-chart]");
    await chart.scrollIntoViewIfNeeded();
    await expect(chart).toHaveAttribute("data-drawn-range", "1Y");
    await page.locator('input[data-chart-range][value="5Y"]').check();
    await expect(chart).toHaveAttribute("data-drawn-range", "5Y");
    const marker = page.locator('[data-chart-markers] a.rate-chart__marker[data-event-id="2023-06-fixture-rate-decision"]');
    await marker.click();
    const sheet = page.locator("[data-event-sheet]");
    await expect(sheet).toBeVisible();
    // After its open animation (a 200ms slide).
    await sheet.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)).then(() => undefined));
    const box = (await sheet.boundingBox())!;
    expect(Math.round(box.y)).toBe(0);
    expect(Math.round(box.width)).toBe(320);
    expect(Math.round(box.height)).toBe(256);
    await noSidewaysScroll(page);
  });
});
