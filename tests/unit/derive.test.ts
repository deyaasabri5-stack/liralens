import { describe, expect, it, vi } from "vitest";
import { convertAmount, convertAmountBack, converterLeg, converterQuote, crossQuote, derivePeg } from "../../src/lib/analytics/derive";
import { Rate } from "../../src/lib/data/schemas";

const usdTry: Rate = { pair: "USD/TRY", date: "2026-11-27", value: 50.71, source: "TCMB_EVDS", method: "direct" };

describe("derivePeg", () => {
  it("derives JOD/TRY = USD/TRY ÷ 0.709 with the same source and date", () => {
    const r = derivePeg(usdTry, "JOD");
    expect(r).not.toBeNull();
    expect(r!.value).toBeCloseTo(71.523, 3);
    expect(r!.value).toBe(50.71 / 0.709); // not rounded
    expect(r).toMatchObject({
      pair: "JOD/TRY",
      date: "2026-11-27",
      source: "TCMB_EVDS",
      method: "derived",
      inputs: ["USD/TRY", "peg:JOD"],
    });
    expect(Rate.safeParse(r).success).toBe(true);
  });

  it.each([
    ["BHD", 0.376],
    ["OMR", 0.3845],
  ])("derives %s with its own peg", (code, per) => {
    const r = derivePeg(usdTry, code);
    expect(r?.value).toBe(50.71 / per);
    expect(r?.inputs).toEqual(["USD/TRY", `peg:${code}`]);
  });

  it("keeps an ECB input's source, date and input chain", () => {
    const ecb: Rate = { ...usdTry, date: "2026-11-30", source: "ECB", method: "derived", inputs: ["EUR/TRY", "ECB:USD"] };
    expect(derivePeg(ecb, "BHD")).toMatchObject({
      source: "ECB",
      date: "2026-11-30",
      inputs: ["USD/TRY", "EUR/TRY", "ECB:USD", "peg:BHD"],
    });
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("returns null for a USD/TRY value of %s", (value) => {
    expect(derivePeg({ ...usdTry, value }, "JOD")).toBeNull();
  });

  it.each([0, -0.709, Number.NaN])("throws for a peg.per of %s", async (per) => {
    vi.resetModules();
    vi.doMock("../../src/lib/currencies.ts", () => ({
      byCode: () => ({ code: "JOD", peg: { base: "USD", per, verifiedOn: null } }),
    }));
    try {
      const { derivePeg: mocked } = await import("../../src/lib/analytics/derive");
      expect(() => mocked(usdTry, "JOD")).toThrow(/peg\.per/);
    } finally {
      vi.doUnmock("../../src/lib/currencies.ts");
      vi.resetModules();
    }
  });

  it("returns null when USD/TRY is missing", () => {
    expect(derivePeg(null, "JOD")).toBeNull();
    expect(derivePeg(undefined, "OMR")).toBeNull();
  });

  it("rejects an input that is not USD/TRY", () => {
    expect(() => derivePeg({ ...usdTry, pair: "EUR/TRY" }, "JOD")).toThrow(/USD\/TRY/);
  });

  it.each(["USD", "EUR", "GBP", "SAR", "TRY", "TMT", "XYZ"])("never derives %s/TRY", (code) => {
    const evds: Rate = { pair: `${code}/TRY`, date: "2026-11-27", value: 50, source: "TCMB_EVDS", method: "direct" };
    expect(() => derivePeg(usdTry, code)).toThrow();
    expect(() => derivePeg(evds, code)).toThrow();
    expect(() => derivePeg(null, code)).toThrow();
  });
});

describe("crossQuote", () => {
  const sar: Rate = { pair: "SAR/TRY", date: "2026-11-27", value: 13.52, source: "TCMB_EVDS", method: "direct" };
  const eur: Rate = { pair: "EUR/TRY", date: "2026-11-30", value: 58.9, source: "ECB", method: "direct" };

  it("converts SAR to EUR through TRY and carries both inputs, dates and sources", () => {
    expect(crossQuote(sar, eur)).toEqual({
      from: "SAR",
      to: "EUR",
      value: 13.52 / 58.9,
      inputs: ["SAR/TRY", "EUR/TRY"],
      dates: ["2026-11-27", "2026-11-30"],
      sources: ["TCMB_EVDS", "ECB"],
    });
  });

  it("works in the other direction", () => {
    expect(crossQuote(eur, sar)?.value).toBe(58.9 / 13.52);
  });

  it("returns null when an input is missing", () => {
    expect(crossQuote(sar, null)).toBeNull();
    expect(crossQuote(undefined, eur)).toBeNull();
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("returns null for an input value of %s", (value) => {
    expect(crossQuote(sar, { ...eur, value })).toBeNull();
    expect(crossQuote({ ...sar, value }, eur)).toBeNull();
  });

  it.each(["SAR/EUR", "SAR", "SAR/TRY/X", "/TRY"])("throws for pair %j, which is not quoted in TRY", (pair) => {
    expect(() => crossQuote({ ...sar, pair }, eur)).toThrow(/CODE\/TRY/);
    expect(() => crossQuote(sar, { ...eur, pair })).toThrow(/CODE\/TRY/);
  });
});

describe("converterQuote (Story 1.14)", () => {
  const usd: Rate = { pair: "USD/TRY", date: "2026-11-27", value: 34.714, source: "TCMB_EVDS", method: "direct" };
  const eur: Rate = { pair: "EUR/TRY", date: "2026-11-27", value: 37.5, source: "TCMB_EVDS", method: "direct" };
  const sar: Rate = { pair: "SAR/TRY", date: "2026-11-26", value: 9.25, source: "TCMB_EVDS", method: "direct" };
  const jod: Rate = {
    pair: "JOD/TRY",
    date: "2026-11-27",
    value: 34.714 / 0.709,
    source: "TCMB_EVDS",
    method: "derived",
    inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"],
  };
  const latest = { "USD/TRY": usd, "EUR/TRY": eur, "SAR/TRY": sar, "JOD/TRY": jod };

  it("direct: X→TRY is the X/TRY Rate, one leg", () => {
    const q = converterQuote("USD", "TRY", latest);
    expect(q).toEqual({ from: "USD", to: "TRY", value: 34.714, legs: [usd] });
    expect(convertAmount(q!, 2500.5)).toBeCloseTo(86802.357, 3);
  });

  it("inverse: TRY→X is 1 ÷ X/TRY, one leg", () => {
    const q = converterQuote("TRY", "USD", latest)!;
    expect(q.value).toBe(1 / 34.714);
    expect(q.legs).toEqual([usd]);
    expect(convertAmount(q, 34.714)).toBeCloseTo(1, 12);
  });

  it("cross: X→Y goes through TRY with both legs, from first", () => {
    const q = converterQuote("SAR", "EUR", latest)!;
    expect(q.value).toBe(9.25 / 37.5);
    expect(q.legs).toEqual([sar, eur]);
  });

  it("peg: a pegged currency uses its derived Rate like any leg", () => {
    const q = converterQuote("JOD", "USD", latest)!;
    expect(q.value).toBeCloseTo(1 / 0.709, 12);
    expect(q.legs).toEqual([jod, usd]);
  });

  it("same currency: 1 with no Rate, even with no data at all", () => {
    expect(converterQuote("USD", "USD", {})).toEqual({ from: "USD", to: "USD", value: 1, legs: [] });
    expect(converterQuote("TRY", "TRY", {})).toEqual({ from: "TRY", to: "TRY", value: 1, legs: [] });
  });

  it("missing: null when a needed Rate is absent or unusable", () => {
    expect(converterQuote("KZT", "TRY", latest)).toBeNull();
    expect(converterQuote("TRY", "KZT", latest)).toBeNull();
    expect(converterQuote("USD", "KZT", latest)).toBeNull();
    expect(converterQuote("USD", "TRY", {})).toBeNull();
    expect(converterQuote("USD", "TRY", { "USD/TRY": { ...usd, value: Number.NaN } })).toBeNull();
    expect(converterQuote("USD", "TRY", { "USD/TRY": { ...eur } })).toBeNull();
  });

  it("converterLeg: TRY needs no Rate", () => {
    expect(converterLeg("TRY", {})).toBe("TRY");
    expect(converterLeg("usd", latest)).toBe(usd);
    expect(converterLeg("KZT", latest)).toBeNull();
  });

  it("throws for a code that is not a Supported Currency", () => {
    expect(() => converterQuote("SYP", "TRY", latest)).toThrow(/Not a Supported Currency/);
    expect(() => converterQuote("USD", "XXX", latest)).toThrow(/Not a Supported Currency/);
  });

  it("amount conversion works both ways", () => {
    const q = converterQuote("USD", "TRY", latest)!;
    expect(convertAmountBack(q, convertAmount(q, 12.34))).toBeCloseTo(12.34, 12);
    expect(convertAmountBack(q, 34.714)).toBe(1);
    expect(convertAmount(q, 0)).toBe(0);
  });
});
