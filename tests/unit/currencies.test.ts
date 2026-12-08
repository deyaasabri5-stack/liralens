import { describe, expect, it } from "vitest";
import {
  BASKET_CODE,
  CURRENCIES,
  allCurrencies,
  assertVerifiedSeries,
  basketComponents,
  byCode,
  convertibleCurrencies,
  isCurrencyCode,
  launchCurrencies,
  phase2Currencies,
  quotedCurrencies,
  supportedCurrencies,
} from "../../src/lib/currencies";

describe("currency registry", () => {
  it("follows the canonical order for TRY, the 13 Launch Currencies and the Lira Basket right after GBP", () => {
    expect(supportedCurrencies().map((c) => c.code)).toEqual([
      "TRY", "USD", "EUR", "GBP", "BASKET", "AZN", "RUB", "KZT", "SAR", "AED", "QAR", "KWD", "JOD", "BHD", "OMR",
    ]);
    expect(launchCurrencies()).toHaveLength(14);
    expect(quotedCurrencies()).toHaveLength(13);
    expect(quotedCurrencies().map((c) => c.code)).not.toContain("BASKET");
  });

  it("defines the Lira Basket (Story 5.1): launch, Outlook, no series, no peg, no ECB backup, Turkish native name", () => {
    expect(BASKET_CODE).toBe("BASKET");
    expect(byCode(BASKET_CODE)).toMatchObject({
      kind: "launch",
      outlook: true,
      evdsSeries: null,
      peg: null,
      ecbFallback: "none",
      order: 5,
      nativeLang: "tr",
    });
    expect(byCode(BASKET_CODE)?.basketWeight).toBeUndefined();
  });

  it("weights the Lira Basket 50% USD + 50% EUR, summing to 1, in registry order", () => {
    expect(basketComponents().map((c) => [c.code, c.basketWeight])).toEqual([["USD", 0.5], ["EUR", 0.5]]);
    expect(basketComponents().reduce((s, c) => s + c.basketWeight, 0)).toBe(1);
    expect(CURRENCIES.filter((c) => "basketWeight" in c).map((c) => c.code)).toEqual(["USD", "EUR"]);
  });

  it("never offers the Lira Basket for conversion", () => {
    expect(convertibleCurrencies().map((c) => c.code)).toEqual([
      "TRY", "USD", "EUR", "GBP", "AZN", "RUB", "KZT", "SAR", "AED", "QAR", "KWD", "JOD", "BHD", "OMR",
    ]);
  });

  it("looks the Lira Basket up case-insensitively; other codes keep the 3-letter rule", () => {
    for (const code of ["BASKET", "basket", "Basket"]) {
      expect(byCode(code)?.code).toBe("BASKET");
      expect(isCurrencyCode(code)).toBe(true);
    }
    for (const bad of [" basket", "baskets", "BASKE", "BASKET/TRY"]) {
      expect(byCode(bad)).toBeUndefined();
      expect(isCurrencyCode(bad)).toBe(false);
    }
    expect(() => assertVerifiedSeries("basket")).toThrow(/BASKET has no EVDS series/);
  });

  it("lists exactly the 13 Phase-2 Currencies after the launch set", () => {
    expect(phase2Currencies().map((c) => c.code)).toEqual([
      "TMT", "SYP", "IRR", "UZS", "AFN", "IQD", "EGP", "DZD", "MAD", "TND", "LYD", "LBP", "GEL",
    ]);
    for (const c of phase2Currencies()) {
      expect(c).toMatchObject({ evdsSeries: null, peg: null, ecbFallback: "none", outlook: false });
    }
  });

  it("has unique codes and unique, contiguous order values", () => {
    const codes = CURRENCIES.map((c) => c.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(allCurrencies().map((c) => c.order)).toEqual(codes.map((_, i) => i + 1));
  });

  it("pegs JOD, BHD and OMR to USD at the central-bank rates", () => {
    expect(byCode("JOD")?.peg).toMatchObject({ base: "USD", per: 0.709 });
    expect(byCode("BHD")?.peg).toMatchObject({ base: "USD", per: 0.376 });
    expect(byCode("OMR")?.peg).toMatchObject({ base: "USD", per: 0.3845 });
    const pegged = CURRENCIES.filter((c) => c.peg !== null).map((c) => c.code);
    expect(pegged).toEqual(["JOD", "BHD", "OMR"]);
  });

  it("gives every peg a verifiedOn that is null or an ISO date", () => {
    for (const c of CURRENCIES) {
      if (c.peg) expect(c.peg.verifiedOn === null || /^\d{4}-\d{2}-\d{2}$/.test(c.peg.verifiedOn)).toBe(true);
    }
  });

  it("sets ecbFallback per AD-4", () => {
    const by = (v: string) => supportedCurrencies().filter((c) => c.ecbFallback === v).map((c) => c.code);
    expect(by("direct")).toEqual(["EUR"]);
    expect(by("derived")).toEqual(["USD", "GBP", "JOD", "BHD", "OMR"]);
    expect(by("none")).toEqual(["TRY", "BASKET", "AZN", "RUB", "KZT", "SAR", "AED", "QAR", "KWD"]);
  });

  it("gives every directly-quoted Launch Currency a verified TP.DK.{CODE}.A series with unit 1 (live probe 2026-12-08)", () => {
    const direct = launchCurrencies().filter((c) => c.evdsSeries !== null);
    expect(direct.map((c) => c.code)).toEqual(["USD", "EUR", "GBP", "AZN", "RUB", "KZT", "SAR", "AED", "QAR", "KWD"]);
    for (const c of direct) {
      // QAR: EVDS has a stray 0 on 2013-08-19 before the series starts (bulletin 2018-06-29, EVDS
      // row 2018-07-02); AED: one EVDS row before AED's first bulletin (2021-12-21).
      const since = c.code === "QAR" ? { since: "2018-06-29" } : c.code === "AED" ? { since: "2021-12-21" } : {};
      expect(c.evdsSeries).toEqual({ code: `TP.DK.${c.code}.A`, unit: 1, verified: true, ...since });
    }
    for (const code of ["TRY", "JOD", "BHD", "OMR"]) expect(byCode(code)?.evdsSeries).toBeNull();
  });

  it("produces Outlook pages for USD, EUR, GBP and the Lira Basket only", () => {
    expect(CURRENCIES.filter((c) => c.outlook).map((c) => c.code)).toEqual(["USD", "EUR", "GBP", "BASKET"]);
  });

  it("looks codes up case-insensitively and returns undefined for unknown codes", () => {
    expect(byCode("usd")?.code).toBe("USD");
    expect(byCode("XYZ")).toBeUndefined();
  });

  it("rejects malformed codes in byCode and isCurrencyCode alike", () => {
    for (const bad of ["", "US", "USDX", "U$D", "ÜSD", " usd", "usd "]) {
      expect(byCode(bad)).toBeUndefined();
      expect(isCurrencyCode(bad)).toBe(false);
    }
    expect(isCurrencyCode("usd")).toBe(true);
    expect(isCurrencyCode("XYZ")).toBe(false);
  });

  it("refuses unverified, missing or unknown EVDS series", () => {
    expect(assertVerifiedSeries("USD")).toEqual({ code: "TP.DK.USD.A", unit: 1, verified: true });
    const unverified = (code: string) => {
      const c = byCode(code);
      return c?.evdsSeries ? { ...c, evdsSeries: { ...c.evdsSeries, verified: false } } : c;
    };
    expect(() => assertVerifiedSeries("USD", unverified)).toThrow(/TP\.DK\.USD\.A is not verified yet/);
    expect(() => assertVerifiedSeries("JOD")).toThrow(/JOD has no EVDS series/);
    expect(() => assertVerifiedSeries("XYZ")).toThrow(/Unknown currency code/);
  });
});
