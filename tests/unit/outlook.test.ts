import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { pctChange } from "../../src/lib/analytics/change";
import { BAND_CONFIG, type BandConfig, computeBands, horizonEndDate } from "../../src/lib/analytics/outlook";
import { CalendarFile, type Rate } from "../../src/lib/data/schemas";

// Story 5.2: Historical Range Band calculation (FR-16, AD-5).

const DAY_MS = 24 * 60 * 60 * 1000;

/** `n` consecutive weekdays (no holidays) starting on or after 2010-01-04, as ISO dates. */
function weekdays(n: number, from = Date.UTC(2010, 0, 4, 12)): string[] {
  const out: string[] = [];
  for (let t = from; out.length < n; t += DAY_MS) {
    const wd = new Date(t).getUTCDay();
    if (wd !== 0 && wd !== 6) out.push(new Date(t).toISOString().slice(0, 10));
  }
  return out;
}

const evds = (date: string, value: number, pair = "USD/TRY"): Rate => ({ pair, date, value, source: "TCMB_EVDS", method: "direct" });
const ecb = (date: string, value: number): Rate => ({
  pair: "USD/TRY",
  date,
  value,
  source: "ECB",
  method: "derived",
  inputs: ["ECB:EUR/TRY", "ECB:EUR/USD"],
});

/** A deterministic wiggly, rising series (no randomness). */
function synthetic(n: number): Rate[] {
  return weekdays(n).map((d, i) => evds(d, 10 + i * 0.002 + Math.sin(i * 0.7) * 0.3 + Math.cos(i * 1.9) * 0.15));
}

const small = (over: Partial<BandConfig> = {}): BandConfig => ({
  windowDays: 1000,
  percentiles: { lower: 0.1, upper: 0.9 },
  horizons: [1],
  minSample: 10,
  minSeparate: 1,
  ...over,
});

// 11 records on weekdays with a weekend gap: 10 one-day moves.
const HAND_VALUES = [100, 101, 99, 102, 100.5, 103, 98, 104, 101, 99.5, 102.5];
const HAND_DATES = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-16"];
const hand: Rate[] = HAND_DATES.map((d, i) => evds(d, HAND_VALUES[i]!));
// Worked by hand: the sorted moves run from 103→98 (−5/103 = −4.854%) up to 98→104 (+6.122%); the
// 9th is 99→102 (+3/99 = +3.030%). Lower = 102.5 × 98/103, upper = 102.5 × 102/99.
const HAND_LOWER = 97.52427184466019;
const HAND_UPPER = 105.60606060606061;

describe("BAND_CONFIG", () => {
  it("holds the 10th/90th percentiles, the 5/20/60 horizons, the window and the minimum sample", () => {
    expect(BAND_CONFIG.percentiles).toEqual({ lower: 0.1, upper: 0.9 });
    expect(BAND_CONFIG.horizons).toEqual([5, 20, 60]);
    expect(BAND_CONFIG.windowDays).toBe(1260);
    expect(BAND_CONFIG.minSample).toBe(250);
    expect(BAND_CONFIG.minSeparate).toBe(20);
  });
});

describe("computeBands", () => {
  it("hand series: 10 moves, bands from the 1st and 9th sorted move applied to the anchor", () => {
    const r = computeBands(hand, "2026-11-16", small());
    expect(r.rateDate).toBe("2026-11-16");
    expect(r.noChange).toBe(102.5);
    expect(r.horizons).toHaveLength(1);
    const h = r.horizons[0]!;
    expect(h).toMatchObject({ days: 1, kind: "band", sampleSize: 10 });
    if (h.kind !== "band") return;
    expect(h.lower).toBeCloseTo(HAND_LOWER, 12);
    expect(h.upper).toBeCloseTo(HAND_UPPER, 12);
  });

  it("anchors on the previous Rate Date when asOf has no record (holiday or weekend)", () => {
    const r = computeBands(hand, "2026-11-15", small({ minSample: 9 }));
    expect(r.rateDate).toBe("2026-11-13");
    expect(r.noChange).toBe(99.5);
    expect(r.horizons[0]).toMatchObject({ kind: "band", sampleSize: 9 });
  });

  it("spans gaps by records only, never filling missing days", () => {
    // 2026-11-06 (Fri) → 2026-11-09 (Mon) is one move; no weekend values are invented.
    const r = computeBands(hand.slice(3, 7), "2026-11-10", small({ minSample: 1, horizons: [1, 3] }));
    expect(r.horizons[0]!.sampleSize).toBe(3);
    expect(r.horizons[1]).toEqual({
      days: 3,
      kind: "band",
      lower: 98 * (1 + pctChange(102, 98)! / 100),
      upper: 98 * (1 + pctChange(102, 98)! / 100),
      sampleSize: 1,
    });
  });

  it("ignores interleaved and newer ECB records: the anchor is the latest EVDS Rate", () => {
    const mixed = [...hand, ecb("2026-11-07", 500), ecb("2026-11-17", 200), ecb("2026-11-18", 1)];
    const r = computeBands(mixed, "2026-11-30", small());
    expect(r).toEqual(computeBands(hand, "2026-11-30", small()));
    expect(r.rateDate).toBe("2026-11-16");
  });

  it.each([
    ["ECB only", [ecb("2026-11-02", 40), ecb("2026-11-03", 41)]],
    ["empty", []],
    ["EVDS only after asOf", [evds("2026-12-01", 40)]],
  ])("%s: null Rate Date and No-Change, every horizon insufficient", (_, series) => {
    const r = computeBands(series as Rate[], "2026-11-30");
    expect(r.rateDate).toBeNull();
    expect(r.noChange).toBeNull();
    expect(r.horizons.map((h) => h.days)).toEqual([5, 20, 60]);
    expect(r.horizons.every((h) => h.kind === "insufficient")).toBe(true);
  });

  it("marks only the horizon with too few moves insufficient", () => {
    const series = synthetic(100);
    const r = computeBands(series, "2030-01-01", { ...BAND_CONFIG, minSample: 50, minSeparate: 1 });
    expect(r.horizons.map((h) => [h.days, h.kind, h.sampleSize])).toEqual([
      [5, "band", 95],
      [20, "band", 80],
      [60, "insufficient", 40],
    ]);
  });

  it("default config on a long moving series: three bands around the No-Change Line, sample capped by the window", () => {
    const series = synthetic(BAND_CONFIG.windowDays + 400);
    const asOf = series[series.length - 1]!.date;
    const r = computeBands(series, asOf);
    expect(r.rateDate).toBe(asOf);
    expect(r.horizons.map((h) => h.days)).toEqual([...BAND_CONFIG.horizons]);
    for (const h of r.horizons) {
      expect(h.kind).toBe("band");
      if (h.kind !== "band") continue;
      expect(h.lower).toBeLessThan(r.noChange!);
      expect(h.upper).toBeGreaterThan(r.noChange!);
      expect(h.sampleSize).toBe(BAND_CONFIG.windowDays - h.days);
    }
  });

  it("uses only the last windowDays records (anchor included)", () => {
    const series = synthetic(40);
    const tail = series.slice(-20);
    const cfg = small({ windowDays: 20, horizons: [2], minSample: 5 });
    expect(computeBands(series, "2030-01-01", cfg)).toEqual(computeBands(tail, "2030-01-01", cfg));
    expect(computeBands(series, "2030-01-01", cfg).horizons[0]!.sampleSize).toBe(18);
  });

  it("keeps full precision and has no midpoint or single predicted value", () => {
    const r = computeBands(hand, "2026-11-16", small());
    const h = r.horizons[0]!;
    expect(h.kind).toBe("band");
    if (h.kind !== "band") return;
    expect(h.lower).toBeCloseTo(HAND_LOWER, 12);
    expect(h.upper).toBeCloseTo(HAND_UPPER, 12);
    const keys = [...Object.keys(r), ...Object.keys(h)];
    for (const k of keys) expect(k).not.toMatch(/mid|forecast|predict|center|centre|median|mean/i);
    expect(Object.keys(h).sort()).toEqual(["days", "kind", "lower", "sampleSize", "upper"]);
  });

  it("needs floor((window − 1) / h) ≥ minSeparate separate periods, even with enough moves", () => {
    const series = synthetic(BAND_CONFIG.recentWindowDays + 100);
    const cfg = { ...BAND_CONFIG, windowDays: BAND_CONFIG.recentWindowDays };
    const r = computeBands(series, "2030-01-01", cfg);
    // 503 moves each, so minSample passes; 60 days gives floor(503/60) = 8 < 20 separate periods.
    expect(r.horizons.map((h) => [h.days, h.kind, h.sampleSize])).toEqual([
      [5, "band", 499],
      [20, "band", 484],
      [60, "insufficient", 444],
    ]);
    // The rule is inclusive: exactly minSeparate separate periods is enough.
    const edge = small({ windowDays: 21, horizons: [5], minSample: 1, minSeparate: 4 });
    expect(computeBands(synthetic(21), "2030-01-01", edge).horizons[0]!.kind).toBe("band");
    expect(computeBands(synthetic(21), "2030-01-01", { ...edge, minSeparate: 5 }).horizons[0]!.kind).toBe("insufficient");
  });

  it("a horizon longer than the window is insufficient with no moves", () => {
    const r = computeBands(hand, "2026-11-16", small({ windowDays: 5, horizons: [1, 5], minSample: 1 }));
    expect(r.horizons[1]).toEqual({ days: 5, kind: "insufficient", sampleSize: 0 });
  });

  it("does not mutate the input and does not trust its order", () => {
    const shuffled = [hand[5]!, hand[0]!, hand[10]!, hand[2]!, hand[1]!, hand[9]!, hand[3]!, hand[8]!, hand[4]!, hand[7]!, hand[6]!];
    const copy = JSON.parse(JSON.stringify(shuffled)) as Rate[];
    Object.freeze(shuffled);
    expect(computeBands(shuffled, "2026-11-16", small())).toEqual(computeBands(hand, "2026-11-16", small()));
    expect(shuffled).toEqual(copy);
  });

  it.each(["2026-11-31", "26-11-16", "2026/11/16", "", "2026-11-16T00:00:00Z"])("throws on a bad asOf %j", (asOf) => {
    expect(() => computeBands(hand, asOf, small())).toThrow();
  });

  it("throws on a series mixing pairs", () => {
    expect(() => computeBands([...hand, evds("2026-11-17", 40, "EUR/TRY")], "2026-11-30", small())).toThrow(/one pair/);
  });

  it.each<[string, Partial<BandConfig>]>([
    ["windowDays 0", { windowDays: 0 }],
    ["windowDays fractional", { windowDays: 10.5 }],
    ["minSample 0", { minSample: 0 }],
    ["minSample negative", { minSample: -3 }],
    ["minSeparate 0", { minSeparate: 0 }],
    ["minSeparate fractional", { minSeparate: 1.5 }],
    ["horizons empty", { horizons: [] }],
    ["horizon 0", { horizons: [5, 0] }],
    ["horizon fractional", { horizons: [2.5] }],
    ["lower 0", { percentiles: { lower: 0, upper: 0.9 } }],
    ["upper 1", { percentiles: { lower: 0.1, upper: 1 } }],
    ["lower ≥ upper", { percentiles: { lower: 0.9, upper: 0.1 } }],
    ["lower = upper", { percentiles: { lower: 0.5, upper: 0.5 } }],
  ])("throws on an invalid config: %s", (_, over) => {
    expect(() => computeBands(hand, "2026-11-16", small(over))).toThrow(/BandConfig/);
  });
});

describe("horizonEndDate", () => {
  const tcmb = CalendarFile.parse(
    JSON.parse(readFileSync(fileURLToPath(new URL("../../data/calendar/tcmb.json", import.meta.url)), "utf8")),
  );

  it("counts publishing days over New Year, skipping the weekend and 1 January", () => {
    expect(horizonEndDate("2026-12-29", 3, tcmb)).toEqual({ date: "2027-01-04", calendarIncomplete: false });
  });

  it("counts strictly after asOf and skips weekends", () => {
    expect(horizonEndDate("2026-11-27", 1, tcmb)).toEqual({ date: "2026-11-30", calendarIncomplete: false });
    expect(horizonEndDate("2026-11-30", 5, tcmb)).toEqual({ date: "2026-12-07", calendarIncomplete: false });
  });

  it("skips TCMB holidays but not the half-day eves (EVDS publishes on them)", () => {
    // 2026-10-28 Wed (Republic Day eve) → 10-29 is a holiday → 10-30 Fri.
    expect(horizonEndDate("2026-10-28", 1, tcmb).date).toBe("2026-10-30");
    // 2026-10-27 Tue → 10-28, the eve, is a publishing day.
    expect(horizonEndDate("2026-10-27", 1, tcmb).date).toBe("2026-10-28");
  });

  it("ignores holidays of other sources", () => {
    const cal: CalendarFile = [
      { source: "TCMB_EVDS", year: 2026, holidays: [] },
      { source: "ECB", year: 2026, holidays: ["2026-12-25"] },
    ];
    expect(horizonEndDate("2026-12-24", 1, cal)).toEqual({ date: "2026-12-25", calendarIncomplete: false });
  });

  it("counts weekdays only and flags calendarIncomplete when a year has no TCMB entry", () => {
    // 2027-12-29 Wed → 12-30, 12-31, then 2028-01-03 (Mon; 2028-01-01 is a Saturday, not in any calendar).
    expect(horizonEndDate("2027-12-29", 3, tcmb)).toEqual({ date: "2028-01-03", calendarIncomplete: true });
    expect(horizonEndDate("2027-12-29", 1, tcmb)).toEqual({ date: "2027-12-30", calendarIncomplete: false });
    expect(horizonEndDate("2027-12-29", 1, [])).toEqual({ date: "2027-12-30", calendarIncomplete: true });
  });

  it("counts from the next publishing day when asOf is a weekend or holiday", () => {
    expect(horizonEndDate("2026-11-28", 1, tcmb)).toEqual({ date: "2026-11-30", calendarIncomplete: false }); // Saturday
    expect(horizonEndDate("2026-10-29", 1, tcmb)).toEqual({ date: "2026-10-30", calendarIncomplete: false }); // Republic Day
  });

  it("flags calendarIncomplete when asOf's own year has no TCMB entry", () => {
    // 2025 is not in tcmb.json: 2025-12-29 Mon → 12-30 Tue, counted as a plain weekday.
    expect(horizonEndDate("2025-12-29", 1, tcmb)).toEqual({ date: "2025-12-30", calendarIncomplete: true });
  });

  it.each(["2026-02-30", "2026-1-5", "x"])("throws on a bad asOf %j", (asOf) => {
    expect(() => horizonEndDate(asOf, 5, tcmb)).toThrow();
  });

  it.each([0, -1, 2.5, Number.NaN])("throws when days is %s", (days) => {
    expect(() => horizonEndDate("2026-11-27", days, tcmb)).toThrow(/positive integer/);
  });
});
