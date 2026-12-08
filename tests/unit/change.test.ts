import { describe, expect, it } from "vitest";
import { pctChange, previousRateDate } from "../../src/lib/analytics/change";

describe("pctChange", () => {
  it("50.00 → 49.50 is −1 percent", () => {
    expect(pctChange(50, 49.5)).toBeCloseTo(-1, 12);
  });

  it("is positive for a rise and 0 for no change, unrounded", () => {
    expect(pctChange(40, 41)).toBeCloseTo(2.5, 12);
    expect(pctChange(3, 4)).toBe(((4 - 3) / 3) * 100);
    expect(pctChange(50, 50)).toBe(0);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("returns null for prev %s", (prev) => {
    expect(pctChange(prev, 49.5)).toBeNull();
  });

  it("returns null for a non-finite current value", () => {
    expect(pctChange(50, Number.NaN)).toBeNull();
  });
});

describe("previousRateDate", () => {
  const series = [
    { date: "2026-03-17" }, // Tue
    { date: "2026-03-18" }, // Wed; in this fixture Thu 19 and Fri 20 (Ramazan Bayramı) have no records
    { date: "2026-03-23" }, // Mon
    { date: "2026-11-27" }, // Fri
    { date: "2026-11-30" }, // Mon
  ];

  it("Monday's previous Rate Date is Friday", () => {
    expect(previousRateDate(series, "2026-11-30")).toBe("2026-11-27");
  });

  it("skips a holiday gap to the last real record", () => {
    expect(previousRateDate(series, "2026-03-23")).toBe("2026-03-18");
  });

  it("returns null for the first record and for an empty series", () => {
    expect(previousRateDate(series, "2026-03-17")).toBeNull();
    expect(previousRateDate([], "2026-11-30")).toBeNull();
  });

  it.each(["2026-3-1", "30/11/2026", "2026-11-30T00:00:00Z", ""])("throws on a non-ISO date %j", (date) => {
    expect(() => previousRateDate(series, date)).toThrow(/YYYY-MM-DD/);
  });

  it("works for a date that has no record itself, and on an unsorted series", () => {
    expect(previousRateDate(series, "2026-11-29")).toBe("2026-11-27");
    expect(previousRateDate([...series].reverse(), "2026-11-30")).toBe("2026-11-27");
  });
});
