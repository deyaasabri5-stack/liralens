import { describe, expect, it } from "vitest";
import { siteConfig } from "../../site.config";
import { browserLocale, rootLocale, suggestedLocale } from "../../src/i18n/preference";

describe("browserLocale", () => {
  it("takes the first entry whose primary subtag is enabled", () => {
    expect(browserLocale(["en-US"])).toBe("en");
    expect(browserLocale(["tr-TR", "en"])).toBe("tr");
    expect(browserLocale(["de-DE", "en"])).toBe("en");
    expect(browserLocale(["EN-gb"])).toBe("en");
    expect(browserLocale(["TR"])).toBe("tr");
  });

  it("skips disabled and unknown languages", () => {
    expect(browserLocale(["de-DE"])).toBeNull();
    expect(browserLocale(["ar-SA", "ru"])).toBeNull();
    expect(browserLocale(["ar", "tr"])).toBe("tr");
    expect(browserLocale([])).toBeNull();
    expect(browserLocale(["", "x"])).toBeNull();
  });
});

describe("rootLocale", () => {
  it("prefers the remembered language over the browser", () => {
    expect(rootLocale("en", ["tr-TR"])).toBe("en");
    expect(rootLocale("tr", ["en-US"])).toBe("tr");
  });

  it("falls back to the browser language", () => {
    expect(rootLocale(null, ["en-US"])).toBe("en");
    expect(rootLocale(null, ["de-DE", "en"])).toBe("en");
  });

  it("falls back to the default language", () => {
    expect(rootLocale(null, ["de-DE"])).toBe(siteConfig.locales.default);
    expect(rootLocale(null, [])).toBe("tr");
  });
});

describe("suggestedLocale", () => {
  it("suggests the remembered language on a page in another language", () => {
    expect(suggestedLocale("en", "tr", ["en-US"], false)).toBe("tr");
  });

  it("suggests the browser language when nothing is remembered", () => {
    expect(suggestedLocale("tr", null, ["en-US"], false)).toBe("en");
    expect(suggestedLocale("tr", null, ["de-DE", "en"], false)).toBe("en");
  });

  it("is null when the page is already in the preferred language", () => {
    expect(suggestedLocale("en", "en", ["tr-TR"], false)).toBeNull();
    expect(suggestedLocale("tr", null, ["tr-TR"], false)).toBeNull();
  });

  it("is null when nothing is preferred", () => {
    expect(suggestedLocale("tr", null, ["de-DE"], false)).toBeNull();
    expect(suggestedLocale("en", null, [], false)).toBeNull();
  });

  it("is null once dismissed", () => {
    expect(suggestedLocale("en", "tr", ["tr-TR"], true)).toBeNull();
  });
});
