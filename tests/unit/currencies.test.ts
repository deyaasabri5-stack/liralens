import { describe, expect, it } from "vitest";
import {
  CURRENCIES,
  allCurrencies,
  assertVerifiedSeries,
  byCode,
  isCurrencyCode,
  launchCurrencies,
  phase2Currencies,
  supportedCurrencies,
} from "../../src/lib/currencies";

describe("currency registry", () => {
  it("follows the canonical order for TRY and the 13 Launch Currencies", () => {
    expect(supportedCurrencies().map((c) => c.code)).toEqual([
      "TRY", "USD", "EUR", "GBP", "AZN", "RUB", "KZT", "SAR", "AED", "QAR", "KWD", "JOD", "BHD", "OMR",
    ]);
    expect(launchCurrencies()).toHaveLength(13);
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
    expect(by("none")).toEqual(["TRY", "AZN", "RUB", "KZT", "SAR", "AED", "QAR", "KWD"]);
  });

  it("gives every directly-quoted Launch Currency an unverified TP.DK.{CODE}.A series with unit 1", () => {
    const direct = launchCurrencies().filter((c) => c.evdsSeries !== null);
    expect(direct.map((c) => c.code)).toEqual(["USD", "EUR", "GBP", "AZN", "RUB", "KZT", "SAR", "AED", "QAR", "KWD"]);
    for (const c of direct) {
      expect(c.evdsSeries).toEqual({ code: `TP.DK.${c.code}.A`, unit: 1, verified: false });
    }
    for (const code of ["TRY", "JOD", "BHD", "OMR"]) expect(byCode(code)?.evdsSeries).toBeNull();
  });

  it("produces Outlook pages for USD, EUR and GBP only", () => {
    expect(CURRENCIES.filter((c) => c.outlook).map((c) => c.code)).toEqual(["USD", "EUR", "GBP"]);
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
    expect(() => assertVerifiedSeries("USD")).toThrow(/TP\.DK\.USD\.A is not verified yet/);
    expect(() => assertVerifiedSeries("JOD")).toThrow(/JOD has no EVDS series/);
    expect(() => assertVerifiedSeries("XYZ")).toThrow(/Unknown currency code/);
  });
});
