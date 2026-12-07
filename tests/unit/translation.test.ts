import { describe, expect, it } from "vitest";
import { FALLBACK_CHAINS, hasPublishableBase, noticeSwitchTarget, resolveTranslation, type ContentLang, type TranslationItem } from "../../src/lib/content/translation";

type Body = { body: string };
const entry = (body: string, publishable = true) => ({ publishable, body });

describe("resolveTranslation()", () => {
  it("both published: returns the requested language without fallback", () => {
    const item: TranslationItem<Body> = { tr: entry("tr"), en: entry("en") };
    expect(resolveTranslation(item, "en")).toEqual({ value: entry("en"), shownLang: "en", fallback: false });
    expect(resolveTranslation(item, "tr")).toEqual({ value: entry("tr"), shownLang: "tr", fallback: false });
  });

  it("requested unpublished: falls back en → tr", () => {
    const item: TranslationItem<Body> = { tr: entry("tr"), en: entry("en", false) };
    expect(resolveTranslation(item, "en")).toEqual({ value: entry("tr"), shownLang: "tr", fallback: true });
  });

  it("requested missing: falls back en → tr and tr → en", () => {
    expect(resolveTranslation<Body>({ tr: entry("tr") }, "en")).toEqual({
      value: entry("tr"),
      shownLang: "tr",
      fallback: true,
    });
    expect(resolveTranslation<Body>({ en: entry("en") }, "tr")).toEqual({
      value: entry("en"),
      shownLang: "en",
      fallback: true,
    });
  });

  it.each(["ar", "ru"] as const)("%s: goes through en, then tr", (lang) => {
    expect(resolveTranslation<Body>({ tr: entry("tr") }, lang)).toEqual({
      value: entry("tr"),
      shownLang: "tr",
      fallback: true,
    });
    expect(resolveTranslation<Body>({ tr: entry("tr"), en: entry("en") }, lang)).toEqual({
      value: entry("en"),
      shownLang: "en",
      fallback: true,
    });
    expect(resolveTranslation<Body>({ tr: entry("tr"), [lang]: entry(lang) }, lang)).toEqual({
      value: entry(lang),
      shownLang: lang,
      fallback: false,
    });
  });

  it("never shows a language outside the chain (tr does not fall back to ar or ru)", () => {
    expect(resolveTranslation<Body>({ ar: entry("ar"), ru: entry("ru") }, "tr")).toBeNull();
    expect(resolveTranslation<Body>({ ru: entry("ru") }, "ar")).toBeNull();
  });

  it("neither publishable: returns null", () => {
    expect(resolveTranslation<Body>({ tr: entry("tr", false), en: entry("en", false) }, "en")).toBeNull();
    expect(resolveTranslation<Body>({}, "tr")).toBeNull();
  });

  it("throws for an unknown language", () => {
    expect(() => resolveTranslation({}, "de" as ContentLang)).toThrow(/unknown content language "de"/);
    expect(() => resolveTranslation({}, "toString" as ContentLang)).toThrow(/unknown content language/);
  });
});

describe("noticeSwitchTarget() (Story 7.4)", () => {
  it.each([
    // [requested, shown, link target]
    ["tr", "en", "en"],
    ["en", "tr", "tr"],
    ["ar", "en", "tr"],
    ["ru", "en", "tr"],
    ["ar", "tr", "tr"],
    ["ru", "tr", "tr"],
  ] as const)("%s showing %s links to %s", (lang, shown, target) => {
    expect(noticeSwitchTarget(lang, shown)).toBe(target);
  });

  it("falls back to the shown language when it is the requested one or outside the chain", () => {
    for (const lang of ["tr", "en", "ar", "ru"] as const) {
      for (const shown of ["tr", "en", "ar", "ru"] as const) {
        const target = noticeSwitchTarget(lang, shown);
        if (shown === lang || !FALLBACK_CHAINS[lang].includes(shown)) expect(target).toBe(shown);
        // Never the requested language itself, unless it is also the shown one.
        if (shown !== lang) expect(target).not.toBe(lang);
      }
    }
  });

  it("throws for an unknown language", () => {
    expect(() => noticeSwitchTarget("de" as ContentLang, "en")).toThrow(/unknown content language "de"/);
  });
});

describe("neither English nor Turkish publishable (Story 7.4)", () => {
  it("an item with only a reviewed ar or ru entry resolves to null in every language", () => {
    for (const only of ["ar", "ru"] as const) {
      for (const lang of ["tr", "en", "ar", "ru"] as ContentLang[]) {
        expect(resolveTranslation<Body>({ [only]: entry(only), tr: entry("tr", false), en: entry("en", false) }, lang)).toBeNull();
      }
      // The requested language itself is reviewed, and still nothing is shown.
      expect(resolveTranslation<Body>({ [only]: entry(only) }, only)).toBeNull();
    }
  });

  it("hasPublishableBase(): English or Turkish publishable, own keys only", () => {
    expect(hasPublishableBase({ en: entry("en") })).toBe(true);
    expect(hasPublishableBase({ tr: entry("tr") })).toBe(true);
    expect(hasPublishableBase({ ar: entry("ar") })).toBe(false);
    expect(hasPublishableBase({ ru: entry("ru") })).toBe(false);
    expect(hasPublishableBase({ tr: entry("tr", false), en: entry("en", false), ar: entry("ar") })).toBe(false);
    expect(hasPublishableBase({})).toBe(false);
    // An inherited key is ignored.
    const inherited = Object.create({ tr: entry("tr"), en: entry("en") }) as TranslationItem<Body>;
    expect(hasPublishableBase(inherited)).toBe(false);
    expect(hasPublishableBase({ toString: entry("x") } as unknown as TranslationItem<Body>)).toBe(false);
  });
});
