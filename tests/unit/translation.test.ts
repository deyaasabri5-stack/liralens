import { describe, expect, it } from "vitest";
import { resolveTranslation, type ContentLang, type TranslationItem } from "../../src/lib/content/translation";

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
