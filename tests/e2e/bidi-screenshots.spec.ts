import { expect, test, type Page } from "@playwright/test";

// Story 7.6 (D9): bidi screenshot baselines on fixture Arabic pages, light and dark: the Change
// badge, the Converter result with its caption, the Crosshair label and the chart source caption.
// The baselines (tests/e2e/bidi-screenshots.spec.ts-snapshots/, platform-suffixed by Playwright) are
// agent-generated and need a human visual check before they count as approved. Regenerate with
// `npx playwright test tests/e2e/bidi-screenshots.spec.ts --update-snapshots`.
// Keep FIXTURE_ORIGIN in sync with FIXTURE_PORT in playwright.config.ts.
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
const SCHEMES = ["light", "dark"] as const;
const SHOT = { animations: "disabled", caret: "hide" } as const;

/** Waits until the page and its web fonts (the Arabic font) have loaded. */
async function settle(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

// Only macOS (-chromium-darwin) baselines are committed; CI (ubuntu-latest) has none yet.
test.skip(process.platform !== "darwin", "bidi screenshot baselines exist only for chromium-darwin; Linux baselines are not generated yet");

for (const scheme of SCHEMES) {
  test.describe(`Arabic bidi screenshots (${scheme})`, () => {
    test.use({ colorScheme: scheme, viewport: { width: 1280, height: 800 } });

    test("Change badge", async ({ page }) => {
      await page.goto(fx("/ar/currency/usd/"));
      await settle(page);
      await expect(page.locator(".change-badge")).toHaveScreenshot(`change-badge-${scheme}.png`, SHOT);
    });

    test("Converter result and caption", async ({ page }) => {
      await page.goto(fx("/ar/"));
      await expect(page.locator("[data-converter]")).toHaveAttribute("data-ready", "true");
      await settle(page);
      const result = (await page.locator("[data-result]").boundingBox())!;
      const caption = (await page.locator("[data-caption]").boundingBox())!;
      const x = Math.min(result.x, caption.x);
      const y = Math.min(result.y, caption.y);
      const clip = {
        x,
        y,
        width: Math.max(result.x + result.width, caption.x + caption.width) - x,
        height: Math.max(result.y + result.height, caption.y + caption.height) - y,
      };
      await expect(page).toHaveScreenshot(`converter-result-${scheme}.png`, { ...SHOT, clip });
    });

    test("Crosshair label and chart source caption", async ({ page }) => {
      await page.goto(fx("/ar/currency/usd/"));
      const chart = page.locator("[data-rate-chart]");
      await chart.scrollIntoViewIfNeeded();
      await expect(chart).toHaveAttribute("data-drawn-range", "1Y");
      await expect(chart).toHaveAttribute("data-large-moves", "done");
      await settle(page);
      await page.locator("[data-chart-plot]").focus();
      await page.keyboard.press("End");
      const label = page.locator("[data-chart-label]");
      await expect(label).toBeVisible();
      await expect(label).toHaveScreenshot(`crosshair-label-${scheme}.png`, SHOT);
      await expect(page.locator("[data-chart-source-caption]")).toHaveScreenshot(`chart-source-caption-${scheme}.png`, SHOT);
    });
  });
}
