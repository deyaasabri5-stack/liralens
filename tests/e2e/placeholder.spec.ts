import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { siteConfig } from "../../site.config";
import { dirOf, enabledLocales } from "../../src/i18n/locales";

async function expectNoAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    results.violations.map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes)`),
  ).toEqual([]);
}

/** The Home h1 per language (Story 1.17). Enabling a locale requires adding its line here. */
const HOME_H1: Record<string, string> = { tr: "Liranın bugünü", en: "The lira today", ar: "الليرة اليوم", ru: "Лира сегодня" };
const NOT_FOUND: Record<string, string> = {
  tr: "Bu sayfa yok ya da kaldırıldı.",
  en: "This page doesn't exist or was removed.",
  ar: "هذه الصفحة غير موجودة أو أُزيلت.",
  ru: "Такой страницы нет, или она была удалена.",
};
const HOME_TITLES: Record<string, string> = { tr: "Liranın bugünü · Lira Lens", en: "The lira today · Lira Lens", ar: "الليرة اليوم · Lira Lens", ru: "Лира сегодня · Lira Lens" };
const NATIVE_NAMES: Record<string, string> = { tr: "Türkçe", en: "English", ar: "العربية", ru: "Русский" };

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
    test("renders Home in the right language", async ({ page }) => {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("html")).toHaveAttribute("dir", dir);
      await expect(page).toHaveTitle(expected(HOME_TITLES, lang));
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(expected(HOME_H1, lang));
      // The Story 1.1 placeholder sentence is gone.
      await expect(page.locator("main")).not.toContainText(/yakında burada olacak|will soon be here/);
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
