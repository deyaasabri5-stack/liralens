import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const TR_SENTENCE =
  "Lira Lens, resmî kurları kaynağı ve tarihiyle göstermek için yakında burada olacak.";
const EN_SENTENCE =
  "Lira Lens will soon be here to show official lira rates, each with its source and date.";

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`),
  ).toEqual([]);
}

const pages = [
  { path: "/tr/", lang: "tr", sentence: TR_SENTENCE },
  { path: "/en/", lang: "en", sentence: EN_SENTENCE },
] as const;

for (const { path, lang, sentence } of pages) {
  test.describe(path, () => {
    test("renders the placeholder in the right language", async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page).toHaveTitle("Lira Lens");
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lira Lens");
      await expect(page.locator("main p")).toHaveText(sentence);
    });

    test("has no WCAG 2.1 A/AA violations", async ({ page }) => {
      await page.goto(path);
      await expectNoAxeViolations(page);
    });
  });
}

test.describe("/", () => {
  test("returns 200 and links to both languages", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    await expect(page.locator('a[href="/tr/"]')).toBeVisible();
    await expect(page.locator('a[href="/en/"]')).toBeVisible();
  });

  test("has no WCAG 2.1 A/AA violations", async ({ page }) => {
    await page.goto("/");
    await expectNoAxeViolations(page);
  });
});

// astro preview does not apply not_found_handling, so the 404 page is loaded directly.
test.describe("404 page", () => {
  test("shows the Turkish and English lines", async ({ page }) => {
    await page.goto("/404.html");
    await expect(page.getByText("Aradığınız sayfa bulunamadı.")).toBeVisible();
    await expect(page.getByText("The page you are looking for was not found.")).toBeVisible();
  });

  test("has no WCAG 2.1 A/AA violations", async ({ page }) => {
    await page.goto("/404.html");
    await expectNoAxeViolations(page);
  });
});
