import { describe, expect, it } from "vitest";
import en from "../../src/i18n/en.json";
import tr from "../../src/i18n/tr.json";
import { keyParityErrors, placeholdersOf, t, type MessageKey } from "../../src/i18n/t";
import type { Locale } from "../../site.config";

describe("t()", () => {
  it("returns the label in each language", () => {
    expect(t("en", "Home.title")).toBe("The lira today");
    expect(t("tr", "Home.title")).toBe("Liranın bugünü");
  });

  it("throws on a missing key and never returns the raw key", () => {
    expect(() => t("en", "Nope.x" as MessageKey)).toThrow(/missing i18n key "Nope.x"/);
  });

  it("does not resolve inherited object properties as keys", () => {
    expect(() => t("en", "toString" as MessageKey)).toThrow(/missing i18n key/);
  });

  it("throws for a locale without a dictionary", () => {
    expect(() => t("de" as Locale, "Site.name")).toThrow(/no dictionary for locale "de"/);
  });

  it("has Arabic and Russian labels (Story 7.2)", () => {
    expect(t("ar", "Home.title")).toBe("الليرة اليوم");
    expect(t("ru", "Home.title")).toBe("Лира сегодня");
    expect(t("ar", "TranslationNotice.notYet", { language: t("ar", "LanguageName.ar") })).toBe(
      "غير متاحة بعد باللغة \u2068العربية\u2069.",
    );
    expect(t("ru", "Stale.banner", { date: "27 ноября 2026" })).toBe(
      "Курсы могут быть устаревшими. Последний официальный курс: 27 ноября 2026.",
    );
  });

  it("isolates every filled value in Arabic only (Story 7.6, D2)", () => {
    const vars = { pair: "USD/TRY", pct: "+2.1%", date: "26 Nov" };
    const ar = t("ar", "Change.rose", vars);
    for (const v of Object.values(vars)) expect(ar).toContain(`\u2068${v}\u2069`);
    for (const lang of ["en", "tr", "ru"] as const) {
      expect(t(lang, "Change.rose", vars)).not.toMatch(/[\u2066-\u2069]/);
    }
    // A value that is itself an isolated value is not wrapped twice.
    const inner = t("ar", "LanguageName.ar", undefined);
    const once = `\u2068${inner}\u2069`;
    const outer = t("ar", "TranslationNotice.notYet", { language: once });
    expect(outer).toContain(once);
    expect(outer).not.toContain(`\u2068${once}\u2069`);
    // A nested t() result holding its own isolates is wrapped once as a whole.
    const nested = t("ar", "Change.vs", { date: "26 Nov" });
    expect(nested).toContain("\u206826 Nov\u2069");
    const wrapped = t("ar", "TranslationNotice.notYet", { language: nested });
    expect(wrapped).toContain(`\u2068${nested}\u2069`);
    expect(wrapped).not.toContain(`\u2068\u2068${nested}`);
  });

  it("leaves values bare in Arabic with { isolate: false }", () => {
    expect(t("ar", "Change.vs", { date: "26 Nov" }, { isolate: false })).not.toMatch(/[\u2066-\u2069]/);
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
