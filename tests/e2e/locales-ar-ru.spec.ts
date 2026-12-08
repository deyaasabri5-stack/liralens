import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { siteConfig } from "../../site.config";
import { TEMPLATES } from "./a11y-helpers";

// Story 7.2: Arabic and Russian interface labels and locale enablement. The fixture build
// (PUBLIC_LL_FIXTURE_LOCALES=ar,ru in playwright.config.ts) has every Content Page under /ar/ and
// /ru/; the real build (dist/, served on the default baseURL) has none. Keep FIXTURE_ORIGIN in sync
// with FIXTURE_PORT in playwright.config.ts.
const FIXTURE_ORIGIN = "http://localhost:4323";
const DIST = fileURLToPath(new URL("../../dist/", import.meta.url));
const DIST_FIXTURES = fileURLToPath(new URL("../../dist-fixtures/", import.meta.url));

/** The text of every built script under `{dist}_astro/`. */
const builtScripts = (dist: string) =>
  readdirSync(`${dist}_astro`)
    .filter((f) => f.endsWith(".js"))
    .map((f) => readFileSync(`${dist}_astro/${f}`, "utf8"))
    .join("\n");

type Dict = Record<string, string>;
const readDict = (lang: string): Dict =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../src/i18n/${lang}.json`, import.meta.url)), "utf8"));
const EN = readDict("en");
const LANGS = [
  { code: "ar", dir: "rtl", dict: readDict("ar") },
  { code: "ru", dir: "ltr", dict: readDict("ru") },
] as const;

/**
 * Collects uncaught page errors and console errors. Story 8.2: the fixture build's Umami beacon never
 * loads (playwright.config.ts maps its host to NOTFOUND), so the browser's own load-failure line for
 * that one URL is not ours.
 */
function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (msg) => {
    if (msg.location().url.startsWith(`${siteConfig.umami.origin}/`)) return;
    if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
  });
  return errors;
}

for (const { code, dir, dict } of LANGS) {
  test.describe(`/${code}/ in the fixture build`, () => {
    for (const template of TEMPLATES) {
      test(`/${code}/${template} returns 200 with lang="${code}" dir="${dir}", one h1 and the localized title pattern`, async ({
        page,
      }) => {
        const errors = trackErrors(page);
        const res = await page.goto(`${FIXTURE_ORIGIN}/${code}/${template}`);
        expect(res?.status()).toBe(200);
        await expect(page.locator("html")).toHaveAttribute("lang", code);
        await expect(page.locator("html")).toHaveAttribute("dir", dir);
        await expect(page.locator("h1")).toHaveCount(1);
        expect((await page.locator("h1").innerText()).trim()).not.toBe("");
        const title = await page.title();
        expect(title === dict["Site.name"] || title.endsWith(` · ${dict["Site.name"]}`), title).toBe(true);
        // The logo stays the Latin wordmark; the shell speaks the page language.
        await expect(page.locator("header .wordmark")).toHaveText("Lira Lens");
        await expect(page.getByRole("navigation", { name: dict["Nav.main"], exact: true })).toBeVisible();
        await page.waitForLoadState("networkidle");
        expect(errors).toEqual([]);
      });
    }

    test(`Home, Currencies and the Converter show ${code} labels, not English ones`, async ({ page }) => {
      await page.goto(`${FIXTURE_ORIGIN}/${code}/`);
      await expect(page.locator("h1")).toHaveText(dict["Home.title"]!);
      await expect(page).toHaveTitle(`${dict["Home.title"]} · Lira Lens`);
      await expect(page.locator("#converter-title")).toHaveText(dict["Converter.title"]!);
      const nav = page.getByRole("navigation", { name: dict["Nav.main"], exact: true });
      await expect(nav).toContainText(dict["Nav.home"]!);
      await expect(nav).not.toContainText(EN["Nav.home"]!);
      await expect(nav).not.toContainText(EN["Nav.charts"]!);
      await expect(page.locator("footer")).toContainText(dict["Footer.privacy"]!);
      await expect(page.locator("footer")).not.toContainText(EN["Footer.terms"]!);

      await page.goto(`${FIXTURE_ORIGIN}/${code}/currencies/`);
      await expect(page.locator("h1")).toHaveText(dict["Currencies.title"]!);
      await expect(page).toHaveTitle(`${dict["Currencies.title"]} · Lira Lens`);
      await expect(page.locator("main")).not.toContainText(EN["Currencies.comingLater"]!);
    });

    test(`the Language switcher on /${code}/currencies/ lists 4 languages, with /ar/ and /ru/ links`, async ({ page }) => {
      await page.goto(`${FIXTURE_ORIGIN}/${code}/currencies/`);
      const links = page.locator(".lang-switcher a[hreflang]");
      await expect(links).toHaveCount(4);
      expect(await links.evaluateAll((els) => els.map((el) => el.getAttribute("href")))).toEqual([
        "/tr/currencies/",
        "/en/currencies/",
        "/ar/currencies/",
        "/ru/currencies/",
      ]);
    });

    // Story 7.7: About is native in AR/RU in the fixture build; /ar/terms/ (unreviewed) and /ru/privacy/
    // (its own legal review pending) are the fallback trust pages.
    const fallbackPage = code === "ar" ? "terms" : "privacy";
    test(`/${code}/${fallbackPage}/ (no publishable ${code} text) falls back and shows the TranslationNotice`, async ({ page }) => {
      const errors = trackErrors(page);
      await page.goto(`${FIXTURE_ORIGIN}/${code}/${fallbackPage}/`);
      const notice = page.locator("[data-translation-notice]");
      await expect(notice).toBeVisible();
      await expect(notice).toContainText(dict["TranslationNotice.notYet"]!.replace("{language}", code === "ar" ? `\u2068${dict[`LanguageName.${code}`]!}\u2069` : dict[`LanguageName.${code}`]!));
      expect(errors).toEqual([]);
    });

    test(`/${code}/404.html is localized with Home and Currencies links`, async ({ page }) => {
      const errors = trackErrors(page);
      const res = await page.goto(`${FIXTURE_ORIGIN}/${code}/404.html`);
      expect(res?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", code);
      await expect(page.locator("html")).toHaveAttribute("dir", dir);
      await expect(page.locator("h1")).toHaveText(dict["NotFound.title"]!);
      await expect(page.locator("main")).toContainText(dict["NotFound.body"]!);
      await expect(page).toHaveTitle(`${dict["NotFound.title"]} · Lira Lens`);
      const main = page.locator("main");
      await expect(main.getByRole("link", { name: dict["Nav.home"], exact: true })).toHaveAttribute("href", `/${code}/`);
      await expect(main.getByRole("link", { name: dict["Currencies.title"], exact: true })).toHaveAttribute(
        "href",
        `/${code}/currencies/`,
      );
      await expect(page.locator("header .wordmark")).toHaveText("Lira Lens");
      expect(errors).toEqual([]);
    });
  });
}

test.describe("built scripts", () => {
  const samples = (dict: Dict) => [dict["Home.title"]!, dict["Picker.none"]!, dict["Chart.noExplanation"]!];

  test("the real build's scripts hold no Arabic or Russian dictionary text", () => {
    const js = builtScripts(DIST);
    expect(js).toContain(EN["Picker.none"]!);
    for (const { code, dict } of LANGS) for (const text of samples(dict)) expect(js.includes(text), `${code}: ${text}`).toBe(false);
  });

  test("the fixture build's scripts carry the Arabic and Russian dictionaries", () => {
    const js = builtScripts(DIST_FIXTURES);
    for (const { code, dict } of LANGS) for (const text of samples(dict)) expect(js.includes(text), `${code}: ${text}`).toBe(true);
  });
});

test.describe("real build", () => {
  test("has no /ar/ or /ru/ pages", async ({ page }) => {
    expect(existsSync(`${DIST}ar`)).toBe(false);
    expect(existsSync(`${DIST}ru`)).toBe(false);
    for (const code of ["ar", "ru"]) {
      const res = await page.goto(`/${code}/`);
      expect(res?.status(), code).toBe(404);
    }
  });
});
