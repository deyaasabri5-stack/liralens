import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { siteConfig } from "../../site.config";
import { dirOf, enabledLocales } from "../../src/i18n/locales";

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

/** The exact visible placeholder sentence per language. Enabling a locale requires adding its line here. */
const SENTENCES: Record<string, string> = { tr: TR_SENTENCE, en: EN_SENTENCE };
const NOT_FOUND: Record<string, string> = {
  tr: "Bu sayfa yok ya da kaldırıldı.",
  en: "This page doesn't exist or was removed.",
};
const HOME_TITLES: Record<string, string> = { tr: "Ana sayfa · Lira Lens", en: "Home · Lira Lens" };
const NATIVE_NAMES: Record<string, string> = { tr: "Türkçe", en: "English" };

/** `table[lang]`, failing loudly when an enabled locale has no expected value yet. */
function expected(table: Record<string, string>, lang: string): string {
  const value = table[lang];
  if (!value) throw new Error(`placeholder.spec.ts has no expected text for enabled locale "${lang}"`);
  return value;
}

const DEFAULT = siteConfig.locales.default;
const pages = enabledLocales().map(({ code, dir }) => ({ path: `/${code}/`, lang: code, dir }));

for (const { path, lang, dir } of pages) {
  test.describe(path, () => {
    test("renders the placeholder in the right language", async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("html")).toHaveAttribute("dir", dir);
      await expect(page).toHaveTitle(expected(HOME_TITLES, lang));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Lira Lens");
      await expect(page.locator("main > p")).toHaveText(expected(SENTENCES, lang));
    });

    test("has no WCAG 2.1 A/AA violations", async ({ page }) => {
      await page.goto(path);
      await expectNoAxeViolations(page);
    });
  });
}

test.describe("/ with JavaScript", () => {
  test("redirects to a language home", async ({ page }) => {
    await page.goto("/");
    await page.waitForURL(/\/(tr|en)\/$/);
  });
});

// With JavaScript, / redirects (Story 1.10); these check the no-JS language picker itself. Blocking
// the root script leaves the page as a no-JS visitor sees it, while axe can still run in it.
test.describe("/", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("**/_astro/index.astro_astro_type_script_*.js", (route) => route.abort());
  });

  test("returns 200 and links to both languages", async ({ page }) => {
    const response = await page.goto("/");
    expect(response?.status()).toBe(200);
    // Scoped to <main>: the shell's wordmark and Navigation bar also link to the home page.
    await expect(page.locator('main a[href="/tr/"]')).toBeVisible();
    await expect(page.locator('main a[href="/en/"]')).toBeVisible();
  });

  test("sets the page language and labels each language link in its own language", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("lang", DEFAULT);
    await expect(page.locator("html")).toHaveAttribute("dir", dirOf(DEFAULT));
    for (const { code } of enabledLocales()) {
      const link = page.getByRole("main").getByRole("link", { name: expected(NATIVE_NAMES, code), exact: true });
      await expect(link).toHaveAttribute("href", `/${code}/`);
      await expect(link).toHaveAttribute("lang", code);
      await expect(link).toHaveAttribute("hreflang", code);
    }
  });

  test("has no WCAG 2.1 A/AA violations", async ({ page }) => {
    await page.goto("/");
    await expectNoAxeViolations(page);
  });
});

// astro preview does not apply not_found_handling, so the 404 page is loaded directly. The
// localized not-found pages and HTTP statuses are covered in seo.spec.ts.
test.describe("404 page", () => {
  test("shows the Turkish and English lines", async ({ page }) => {
    await page.goto("/404.html");
    await expect(page.getByText("Bu sayfa yok ya da kaldırıldı.")).toBeVisible();
    await expect(page.getByText("This page doesn't exist or was removed.")).toBeVisible();
  });

  test("sets the page language and marks each other-language line", async ({ page }) => {
    await page.goto("/404.html");
    await expect(page.locator("html")).toHaveAttribute("lang", DEFAULT);
    await expect(page.locator("html")).toHaveAttribute("dir", dirOf(DEFAULT));
    for (const { code, dir } of enabledLocales().filter((l) => l.code !== DEFAULT)) {
      const line = page.getByText(expected(NOT_FOUND, code), { exact: true });
      await expect(line).toHaveAttribute("lang", code);
      await expect(line).toHaveAttribute("dir", dir);
    }
  });

  test("has no WCAG 2.1 A/AA violations", async ({ page }) => {
    await page.goto("/404.html");
    await expectNoAxeViolations(page);
  });
});
