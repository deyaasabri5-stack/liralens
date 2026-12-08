import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { siteConfig } from "../../site.config";

// Story 7.7: fixed texts and trust pages in Arabic and Russian, on the fixture build
// (PUBLIC_LL_FIXTURE_LOCALES=ar,ru). The fixture copies (tests/fixtures/site-pages and site-fixed,
// D4) make About and Sources native in both, Privacy native in Arabic and held back in Russian by the
// file's own legal gate (D1), Terms native in Russian and unreviewed in Arabic, the Disclaimer native
// in both, the Outlook explanation native in Arabic and English in Russian, and the Outlook bands
// prose native in Arabic. The derived-rate captions stay unreviewed drafts, so they show English.
// Keep FIXTURE_ORIGIN in sync with FIXTURE_PORT in playwright.config.ts.
const FIXTURE_ORIGIN = "http://localhost:4323";
const fx = (path: string) => `${FIXTURE_ORIGIN}${path}`;
const SITE = siteConfig.siteUrl.replace(/\/+$/, "");

type Dict = Record<string, string>;
const readDict = (lang: string): Dict =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../src/i18n/${lang}.json`, import.meta.url)), "utf8"));
const DIR = { ar: "rtl", ru: "ltr" } as const;

/** The body of a file under tests/fixtures (`site-pages/…`, `site-fixed/…`) or src/content (anything else). */
const bodyOf = (path: string) =>
  readFileSync(
    fileURLToPath(new URL(/^site-/.test(path) ? `../fixtures/${path}` : `../../src/content/${path}`, import.meta.url)),
    "utf8",
  ).replace(/^---\n[\s\S]*?\n---\n/, "");
/** The first sentence of a draft's plain text (tags dropped), to find it on the page. */
const firstWords = (path: string, n = 4) =>
  bodyOf(path)
    .replace(/<[^>]+>/g, "")
    .trim()
    .split(/\s+/)
    .slice(0, n)
    // Markdown turns straight quotes into typographic ones: stop before the first word with one.
    .filter((w, i, all) => !all.slice(0, i + 1).some((x) => /['"]/.test(x)))
    .join(" ");
const firstWordsOrThrow = (path: string, n?: number) => {
  const words = firstWords(path, n);
  // An empty phrase would make every toContainText / not.toContainText below pass vacuously.
  if (words === "") throw new Error(`firstWords: no usable leading words in ${path}`);
  return words;
};

const alternatesOf = (page: Page) =>
  page
    .locator("head link[rel=alternate][hreflang]")
    .evaluateAll((els) => Object.fromEntries(els.map((el) => [el.getAttribute("hreflang"), el.getAttribute("href")])));

const hreflangSet = (id: string, langs: readonly string[]) => ({
  ...Object.fromEntries(langs.map((l) => [l, `${SITE}/${l}/${id}/`])),
  "x-default": `${SITE}/`,
});

/** The language an element is in: its own lang or its nearest ancestor's. */
const langOf = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => el.closest("[lang]")?.getAttribute("lang") ?? null);

/** Native trust pages: [lang, id, body container, the page's natives]. */
const NATIVE = [
  ["ar", "about", "[data-about]", ["tr", "en", "ar", "ru"]],
  ["ru", "about", "[data-about]", ["tr", "en", "ar", "ru"]],
  ["ar", "sources", "[data-sources-page]", ["tr", "en", "ar", "ru"]],
  ["ru", "sources", "[data-sources-page]", ["tr", "en", "ar", "ru"]],
  ["ar", "privacy", "[data-privacy]", ["tr", "ar"]],
  ["ru", "terms", "[data-terms]", ["tr", "ru"]],
] as const;

for (const [lang, id, container, natives] of NATIVE) {
  test(`native /${lang}/${id}/: the ${lang} body, no notice in main, own canonical and in hreflang`, async ({ page }) => {
    const res = await page.goto(fx(`/${lang}/${id}/`));
    expect(res?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    await expect(page.locator("html")).toHaveAttribute("dir", DIR[lang]);
    const body = page.locator(`${container} .content-page__body`);
    await expect(body).toContainText(firstWordsOrThrow(`site-pages/${id}/${lang}.md`));
    expect(await langOf(page, `${container} .content-page__body`)).toBe(lang);
    // No page-level notice (a section's own fixed text may still fall back, e.g. /ru/sources/ prose).
    await expect(page.locator("main > [data-translation-notice]")).toHaveCount(0);
    await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute("href", `${SITE}/${lang}/${id}/`);
    expect(await alternatesOf(page)).toEqual(hreflangSet(id, natives));
  });
}

/** Fallback trust pages: [lang, id, body container, shown language]. */
const FALLBACK = [
  // /ru/privacy/: reviewed, but its own legalReviewed is false (D1); EN is unreviewed in the fixture.
  ["ru", "privacy", "[data-privacy]", "tr"],
  // /ar/terms/: unreviewed; EN is unreviewed in the fixture.
  ["ar", "terms", "[data-terms]", "tr"],
] as const;

for (const [lang, id, container, shown] of FALLBACK) {
  test(`fallback /${lang}/${id}/: notice, then the ${shown} body marked lang and dir; canonical to /${shown}/, no hreflang`, async ({ page }) => {
    const res = await page.goto(fx(`/${lang}/${id}/`));
    expect(res?.status()).toBe(200);
    await expect(page.locator("html")).toHaveAttribute("lang", lang);
    const notice = page.locator("main > [data-translation-notice]");
    await expect(notice).toHaveCount(1);
    await expect(notice).toHaveAttribute("role", "status");
    const body = page.locator(`${container} .content-page__body`);
    await expect(body).toHaveAttribute("lang", shown);
    await expect(body).toHaveAttribute("dir", "ltr");
    await expect(body).toContainText(firstWordsOrThrow(`site-pages/${id}/${shown}.md`));
    // Never the unreviewed (or legally unreviewed) text.
    await expect(body).not.toContainText(firstWordsOrThrow(`site-pages/${id}/${lang}.md`));
    await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute("href", `${SITE}/${shown}/${id}/`);
    expect(await alternatesOf(page)).toEqual({});
  });
}

test.describe("the Outlook explanation (fixed text)", () => {
  test("/ar/outlook/usd/: native Arabic, no notice", async ({ page }) => {
    await page.goto(fx("/ar/outlook/usd/"));
    const section = page.locator("[data-outlook-explanation]");
    await expect(section.locator("[data-translation-notice]")).toHaveCount(0);
    const text = section.locator(".fixed-text:not([hidden])");
    await expect(text).toHaveAttribute("lang", "ar");
    await expect(text).toHaveAttribute("dir", "rtl");
    await expect(text).toContainText("لا أحد يستطيع التنبؤ بأسعار الصرف");
  });

  test("/ru/outlook/usd/: the notice, then the English explanation marked lang=en", async ({ page }) => {
    await page.goto(fx("/ru/outlook/usd/"));
    const section = page.locator("[data-outlook-explanation]");
    await expect(section.locator("[data-translation-notice]")).toHaveCount(1);
    const text = section.locator(".fixed-text:not([hidden])");
    await expect(text).toHaveAttribute("lang", "en");
    await expect(text).toContainText("Nobody can reliably predict exchange rates.");
    await expect(text).not.toContainText("Никто не может");
  });
});

test("/ar/sources/: the Outlook bands prose in Arabic with every BAND_CONFIG value filled in", async ({ page }) => {
  await page.goto(fx("/ar/sources/"));
  const prose = page.locator("[data-outlook-method-prose] .fixed-text");
  await expect(prose).toHaveAttribute("lang", "ar");
  await expect(page.locator("[data-outlook-method-prose] [data-translation-notice]")).toHaveCount(0);
  const text = (await prose.textContent()) ?? "";
  expect(text).not.toMatch(/[{}]/);
  // The settings table is built from BAND_CONFIG in the page language: every number in its window
  // and horizons rows is filled into the Arabic prose too.
  for (const key of ["window", "horizons"]) {
    const value = (await page.locator(`[data-outlook-setting="${key}"] td`).textContent()) ?? "";
    const numbers = value.match(/[0-9][0-9,.]*/g) ?? [];
    expect(numbers.length, key).toBeGreaterThan(0);
    for (const n of numbers) expect(text, `${key} ${n}`).toContain(n);
  }
  // Russian has no reviewed copy: it shows English, with the notice.
  await page.goto(fx("/ru/sources/"));
  await expect(page.locator("[data-outlook-method-prose] .fixed-text")).toHaveAttribute("lang", "en");
  await expect(page.locator("[data-outlook-method-prose] [data-translation-notice]")).toHaveCount(1);
});

/** The site footer's element children, as `line` / `disclaimer` / `other`. */
const footerChildren = (page: Page) =>
  page
    .locator("body > footer")
    .evaluate((footer) =>
      [...footer.children].map((el) =>
        el.hasAttribute("data-unofficial-translation") ? "line" : el.hasAttribute("data-disclaimer") ? "disclaimer" : "other",
      ),
    );

for (const lang of ["ar", "ru"] as const) {
  for (const path of ["", "about/", "outlook/usd/"]) {
    test(`/${lang}/${path}: the Disclaimer shows Turkish, then the native ${lang} translation, as the footer's last element`, async ({ page }) => {
      const dict = readDict(lang);
      await page.goto(fx(`/${lang}/${path}`));
      const disclaimer = page.locator("[data-disclaimer]");
      await expect(disclaimer).toHaveAttribute("aria-label", dict["Disclaimer.label"]!);
      const blocks = disclaimer.locator(".disclaimer__text");
      await expect(blocks).toHaveCount(2);
      await expect(blocks.nth(0)).toHaveAttribute("lang", "tr");
      await expect(blocks.nth(0)).toHaveAttribute("dir", "ltr");
      await expect(blocks.nth(0)).toContainText("Burada yer alan bilgiler genel niteliktedir.");
      await expect(blocks.nth(1)).toHaveAttribute("lang", lang);
      await expect(blocks.nth(1)).toHaveAttribute("dir", DIR[lang]);
      await expect(blocks.nth(1)).toContainText(firstWordsOrThrow(`fixed/disclaimer/${lang}.md`));
      await expect(disclaimer.locator("[data-translation-notice]")).toHaveCount(0);
      expect((await footerChildren(page)).at(-1)).toBe("disclaimer");
    });
  }
}

test.describe("inline derived-rate captions that fall back (D3)", () => {
  /** Opens a chip's picker and chooses `code` with the pointer. */
  async function choose(page: Page, side: "top" | "bottom", code: string) {
    await page.locator(`[data-field="${side}"] [data-chip]`).click();
    await page.locator(`#converter-${side}-list [data-code="${code}"]`).click();
  }

  for (const lang of ["ar", "ru"] as const) {
    test(`/${lang}/ Converter GBP→JOD: the English through-TRY and peg notes carry lang=en${lang === "ar" ? " dir=ltr" : ""}`, async ({ page }) => {
      await page.goto(fx(`/${lang}/`));
      await page.waitForLoadState("load");
      await expect(page.locator("[data-converter]")).toHaveAttribute("data-ready", "true");
      await choose(page, "top", "GBP");
      await choose(page, "bottom", "JOD");
      const notes = page.locator("[data-notes] p");
      await expect(notes).toHaveCount(3);
      const through = notes.filter({ hasText: "Calculated through TRY" });
      const peg = notes.filter({ hasText: "Calculated from USD/TRY and the official USD peg." });
      for (const note of [through, peg]) {
        await expect(note).toHaveAttribute("lang", "en");
        if (lang === "ar") await expect(note).toHaveAttribute("dir", "ltr");
        else expect(await note.getAttribute("dir")).toBeNull();
      }
      // The ECB "calculated" caption is an Interface Language string: no lang of its own.
      const own = notes.filter({ hasNotText: /Calculated (through|from USD)/ });
      await expect(own).toHaveCount(1);
      expect(await own.getAttribute("lang")).toBeNull();
    });

    test(`/${lang}/currency/jod/: the Crosshair's English peg line carries lang=en${lang === "ar" ? " dir=ltr" : " and no dir"}`, async ({ page }) => {
      await page.goto(fx(`/${lang}/currency/jod/`));
      const chart = page.locator("[data-rate-chart]").first();
      await expect(chart).toHaveAttribute("data-peg-lang", "en");
      await chart.scrollIntoViewIfNeeded();
      await expect(chart).toHaveAttribute("data-drawn-range", "1Y");
      await expect(chart).not.toHaveAttribute("aria-busy", "true");
      await chart.locator("[data-chart-plot]").focus();
      await page.keyboard.press("End");
      const lines = chart.locator("[data-chart-label] .rate-chart__label-line");
      const pegLine = lines.last();
      await expect(pegLine).toHaveText("Calculated from USD/TRY and the official USD peg.");
      await expect(pegLine).toHaveAttribute("lang", "en");
      if (lang === "ar") await expect(pegLine).toHaveAttribute("dir", "ltr");
      else expect(await pegLine.getAttribute("dir")).toBeNull();
      // The date, Rate and source lines are in the page language: no lang of their own.
      expect(await lines.first().getAttribute("lang")).toBeNull();
    });
  }

  test("/en/ Converter: a caption in the page's own language carries no lang", async ({ page }) => {
    await page.goto(fx("/en/"));
    await page.waitForLoadState("load");
    await expect(page.locator("[data-converter]")).toHaveAttribute("data-ready", "true");
    await choose(page, "top", "GBP");
    await choose(page, "bottom", "JOD");
    const notes = page.locator("[data-notes] p");
    await expect(notes).toHaveCount(3);
    for (const note of await notes.all()) expect(await note.getAttribute("lang")).toBeNull();
    await page.goto(fx("/en/currency/jod/"));
    expect(await page.locator("[data-rate-chart]").first().getAttribute("data-peg-lang")).toBeNull();
  });
});
