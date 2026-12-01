import { describe, expect, it } from "vitest";
import { CalendarFile, LargeMovesFile, LatestFile, MetaFile, Rate, RatesFile } from "../../src/lib/data/schemas";

const direct = { pair: "USD/TRY", date: "2026-11-27", value: 50.71, source: "TCMB_EVDS", method: "direct" } as const;
const derived = {
  pair: "JOD/TRY",
  date: "2026-11-27",
  value: 71.52,
  source: "TCMB_EVDS",
  method: "derived",
  inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"],
} as const;

describe("Rate", () => {
  it("parses a valid direct Rate", () => {
    expect(Rate.safeParse(direct).success).toBe(true);
    expect(Rate.safeParse({ ...direct, series: "TP.DK.USD.A" }).success).toBe(true);
  });

  it("parses a derived Rate with inputs", () => {
    expect(Rate.safeParse(derived).success).toBe(true);
  });

  it("rejects a derived Rate without inputs", () => {
    const { inputs: _omit, ...noInputs } = derived;
    expect(Rate.safeParse(noInputs).success).toBe(false);
    expect(Rate.safeParse({ ...derived, inputs: [] }).success).toBe(false);
  });

  it("rejects a direct Rate that carries inputs", () => {
    expect(Rate.safeParse({ ...direct, inputs: ["x"] }).success).toBe(false);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("rejects value %s", (value) => {
    expect(Rate.safeParse({ ...direct, value }).success).toBe(false);
  });

  it.each(["27/11/2026", "2026-11-31", "2026-2-01", "2026-11-27T00:00:00Z", ""])("rejects date %j", (date) => {
    expect(Rate.safeParse({ ...direct, date }).success).toBe(false);
  });

  it("rejects unknown sources, methods, pairs and fields", () => {
    expect(Rate.safeParse({ ...direct, source: "OTHER" }).success).toBe(false);
    expect(Rate.safeParse({ ...direct, method: "guessed" }).success).toBe(false);
    expect(Rate.safeParse({ ...direct, pair: "XYZ/TRY" }).success).toBe(false);
    expect(Rate.safeParse({ ...direct, pair: "TRY/USD" }).success).toBe(false);
    expect(Rate.safeParse({ ...direct, extra: 1 }).success).toBe(false);
  });

  it("rejects Phase-2 pairs and TRY/TRY", () => {
    expect(Rate.safeParse({ ...direct, pair: "TMT/TRY" }).success).toBe(false);
    expect(Rate.safeParse({ ...direct, pair: "GEL/TRY" }).success).toBe(false);
    expect(Rate.safeParse({ ...direct, pair: "TRY/TRY" }).success).toBe(false);
  });

  it("accepts the Lira Basket pair", () => {
    expect(Rate.safeParse({ ...derived, pair: "BASKET/TRY" }).success).toBe(true);
  });
});

describe("rates file", () => {
  const day = (date: string, value = 50) => ({ ...direct, date, value });

  it("accepts an ascending single-pair series", () => {
    expect(RatesFile.safeParse([day("2026-11-26"), day("2026-11-27")]).success).toBe(true);
  });

  it("rejects out-of-order or duplicate dates", () => {
    expect(RatesFile.safeParse([day("2026-11-27"), day("2026-11-26")]).success).toBe(false);
    expect(RatesFile.safeParse([day("2026-11-27"), day("2026-11-27")]).success).toBe(false);
  });

  it("rejects an empty file", () => {
    expect(RatesFile.safeParse([]).success).toBe(false);
  });

  it("rejects mixed pairs", () => {
    expect(RatesFile.safeParse([day("2026-11-26"), { ...day("2026-11-27"), pair: "EUR/TRY" }]).success).toBe(false);
  });
});

describe("latest file", () => {
  const prev = { ...direct, date: "2026-11-26", value: 50.6 };

  it("accepts latest and previous per pair", () => {
    expect(LatestFile.safeParse({ "USD/TRY": { latest: direct, previous: prev } }).success).toBe(true);
    expect(LatestFile.safeParse({ "USD/TRY": { latest: direct, previous: null } }).success).toBe(true);
  });

  it("rejects a key that does not match the pair, or a previous not before latest", () => {
    expect(LatestFile.safeParse({ "EUR/TRY": { latest: direct, previous: prev } }).success).toBe(false);
    expect(LatestFile.safeParse({ "USD/TRY": { latest: prev, previous: direct } }).success).toBe(false);
  });
});

describe("meta file", () => {
  it("accepts per-pair latest dates per source plus generatedAt", () => {
    const meta = {
      generatedAt: "2026-11-27T13:07:00Z",
      pairs: { "USD/TRY": { TCMB_EVDS: "2026-11-27", ECB: "2026-11-25" }, "AZN/TRY": { TCMB_EVDS: "2026-11-27" } },
    };
    expect(MetaFile.safeParse(meta).success).toBe(true);
  });

  it("rejects bad dates, unknown sources and a missing generatedAt", () => {
    expect(MetaFile.safeParse({ generatedAt: "2026-11-27T13:07:00Z", pairs: { "USD/TRY": { TCMB_EVDS: "27/11/2026" } } }).success).toBe(false);
    expect(MetaFile.safeParse({ generatedAt: "2026-11-27T13:07:00Z", pairs: { "USD/TRY": { OTHER: "2026-11-27" } } }).success).toBe(false);
    expect(MetaFile.safeParse({ pairs: {} }).success).toBe(false);
  });
});

describe("calendar file", () => {
  it("accepts holidays per source and year", () => {
    expect(CalendarFile.safeParse([{ source: "TCMB_EVDS", year: 2026, holidays: ["2026-01-01", "2026-04-23"] }]).success).toBe(true);
    expect(CalendarFile.safeParse([{ source: "ECB", year: 2026, holidays: [] }]).success).toBe(true);
  });

  it("rejects holidays outside the year, out of order, or badly formatted", () => {
    expect(CalendarFile.safeParse([{ source: "ECB", year: 2026, holidays: ["2025-12-25"] }]).success).toBe(false);
    expect(CalendarFile.safeParse([{ source: "ECB", year: 2026, holidays: ["2026-05-01", "2026-04-03"] }]).success).toBe(false);
    expect(CalendarFile.safeParse([{ source: "ECB", year: 2026, holidays: ["01/05/2026"] }]).success).toBe(false);
  });

  it("rejects duplicate source+year entries and years above 9999", () => {
    const entry = { source: "ECB", year: 2026, holidays: [] };
    expect(CalendarFile.safeParse([entry, { ...entry }]).success).toBe(false);
    expect(CalendarFile.safeParse([entry, { ...entry, source: "TCMB_EVDS" }]).success).toBe(true);
    expect(CalendarFile.safeParse([{ ...entry, year: 10000 }]).success).toBe(false);
  });
});

describe("large moves file (Story 2.5)", () => {
  const move = { pair: "USD/TRY", date: "2026-11-27", pctChange: 2.3456 };

  it("parses a list of moves and the empty list", () => {
    expect(LargeMovesFile.safeParse([move, { ...move, pair: "EUR/TRY", pctChange: -3.1 }]).success).toBe(true);
    expect(LargeMovesFile.safeParse([]).success).toBe(true);
  });

  it("rejects an unknown pair, a bad date, a non-finite change and extra keys", () => {
    expect(LargeMovesFile.safeParse([{ ...move, pair: "XYZ/TRY" }]).success).toBe(false);
    expect(LargeMovesFile.safeParse([{ ...move, date: "2026-02-30" }]).success).toBe(false);
    expect(LargeMovesFile.safeParse([{ ...move, pctChange: Number.POSITIVE_INFINITY }]).success).toBe(false);
    expect(LargeMovesFile.safeParse([{ ...move, pctChange: Number.NaN }]).success).toBe(false);
    expect(LargeMovesFile.safeParse([{ ...move, pctChange: "2.3" }]).success).toBe(false);
    expect(LargeMovesFile.safeParse([{ ...move, reason: "x" }]).success).toBe(false);
    expect(LargeMovesFile.safeParse({}).success).toBe(false);
  });
});
