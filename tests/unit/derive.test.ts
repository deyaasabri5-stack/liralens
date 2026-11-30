import { describe, expect, it, vi } from "vitest";
import { crossQuote, derivePeg } from "../../src/lib/analytics/derive";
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
