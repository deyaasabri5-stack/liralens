import { describe, expect, it } from "vitest";
import en from "../../src/i18n/en.json";
import tr from "../../src/i18n/tr.json";
import { keyParityErrors, placeholdersOf, t, type MessageKey } from "../../src/i18n/t";
import type { Locale } from "../../site.config";

describe("t()", () => {
  it("returns the label in each language", () => {
    expect(t("en", "Placeholder.comingSoon")).toBe(
      "Lira Lens will soon be here to show official lira rates, each with its source and date.",
    );
    expect(t("tr", "Placeholder.comingSoon")).toBe(
      "Lira Lens, resmî kurları kaynağı ve tarihiyle göstermek için yakında burada olacak.",
    );
  });

  it("throws on a missing key and never returns the raw key", () => {
    expect(() => t("en", "Nope.x" as MessageKey)).toThrow(/missing i18n key "Nope.x"/);
  });

  it("does not resolve inherited object properties as keys", () => {
    expect(() => t("en", "toString" as MessageKey)).toThrow(/missing i18n key/);
  });

  it("throws for a locale without a dictionary", () => {
    expect(() => t("ar" as Locale, "Site.name")).toThrow(/no dictionary for locale "ar"/);
  });

  it("fills {name} placeholders from vars", () => {
    expect(t("tr", "TranslationNotice.notYet", { language: t("tr", "LanguageName.tr") })).toBe("Henüz Türkçe değil.");
    expect(t("tr", "TranslationNotice.showOther", { language: t("tr", "LanguageName.en") })).toBe(
      "İngilizce gösteriliyor.",
    );
    expect(t("en", "TranslationNotice.notYet", { language: t("en", "LanguageName.tr") })).toBe(
      "Not yet available in Turkish.",
    );
    expect(t("en", "TranslationNotice.showOther", { language: t("en", "LanguageName.en") })).toBe("Showing English.");
  });

  it("throws when a placeholder has no value, naming it", () => {
    expect(() => t("en", "TranslationNotice.notYet")).toThrow(/missing value for \{language\}.*TranslationNotice\.notYet/);
    expect(() => t("en", "TranslationNotice.notYet", { other: "x" })).toThrow(/\{language\}/);
    expect(() => t("en", "TranslationNotice.notYet", { toString: "x" } as never)).toThrow(/\{language\}/);
  });

  it("leaves labels without placeholders unchanged, with or without vars", () => {
    expect(t("en", "Site.name", { language: "x" })).toBe("Lira Lens");
    expect(t("en", "Disclaimer.label")).toBe("Disclaimer");
  });
});

describe("placeholder parity", () => {
  it("placeholdersOf lists each name once, sorted", () => {
    expect(placeholdersOf("{b} and {a} and {b}")).toEqual(["a", "b"]);
    expect(placeholdersOf("none here")).toEqual([]);
  });

  it("the shipped dictionaries agree", () => {
    expect(keyParityErrors(en, { tr })).toEqual([]);
  });

  it("fails naming the key when a locale drops or renames a placeholder", () => {
    expect(keyParityErrors(en, { tr: { ...tr, "TranslationNotice.notYet": "Henüz değil." } })).toEqual([
      'tr.json key "TranslationNotice.notYet" has placeholders {} but en.json has {language}',
    ]);
    expect(keyParityErrors(en, { tr: { ...tr, "TranslationNotice.notYet": "Henüz {dil} değil." } })).toEqual([
      'tr.json key "TranslationNotice.notYet" has placeholders {dil} but en.json has {language}',
    ]);
  });

  it("fails when a locale adds a placeholder the reference lacks", () => {
    expect(keyParityErrors(en, { tr: { ...tr, "Site.name": "{x}" } })).toEqual([
      'tr.json key "Site.name" has placeholders {x} but en.json has {}',
    ]);
  });
});
