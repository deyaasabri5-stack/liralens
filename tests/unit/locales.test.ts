import { describe, expect, it } from "vitest";
import { siteConfig } from "../../site.config";
import { LOCALES, dirOf, enabledLocales, isEnabledLocale } from "../../src/i18n/locales";

describe("locale table", () => {
  it("describes tr, en, ar and ru with their directions", () => {
    expect(LOCALES.map((l) => [l.code, l.dir])).toEqual([
      ["tr", "ltr"],
      ["en", "ltr"],
      ["ar", "rtl"],
      ["ru", "ltr"],
    ]);
    expect(dirOf("ar")).toBe("rtl");
    expect(dirOf("tr")).toBe("ltr");
  });

  it("has a native name for every locale", () => {
    for (const l of LOCALES) expect(l.nativeName.trim()).not.toBe("");
  });

  it("enables only the locales in site.config", () => {
    expect(enabledLocales().map((l) => l.code)).toEqual(siteConfig.locales.enabled);
    for (const { code } of LOCALES) {
      expect(isEnabledLocale(code), code).toBe((siteConfig.locales.enabled as readonly string[]).includes(code));
    }
  });

  it("site.config default is enabled and every enabled locale is in the table", () => {
    const codes: readonly string[] = LOCALES.map((l) => l.code);
    const enabled: readonly string[] = siteConfig.locales.enabled;
    expect(enabled).toContain(siteConfig.locales.default);
    for (const code of enabled) expect(codes, code).toContain(code);
    expect(new Set(enabled).size).toBe(enabled.length);
  });

  it("throws for a code outside the table", () => {
    expect(() => dirOf("de")).toThrow(/not in the locale table/);
  });
});
