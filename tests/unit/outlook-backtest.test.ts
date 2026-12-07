import { describe, expect, it } from "vitest";
import {
  BAND_CONFIG,
  type BacktestPeriod,
  type HorizonRun,
  type OutlookConfig,
  backtest,
  buildOutlook,
  computeBands,
  horizonEndDate,
  horizonStatus,
  periodPasses,
} from "../../src/lib/analytics/outlook";
import { OutlookFile, type Rate } from "../../src/lib/data/schemas";

// Story 5.3: backtest, horizon status and the Outlook file (FR-19).

const DAY_MS = 24 * 60 * 60 * 1000;

/** `n` consecutive weekdays (no holidays) from `from`, as ISO dates. */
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

/**
 * A deterministic series whose daily moves repeat a 10-value cycle, each move a hair (1e-6 points ×
 * index) larger than the same move one cycle earlier. With a window of whole cycles and the
 * 10th/90th percentiles, the band runs from the newest smallest move to the newest 9th move, so
 * the next move misses only on the 9th and 10th values of the cycle: exactly 8 hits in every 10
 * consecutive starts (80%), never on an edge. `scale(i)` multiplies move i (a volatility regime).
 */
const CYCLE = [-2.5, 1, -1.5, 2, -0.5, 2.5, -2, 0.5, -1, 1.5];
function cycleSeries(n: number, scale: (i: number) => number = () => 1): Rate[] {
  const dates = weekdays(n);
  const out: Rate[] = [];
  let value = 100;
  for (let i = 0; i < n; i++) {
    out.push(evds(dates[i]!, value));
    value *= 1 + (scale(i) * (CYCLE[i % 10]! + i * 1e-6)) / 100;
  }
  return out;
}

const period = (id: string, series: readonly Rate[], from: number, to: number | null) => ({
  id,
  start: series[from]!.date,
  end: to === null ? null : series[to]!.date,
});

/** A small config: 1-day horizon, standard window 41 records (4 cycles), recent 11 (1 cycle). */
const small = (testPeriods: OutlookConfig["testPeriods"], over: Partial<OutlookConfig> = {}): OutlookConfig => ({
  windowDays: 41,
  recentWindowDays: 11,
  percentiles: { lower: 0.1, upper: 0.9 },
  horizons: [1],
  minSample: 5,
  minSeparate: 1,
  hitRate: { target: 80, passMin: 70, passMax: 90, heldBelow: 60 },
  testPeriods,
  ...over,
});

const row = (hitRate: number | null, over: Partial<BacktestPeriod> = {}): BacktestPeriod => ({
  period: "p",
  start: "2018-01-01",
  end: "2018-12-31",
  tested: hitRate === null ? 0 : 100,
  hits: hitRate === null ? 0 : hitRate,
  hitRate,
  separate: hitRate === null ? 0 : 100,
  ...over,
});
const run = (window: "standard" | "recent", rates: (number | null)[]): HorizonRun => ({
  window,
  windowDays: window === "standard" ? 1260 : 504,
  periods: rates.map((r, i) => row(r, { period: `p${i}` })),
});

describe("BAND_CONFIG test settings", () => {
  it("holds the recent window, minSeparate, hit-rate thresholds and test periods", () => {
    expect(BAND_CONFIG.recentWindowDays).toBe(504);
    expect(BAND_CONFIG.minSeparate).toBe(20);
    expect(BAND_CONFIG.hitRate).toEqual({ target: 80, passMin: 70, passMax: 90, heldBelow: 60 });
    expect(BAND_CONFIG.testPeriods).toEqual([
      { id: "2018", start: "2018-01-01", end: "2018-12-31" },
      { id: "2021", start: "2021-01-01", end: "2021-12-31" },
      { id: "post-2023", start: "2023-06-01", end: null },
    ]);
  });

  it("with the recent window a 60-day band is insufficient (floor(503/60) = 8 < 20 separate periods)", () => {
    const series = cycleSeries(BAND_CONFIG.recentWindowDays + 50);
    const r = computeBands(series, "2030-01-01", { ...BAND_CONFIG, windowDays: BAND_CONFIG.recentWindowDays });
    expect(r.horizons.find((h) => h.days === 60)!.kind).toBe("insufficient");
    expect(r.horizons.find((h) => h.days === 20)!.kind).toBe("band");
  });
});

describe("backtest", () => {
  const stable = cycleSeries(120);

  it("stable volatility: 8 hits in every 10 starts, separate = ceil(tested / h)", () => {
    const cfg = small([period("a", stable, 50, 69), period("b", stable, 80, 99)]);
    const r = backtest(stable, cfg);
    expect(r).toMatchObject({ window: "standard", windowDays: 41 });
    expect(r.horizons).toHaveLength(1);
    expect(r.horizons[0]!.periods).toEqual([
      { period: "a", start: stable[50]!.date, end: stable[69]!.date, tested: 20, hits: 16, hitRate: 80, separate: 20 },
      { period: "b", start: stable[80]!.date, end: stable[99]!.date, tested: 20, hits: 16, hitRate: 80, separate: 20 },
    ]);
    // Recent window: one cycle, same result.
    expect(backtest(stable, cfg, "recent").horizons[0]!.periods.map((p) => p.hitRate)).toEqual([80, 80]);
    expect(backtest(stable, cfg, "recent").windowDays).toBe(11);
  });

  it("separate counts non-overlapping outcomes per horizon", () => {
    const cfg = small([period("a", stable, 50, 68)], { horizons: [1, 3] });
    const [h1, h3] = backtest(stable, cfg).horizons;
    expect(h1!.periods[0]!).toMatchObject({ tested: 19, separate: 19 });
    expect(h3!.days).toBe(3);
    expect(h3!.periods[0]!).toMatchObject({ tested: 19, separate: 7 });
  });

  it("an open-ended period runs to the last Rate; tail starts with no record h ahead are skipped", () => {
    const cfg = small([period("tail", stable, 117, null)], { horizons: [1, 3] });
    const [h1, h3] = backtest(stable, cfg).horizons;
    expect(h1!.periods[0]).toMatchObject({ end: stable[119]!.date, tested: 2 });
    expect(h3!.periods[0]).toMatchObject({ tested: 0, hits: 0, hitRate: null, separate: 0 });
  });

  it("an outcome may fall after the period end", () => {
    const cfg = small([period("one", stable, 60, 60)]);
    expect(backtest(stable, cfg).horizons[0]!.periods[0]).toMatchObject({ tested: 1, end: stable[60]!.date });
  });

  it("skips starts whose band is insufficient, and counts edges as hits (inclusive)", () => {
    // 4 → 5 is +25% exactly, so the band at 5 is [6.25, 6.25].
    const s = [evds("2026-11-02", 4), evds("2026-11-03", 5), evds("2026-11-04", 6.25)];
    const cfg = small([{ id: "all", start: "2026-11-01", end: null }], { windowDays: 2, recentWindowDays: 2, minSample: 1 });
    expect(backtest(s, cfg).horizons[0]!.periods[0]).toMatchObject({ tested: 1, hits: 1, hitRate: 100 });
    const off = [...s.slice(0, 2), evds("2026-11-04", 6.2500001)];
    expect(backtest(off, cfg).horizons[0]!.periods[0]).toMatchObject({ tested: 1, hits: 0, hitRate: 0 });
    const below = [...s.slice(0, 2), evds("2026-11-04", 6.2499999)];
    expect(backtest(below, cfg).horizons[0]!.periods[0]).toMatchObject({ tested: 1, hits: 0 });
  });

  it("no look-ahead: the band at s uses only records up to s; only the outcome can differ", () => {
    const s = 60; // CYCLE[0]: a hit
    const cfg = small([period("s", stable, s, s)]);
    const a = backtest(stable, cfg);
    expect(a.horizons[0]!.periods[0]).toMatchObject({ tested: 1, hits: 1 });
    // Wildly different after the outcome: identical result.
    const later = stable.map((r, i) => (i > s + 1 ? { ...r, value: r.value * (i % 2 ? 3 : 0.2) } : r));
    expect(backtest(later, cfg)).toEqual(a);
    // A different outcome: same band, now a miss.
    const outcome = stable.map((r, i) => (i === s + 1 ? { ...r, value: r.value * 1.5 } : r));
    expect(backtest(outcome, cfg).horizons[0]!.periods[0]).toMatchObject({ tested: 1, hits: 0 });
  });

  it("uses EVDS records only: ECB records are neither in the band nor an outcome", () => {
    const cfg = small([period("a", stable, 50, 69), period("tail", stable, 110, null)]);
    // A Saturday inside the windows and a date after the last EVDS Rate, both with absurd values.
    const mixed = [...stable, ecb("2010-03-13", 1), ecb("2030-01-01", 999)];
    expect(backtest(mixed, cfg)).toEqual(backtest(stable, cfg));
  });

  it("a period with no Rates has tested 0 and hitRate null", () => {
    const cfg = small([{ id: "2001", start: "2001-01-01", end: "2001-12-31" }]);
    expect(backtest(stable, cfg).horizons[0]!.periods[0]).toEqual({
      period: "2001",
      start: "2001-01-01",
      end: "2001-12-31",
      tested: 0,
      hits: 0,
      hitRate: null,
      separate: 0,
    });
  });

  it("keeps full precision", () => {
    const cfg = small([period("a", stable, 50, 52)]);
    const p = backtest(stable, cfg).horizons[0]!.periods[0]!;
    expect(p.tested).toBe(3);
    expect(p.hitRate).toBe((p.hits / 3) * 100);
  });

  it("does not mutate or trust the order of its input; throws on mixed pairs and bad configs", () => {
    const cfg = small([period("a", stable, 50, 69)]);
    const shuffled = Object.freeze([...stable].reverse());
    expect(backtest(shuffled, cfg)).toEqual(backtest(stable, cfg));
    expect(() => backtest([...stable, evds("2030-01-01", 1, "EUR/TRY")], cfg)).toThrow(/one pair/);
    expect(() => backtest(stable, { ...cfg, recentWindowDays: 0 })).toThrow(/recentWindowDays/);
    expect(() => backtest(stable, { ...cfg, testPeriods: [] })).toThrow(/testPeriods/);
    expect(() => backtest(stable, { ...cfg, testPeriods: [{ id: "x", start: "2020-02-30", end: null }] })).toThrow();
    expect(() => backtest(stable, { ...cfg, testPeriods: [{ id: "x", start: "2020-02-01", end: "2020-01-01" }] })).toThrow(/ends before/);
    expect(() => backtest(stable, { ...cfg, hitRate: { target: 80, passMin: 90, passMax: 70, heldBelow: 60 } })).toThrow(/hitRate/);
    expect(() => backtest(stable, cfg, "other" as "recent")).toThrow(/window/);
  });
});

describe("periodPasses and horizonStatus", () => {
  it("a period passes on 70–90 inclusive, never when untested", () => {
    expect([70, 90, 80, 69.99, 90.01, null].map((r) => periodPasses(row(r)))).toEqual([true, true, true, false, false, false]);
  });

  it("pass: every standard period passes → standard, no retry", () => {
    const s = horizonStatus(run("standard", [80, 70, 90]), null);
    expect(s).toMatchObject({ status: "pass", window: "standard", windowDays: 1260, retry: null });
    expect(s.hitRate.map((p) => p.passed)).toEqual([true, true, true]);
  });

  it("recent rescues: reported window recent, the standard run kept as retry", () => {
    const s = horizonStatus(run("standard", [80, 95, 80]), run("recent", [80, 85, 75]));
    expect(s).toMatchObject({ status: "pass", window: "recent", windowDays: 504 });
    expect(s.hitRate.map((p) => p.hitRate)).toEqual([80, 85, 75]);
    expect(s.retry).toMatchObject({ window: "standard", windowDays: 1260 });
    expect(s.retry!.hitRate.map((p) => p.passed)).toEqual([true, false, true]);
  });

  it("caution: a period at 65% under both windows; the standard run is reported, failed period passed:false", () => {
    const s = horizonStatus(run("standard", [80, 65, 80]), run("recent", [80, 65, 80]));
    expect(s).toMatchObject({ status: "caution", window: "standard" });
    expect(s.hitRate.map((p) => p.passed)).toEqual([true, false, true]);
    expect(s.retry).toMatchObject({ window: "recent" });
    // 60 is not below heldBelow; a failure above the range is caution too.
    expect(horizonStatus(run("standard", [60, 95]), run("recent", [60, 95])).status).toBe("caution");
  });

  it("held: a period below 60%, or untested, when the retry also fails", () => {
    expect(horizonStatus(run("standard", [80, 59.9]), run("recent", [80, 65])).status).toBe("held");
    expect(horizonStatus(run("standard", [80, null]), run("recent", [80, null])).status).toBe("held");
    // The standard run decides held vs caution, not the retry.
    expect(horizonStatus(run("standard", [80, 65]), run("recent", [80, 10])).status).toBe("caution");
    // No retry ran.
    expect(horizonStatus(run("standard", [50]), null)).toMatchObject({ status: "held", retry: null });
  });

  it("is pure: inputs untouched", () => {
    const first = run("standard", [80, 65]);
    const copy = structuredClone(first);
    horizonStatus(Object.freeze(first), null);
    expect(first).toEqual(copy);
  });
});

describe("buildOutlook", () => {
  const stable = cycleSeries(100);

  it("passes: stable volatility → pass, standard, retry null, band around the No-Change Line", () => {
    const cfg = small([period("a", stable, 50, 69), period("b", stable, 70, null)]);
    const o = buildOutlook(stable, [], cfg)!;
    const last = stable.at(-1)!;
    expect(o).toMatchObject({ pair: "USD/TRY", asOf: last.date, noChange: last.value });
    expect(Object.keys(o)).toEqual(["pair", "asOf", "noChange", "horizons"]);
    const h = o.horizons[0]!;
    expect(h).toMatchObject({ days: 1, window: "standard", windowDays: 41, retry: null, status: "pass", sampleSize: 40 });
    const band = computeBands(stable, last.date, { ...cfg, windowDays: 41 }).horizons[0]!;
    expect(band.kind).toBe("band");
    if (band.kind === "band") expect([h.lower, h.upper]).toEqual([band.lower, band.upper]);
    expect(h.lower!).toBeLessThan(o.noChange);
    expect(h.upper!).toBeGreaterThan(o.noChange);
    expect(h.hitRate.every((p) => p.passed)).toBe(true);
    expect(OutlookFile.safeParse(o).success).toBe(true);
    for (const k of [...Object.keys(o), ...Object.keys(h)]) expect(k).not.toMatch(/mid|forecast|predict|median|mean/i);
  });

  it("recent rescues: a calmer regime before the periods → pass on the recent window, standard disclosed as retry", () => {
    const series = cycleSeries(100, (i) => (i < 60 ? 8 : 1));
    const cfg = small([period("a", series, 70, 79), period("b", series, 80, 89)]);
    const o = buildOutlook(series, [], cfg)!;
    const h = o.horizons[0]!;
    expect(h).toMatchObject({ status: "pass", window: "recent", windowDays: 11, sampleSize: 10 });
    expect(h.hitRate.map((p) => [p.hitRate, p.passed])).toEqual([[80, true], [80, true]]);
    expect(h.retry).toMatchObject({ window: "standard", windowDays: 41 });
    expect(h.retry!.hitRate.map((p) => [p.hitRate, p.passed])).toEqual([[100, false], [100, false]]);
    const band = computeBands(series, o.asOf, { ...cfg, windowDays: 11 }).horizons[0]!;
    if (band.kind === "band") expect([h.lower, h.upper]).toEqual([band.lower, band.upper]);
    expect(OutlookFile.safeParse(o).success).toBe(true);
  });

  it("caution: fails under both windows but no period below heldBelow", () => {
    const cfg = small([period("a", stable, 50, 69)], { hitRate: { target: 90, passMin: 85, passMax: 95, heldBelow: 60 } });
    const h = buildOutlook(stable, [], cfg)!.horizons[0]!;
    expect(h).toMatchObject({ status: "caution", window: "standard", windowDays: 41 });
    expect(h.hitRate[0]).toMatchObject({ hitRate: 80, passed: false });
    expect(h.retry).toMatchObject({ window: "recent", windowDays: 11 });
    expect(h.retry!.hitRate[0]).toMatchObject({ hitRate: 80, passed: false });
    expect(h.lower).not.toBeNull();
  });

  it("held: a period with no tests (or below 60%) under both windows", () => {
    const cfg = small([period("a", stable, 50, 69), { id: "2001", start: "2001-01-01", end: "2001-12-31" }]);
    const h = buildOutlook(stable, [], cfg)!.horizons[0]!;
    expect(h.status).toBe("held");
    expect(h.window).toBe("standard");
    expect(h.retry).not.toBeNull();
    // A calm window followed by a volatile period: most outcomes miss.
    const jump = cycleSeries(100, (i) => (i < 70 ? 1 : 8));
    const held = buildOutlook(jump, [], small([period("v", jump, 70, 79)]))!.horizons[0]!;
    expect(held.hitRate[0]!.hitRate!).toBeLessThan(60);
    expect(held.status).toBe("held");
  });

  it("an insufficient current band gives null edges and held, whatever the backtest", () => {
    const cfg = small([period("a", stable, 50, 69)], { horizons: [1, 50], minSeparate: 1 });
    const o = buildOutlook(stable, [], cfg)!;
    expect(o.horizons[1]).toMatchObject({ days: 50, lower: null, upper: null, status: "held" });
    expect(OutlookFile.safeParse(o).success).toBe(true);
  });

  it("only horizons that failed carry a retry", () => {
    const cfg = small([period("a", stable, 50, 69)], { horizons: [1, 2], hitRate: { target: 90, passMin: 85, passMax: 95, heldBelow: 60 } });
    const [h1, h2] = buildOutlook(stable, [], cfg)!.horizons;
    expect(h1!.hitRate[0]!.passed).toBe(false);
    expect(h1!.retry).not.toBeNull();
    expect(h2).toMatchObject({ status: "pass", window: "standard", retry: null });
  });

  it("end dates come from horizonEndDate(asOf, days, calendar)", () => {
    const cfg = small([period("a", stable, 50, 69)], { horizons: [1, 5] });
    const cal = [{ source: "TCMB_EVDS" as const, year: 2010, holidays: [] }];
    const o = buildOutlook(stable, cal, cfg)!;
    for (const h of o.horizons) {
      const end = horizonEndDate(o.asOf, h.days, cal);
      expect([h.endDate, h.calendarIncomplete]).toEqual([end.date, end.calendarIncomplete]);
    }
    expect(buildOutlook(stable, [], cfg)!.horizons.every((h) => h.calendarIncomplete)).toBe(true);
  });

  it("asOf is the latest EVDS Rate Date even when a newer ECB record exists", () => {
    const cfg = small([period("a", stable, 50, 69)]);
    const o = buildOutlook([...stable, ecb("2030-01-02", 5)], [], cfg)!;
    expect(o.asOf).toBe(stable.at(-1)!.date);
    expect(o).toEqual(buildOutlook(stable, [], cfg));
  });

  it.each([
    ["ECB only", [ecb("2026-11-02", 40), ecb("2026-11-03", 41)]],
    ["empty", []],
  ])("%s: null", (_, series) => {
    expect(buildOutlook(series as Rate[], [])).toBeNull();
  });

  it("default config on a long series: three horizons, a valid OutlookFile", () => {
    const dates = weekdays(3400, Date.UTC(2011, 0, 3, 12));
    const series = dates.map((d, i) => evds(d, 10 * Math.exp(i * 0.0005 + Math.sin(i * 0.7) * 0.01 + Math.cos(i * 1.9) * 0.005)));
    const o = buildOutlook(series, [])!;
    expect(o.horizons.map((h) => h.days)).toEqual([5, 20, 60]);
    expect(o.horizons.every((h) => h.hitRate.map((p) => p.period).join() === "2018,2021,post-2023")).toBe(true);
    expect(OutlookFile.parse(o)).toEqual(o);
  });
});
