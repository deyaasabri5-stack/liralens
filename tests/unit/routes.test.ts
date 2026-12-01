import { describe, expect, it } from "vitest";
import { CURRENCIES } from "../../src/lib/currencies";
import {
  alternatePath,
  currenciesPath,
  currencyPath,
  currencyPathPrefix,
  eventPath,
  homePath,
  homeSectionLinks,
  pathLocale,
  largeMovesDataPath,
  ratesDataPath,
} from "../../src/lib/routes";
import { homeTeasers } from "../../src/lib/home";
import type { Locale } from "../../site.config";

describe("routes", () => {
  it("builds Event paths (Story 2.6)", () => {
    expect(eventPath("en", "2023-06-tcmb-rate-decision")).toBe("/en/events/2023-06-tcmb-rate-decision/");
    expect(eventPath("tr", "x")).toBe("/tr/events/x/");
    for (const bad of ["", "Foo", "a_b", "a--b", "-a", "a/b", "../x", "a b"]) {
      expect(() => eventPath("en", bad)).toThrow(/not a kebab-case Event id/);
    }
    expect(() => eventPath("ar" as Locale, "x")).toThrow();
  });

  it("builds the published history path of a pair (Story 2.1)", () => {
    expect(ratesDataPath("USD")).toBe("/data/rates/USD.json");
    expect(ratesDataPath("jod")).toBe("/data/rates/JOD.json");
    expect(() => ratesDataPath("XYZ")).toThrow(/"XYZ" is not a registry currency code/);
    expect(() => ratesDataPath("../x")).toThrow(/not a registry currency code/);
  });

  it("builds the published Large Moves path (Story 2.9)", () => {
    expect(largeMovesDataPath()).toBe("/data/derived/large-moves.json");
  });

  it("builds home paths", () => {
    expect(homePath("en")).toBe("/en/");
    expect(homePath("tr")).toBe("/tr/");
  });

  it("builds currencies list paths", () => {
    expect(currenciesPath("tr")).toBe("/tr/currencies/");
    expect(currenciesPath("en")).toBe("/en/currencies/");
  });

  it("builds currency paths with lowercase codes", () => {
    expect(currencyPath("tr", "USD")).toBe("/tr/currency/usd/");
    expect(currencyPath("en", "eur")).toBe("/en/currency/eur/");
  });

  it("builds a Currency page path that opens an Event (Story 2.10)", () => {
    expect(currencyPath("en", "USD", { event: "2023-06-fixture-rate-decision" })).toBe("/en/currency/usd/?event=2023-06-fixture-rate-decision");
    expect(currencyPath("tr", "eur", { event: "x" })).toBe("/tr/currency/eur/?event=x");
    expect(currencyPath("en", "USD", {})).toBe("/en/currency/usd/");
    for (const bad of ["", "Foo", "a_b", "a--b", "a&b=c", "../x", "a b"]) {
      expect(() => currencyPath("en", "USD", { event: bad })).toThrow(/not a kebab-case Event id/);
    }
    expect(() => currencyPath("en", "XYZ", { event: "x" })).toThrow(/not a registry currency code/);
  });

  it("accepts every registry code", () => {
    for (const c of CURRENCIES) expect(currencyPath("en", c.code)).toBe(`/en/currency/${c.code.toLowerCase()}/`);
  });

  it("accepts the reserved basket slug", () => {
    expect(currencyPath("en", "BASKET")).toBe("/en/currency/basket/");
    expect(currencyPath("tr", "basket")).toBe("/tr/currency/basket/");
  });

  it("throws a clear message for an unknown code", () => {
    expect(() => currencyPath("en", "XYZ")).toThrow(/"XYZ" is not a registry currency code/);
    expect(() => currencyPath("en", "")).toThrow(/not a registry currency code/);
    expect(() => currencyPath("en", "usd/../x")).toThrow(/not a registry currency code/);
  });

  it("throws a clear message for a disabled locale", () => {
    expect(() => homePath("ar" as Locale)).toThrow(/Locale "ar" is not enabled/);
    expect(() => currenciesPath("ru" as Locale)).toThrow(/Locale "ru" is not enabled/);
    expect(() => currencyPath("ar" as Locale, "USD")).toThrow(/Locale "ar" is not enabled/);
  });

  it("throws for a locale the table does not know", () => {
    expect(() => homePath("de" as Locale)).toThrow(/"de" is not a known locale/);
  });

  it("ends every path with a slash (trailingSlash: always)", () => {
    for (const p of [homePath("tr"), currenciesPath("en"), currencyPath("tr", "GBP")]) expect(p.endsWith("/")).toBe(true);
  });
});

describe("currencyPathPrefix", () => {
  it("is the start of every Currency page address", () => {
    expect(currencyPathPrefix("en")).toBe("/en/currency/");
    expect(currencyPathPrefix("tr")).toBe("/tr/currency/");
    for (const c of CURRENCIES) expect(currencyPath("en", c.code).startsWith(currencyPathPrefix("en"))).toBe(true);
    expect(() => currencyPathPrefix("ar" as Locale)).toThrow(/not enabled/);
  });
});

describe("alternatePath", () => {
  it("swaps the leading language segment of a deep path", () => {
    expect(alternatePath("/tr/currency/usd/", "en")).toBe("/en/currency/usd/");
    expect(alternatePath("/en/currencies/", "tr")).toBe("/tr/currencies/");
  });

  it("swaps a home path, including to the same language", () => {
    expect(alternatePath("/tr/", "en")).toBe("/en/");
    expect(alternatePath("/en/", "en")).toBe("/en/");
  });

  it("gives the language's home for paths with no language segment", () => {
    expect(alternatePath("/", "en")).toBe("/en/");
    expect(alternatePath("/404.html", "tr")).toBe("/tr/");
    expect(alternatePath("/404/", "en")).toBe("/en/");
    expect(alternatePath("/ar/", "en")).toBe("/en/");
    expect(alternatePath("/tr", "en")).toBe("/en/");
    expect(alternatePath("/trx/", "en")).toBe("/en/");
  });

  it("keeps everything after the language segment unchanged", () => {
    expect(alternatePath("/tr/currency/eur/", "en")).toBe("/en/currency/eur/");
  });

  it("throws for a disabled target language", () => {
    expect(() => alternatePath("/tr/", "ar" as Locale)).toThrow(/Locale "ar" is not enabled/);
  });
});

describe("pathLocale", () => {
  it("reads the enabled language of the leading segment", () => {
    expect(pathLocale("/tr/")).toBe("tr");
    expect(pathLocale("/en/currency/usd/")).toBe("en");
    expect(pathLocale("/")).toBeNull();
    expect(pathLocale("/404.html")).toBeNull();
    expect(pathLocale("/ar/")).toBeNull();
    expect(pathLocale("/tr/?x=1")).toBe("tr");
    expect(pathLocale("/en/#top")).toBe("en");
  });
});

describe("Home helpers (Story 1.17)", () => {
  it("homeSectionLinks lists only generated sections: none until the Outlook and Learn pages exist", () => {
    expect(homeSectionLinks("tr")).toEqual([]);
    expect(homeSectionLinks("en")).toEqual([]);
    expect(() => homeSectionLinks("ar" as Locale)).toThrow();
  });

  it("homeTeasers is empty until Epics 2 and 4 supply events", () => {
    expect(homeTeasers("tr")).toEqual([]);
    expect(homeTeasers("en")).toEqual([]);
  });
});
