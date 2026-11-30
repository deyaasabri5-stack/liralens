import { describe, expect, it } from "vitest";
import { CURRENCIES } from "../../src/lib/currencies";
import { currenciesPath, currencyPath, homePath } from "../../src/lib/routes";
import type { Locale } from "../../site.config";

describe("routes", () => {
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
