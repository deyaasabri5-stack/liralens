/**
 * Historical Range Bands (FR-16, AD-5). Pure functions, no I/O.
 *
 * A band for a horizon of h trading days is the nearest-rank 10th–90th percentile of the past
 * h-day moves of a pair, applied to its latest Rate (the No-Change Line). A trading day is one Rate
 * Date in the pair's series (a record, never a calendar day), and a move is
 * `pctChange(w[i].value, w[i+h].value)` over every overlapping start i inside the window. Only EVDS
 * records (`source: "TCMB_EVDS"`) count; no gap is filled and no value is invented. Too few moves
 * gives "insufficient" for that horizon, never a band. Full precision: nothing is rounded here.
 * There is never a single predicted value or a midpoint.
 *
 * A horizon also needs enough separate (non-overlapping) h-day periods in its window,
 * `floor((window − 1) / h) ≥ minSeparate`, since overlapping moves overstate the evidence.
 *
 * Story 5.3 adds the backtest (FR-19): `backtest` checks each band against what happened next over
 * the test periods, `horizonStatus` turns the hit rates into pass / caution / held, and
 * `buildOutlook` assembles one pair's Outlook file (pages only render it, never recompute it).
 *
 * `BAND_CONFIG` is the one home of the band and backtest numbers; nothing else restates them.
 *
 * May import only `./change.ts` and types from `../data/schemas.ts` (scripts/lint.mjs).
 */
import type { CalendarFile, Rate } from "../data/schemas.ts";
import { pctChange } from "./change.ts";

/** The settings of the band calculation. */
export interface BandConfig {
  /** How many Rate Dates (anchor included) the moves are taken from. */
  readonly windowDays: number;
  /** The percentiles of the sorted moves that bound the band, `0 < lower < upper < 1`. */
  readonly percentiles: { readonly lower: number; readonly upper: number };
  /** The horizons in trading days, in display order. */
  readonly horizons: readonly number[];
  /** Fewer moves than this ⇒ "insufficient" for that horizon. */
  readonly minSample: number;
  /** Fewer separate (non-overlapping) h-day periods in the window than this ⇒ "insufficient". */
  readonly minSeparate: number;
}

/** A backtest period: Rate Dates from `start` to `end` inclusive; `end: null` runs to the last Rate. */
export interface TestPeriod {
  readonly id: string;
  readonly start: string;
  readonly end: string | null;
}

/** The band settings plus the backtest settings (Story 5.3). */
export interface OutlookConfig extends BandConfig {
  /** The shorter window (Rate Dates, anchor included) of the one retry after a failed backtest. */
  readonly recentWindowDays: number;
  /**
   * Hit-rate thresholds in percent: a period passes when `passMin ≤ hitRate ≤ passMax` (around
   * `target`); a horizon that still fails is held when a period is below `heldBelow`.
   */
  readonly hitRate: { readonly target: number; readonly passMin: number; readonly passMax: number; readonly heldBelow: number };
  /** The backtest periods, in disclosure order. */
  readonly testPeriods: readonly TestPeriod[];
}

/**
 * The single band and backtest configuration. Approved by the user on 2026-12-07 (proposed in
 * Stories 5.2 and 5.3; still to be checked against real data after the EVDS backfill):
 * - `windowDays` (≈5 years of Rate Dates) and `minSample` (Story 5.2, D1).
 * - `recentWindowDays` (≈2 years; shorter would leave 5/20 days below `minSample`) (5.3 D2).
 * - `minSeparate`: with the standard window a 60-day band rests on 20 separate periods; with the
 *   recent window only 8, so it is insufficient (5.3 D3).
 * - `hitRate.heldBelow`: held below 60% (more than 20 points under target) (5.3 D4).
 * - `testPeriods`: the calendar years 2018 and 2021, and from the June 2023 policy shift
 *   (2023-06-01) to the latest Rate (5.3 D1). An outcome may fall after a period's end.
 * The pass rule (target 80%, pass 70–90%) and the 10th–90th percentiles come from the PRD (FR-19).
 */
export const BAND_CONFIG = {
  windowDays: 1260,
  recentWindowDays: 504,
  percentiles: { lower: 0.1, upper: 0.9 },
  horizons: [5, 20, 60],
  minSample: 250,
  minSeparate: 20,
  hitRate: { target: 80, passMin: 70, passMax: 90, heldBelow: 60 },
  testPeriods: [
    { id: "2018", start: "2018-01-01", end: "2018-12-31" },
    { id: "2021", start: "2021-01-01", end: "2021-12-31" },
    { id: "post-2023", start: "2023-06-01", end: null },
  ],
} as const satisfies OutlookConfig;

/** A horizon with enough moves: the band edges as Rates (TRY per unit), unrounded. */
export interface BandHorizon {
  readonly days: number;
  readonly kind: "band";
  readonly lower: number;
  readonly upper: number;
  readonly sampleSize: number;
}

/** A horizon with fewer moves than `minSample`, or too few separate periods: no band. */
export interface InsufficientHorizon {
  readonly days: number;
  readonly kind: "insufficient";
  readonly sampleSize: number;
}

export type HorizonBand = BandHorizon | InsufficientHorizon;

/** The bands of one pair as of a date. `rateDate`/`noChange` are null when there is no EVDS Rate yet. */
export interface BandsResult {
  readonly rateDate: string | null;
  readonly noChange: number | null;
  readonly horizons: readonly HorizonBand[];
}

type SeriesRecord = Pick<Rate, "pair" | "date" | "value" | "source">;

const EVDS = "TCMB_EVDS";
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Guards `ceil(p·n)` against a float product landing just above a whole number. */
const RANK_EPSILON = 1e-9;

const isPositiveInt = (n: unknown): boolean => typeof n === "number" && Number.isInteger(n) && n > 0;

/** UTC noon of an ISO date, from its parsed parts; throws on anything but a real `YYYY-MM-DD` date. */
function utcNoon(iso: string): number {
  const m = typeof iso === "string" ? ISO_DATE.exec(iso) : null;
  if (!m) throw new Error(`Expected a date as YYYY-MM-DD, got ${JSON.stringify(iso)}`);
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  if (new Date(ms).toISOString().slice(0, 10) !== iso) throw new Error(`Not a calendar date: ${iso}`);
  return ms;
}

/** The ISO date of a UTC-noon timestamp. */
const isoOf = (utcNoonMs: number): string => new Date(utcNoonMs).toISOString().slice(0, 10);

function assertConfig(config: BandConfig): void {
  const { windowDays, minSample, minSeparate, horizons, percentiles } = config;
  if (!isPositiveInt(windowDays)) throw new Error(`BandConfig.windowDays must be a positive integer, got ${windowDays}`);
  if (!isPositiveInt(minSample)) throw new Error(`BandConfig.minSample must be a positive integer, got ${minSample}`);
  if (!isPositiveInt(minSeparate)) throw new Error(`BandConfig.minSeparate must be a positive integer, got ${minSeparate}`);
  if (!Array.isArray(horizons) || horizons.length === 0 || !horizons.every(isPositiveInt)) {
    throw new Error(`BandConfig.horizons must be positive integers, got ${JSON.stringify(horizons)}`);
  }
  const { lower, upper } = percentiles ?? ({} as BandConfig["percentiles"]);
  if (!(typeof lower === "number" && typeof upper === "number" && 0 < lower && lower < upper && upper < 1)) {
    throw new Error(`BandConfig.percentiles must satisfy 0 < lower < upper < 1, got ${JSON.stringify(percentiles)}`);
  }
}

/** Nearest-rank percentile of ascending `sorted` (non-empty): `sorted[ceil(p·n − ε) − 1]`. */
function nearestRank(sorted: readonly number[], p: number): number {
  const rank = Math.max(1, Math.ceil(p * sorted.length - RANK_EPSILON));
  return sorted[rank - 1]!;
}

/**
 * The Historical Range Bands of one pair's series as of `asOf`. The anchor is the last EVDS record
 * dated on or before `asOf` (so a holiday `asOf` anchors on the previous Rate Date); the moves come
 * from the last `windowDays` EVDS records up to and including the anchor. A horizon is
 * "insufficient" with fewer than `minSample` moves or fewer than `minSeparate` separate h-day
 * periods (`floor((window − 1) / h)`). Input is not mutated and its order is not trusted. Throws on
 * a bad `asOf`, a series mixing pairs or an invalid config.
 */
export function computeBands(series: readonly SeriesRecord[], asOf: string, config: BandConfig = BAND_CONFIG): BandsResult {
  utcNoon(asOf);
  assertConfig(config);
  const pairs = new Set(series.map((r) => r.pair));
  if (pairs.size > 1) throw new Error(`computeBands expects one pair, got ${[...pairs].join(", ")}`);

  const evds = series
    .filter((r) => r.source === EVDS && r.date <= asOf)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const anchor = evds[evds.length - 1];
  if (!anchor) {
    return {
      rateDate: null,
      noChange: null,
      horizons: config.horizons.map((days) => ({ days, kind: "insufficient", sampleSize: 0 })),
    };
  }
  const noChange = anchor.value;
  const window = evds.slice(-config.windowDays);

  const horizons = config.horizons.map((days): HorizonBand => {
    const moves: number[] = [];
    for (let i = 0; i + days < window.length; i++) {
      const move = pctChange(window[i]!.value, window[i + days]!.value);
      if (move !== null) moves.push(move);
    }
    const sampleSize = moves.length;
    const separate = Math.floor((window.length - 1) / days);
    if (sampleSize < config.minSample || separate < config.minSeparate) return { days, kind: "insufficient", sampleSize };
    moves.sort((a, b) => a - b);
    const low = nearestRank(moves, config.percentiles.lower);
    const high = nearestRank(moves, config.percentiles.upper);
    return { days, kind: "band", lower: noChange * (1 + low / 100), upper: noChange * (1 + high / 100), sampleSize };
  });

  return { rateDate: anchor.date, noChange, horizons };
}

/**
 * The date `days` TCMB publishing days after `asOf` (weekdays that are not holidays in the
 * `TCMB_EVDS` entries of `calendar`), counted strictly after `asOf`. When a year on the way has no
 * `TCMB_EVDS` entry, that year counts weekdays only and `calendarIncomplete` is true. Throws on a
 * bad `asOf` or when `days` is not a positive integer. Callers pass the band's `rateDate` (the
 * anchor) as `asOf`, since a band spans h records after it; a later date would drop publishing days.
 */
export function horizonEndDate(
  asOf: string,
  days: number,
  calendar: CalendarFile,
): { date: string; calendarIncomplete: boolean } {
  const start = utcNoon(asOf);
  if (!isPositiveInt(days)) throw new Error(`days must be a positive integer, got ${days}`);
  const entries = calendar.filter((e) => e.source === EVDS);
  const holidays = new Set(entries.flatMap((e) => e.holidays));
  const years = new Set(entries.map((e) => e.year));
  let calendarIncomplete = false;
  let counted = 0;
  let t = start;
  while (counted < days) {
    t += DAY_MS;
    const iso = isoOf(t);
    if (!years.has(Number(iso.slice(0, 4)))) calendarIncomplete = true;
    const weekday = new Date(t).getUTCDay();
    if (weekday === 0 || weekday === 6 || holidays.has(iso)) continue;
    counted += 1;
  }
  return { date: isoOf(t), calendarIncomplete };
}

/** Which window a backtest or band uses: `windowDays` ("standard") or `recentWindowDays` ("recent"). */
export type BandWindow = "standard" | "recent";

/** One backtest period of one horizon. `hitRate` is in percent, unrounded; `null` when nothing was tested. */
export interface BacktestPeriod {
  readonly period: string;
  readonly start: string;
  /** The period's last date: its configured end, or the latest EVDS Rate Date for an open end (`null` only for a series with no EVDS record). */
  readonly end: string | null;
  /** Start dates with an outcome and a band (others are skipped). */
  readonly tested: number;
  /** Tested starts whose outcome fell inside the band, edges included. */
  readonly hits: number;
  readonly hitRate: number | null;
  /** `ceil(tested / days)`: an approximate count of the non-overlapping outcomes the hit rate rests on (exact when the tested starts are consecutive). */
  readonly separate: number;
}

/** The backtest of every horizon with one window. */
export interface BacktestRun {
  readonly window: BandWindow;
  readonly windowDays: number;
  readonly horizons: readonly { readonly days: number; readonly periods: readonly BacktestPeriod[] }[];
}

/** One horizon's backtest with one window: the input of `horizonStatus`. */
export interface HorizonRun {
  readonly window: BandWindow;
  readonly windowDays: number;
  readonly periods: readonly BacktestPeriod[];
}

/** A backtest period with its verdict. */
export interface PeriodResult extends BacktestPeriod {
  readonly passed: boolean;
}

export type OutlookStatus = "pass" | "caution" | "held";

/** The status of one horizon: the reported run, and the other run (if any) kept for disclosure. */
export interface HorizonStatus {
  readonly status: OutlookStatus;
  readonly window: BandWindow;
  readonly windowDays: number;
  readonly hitRate: readonly PeriodResult[];
  readonly retry: { readonly window: BandWindow; readonly windowDays: number; readonly hitRate: readonly PeriodResult[] } | null;
}

/** One horizon of an Outlook file. `lower`/`upper` are null (and the status held) without a current band. */
export interface OutlookHorizon {
  readonly days: number;
  readonly endDate: string;
  readonly calendarIncomplete: boolean;
  readonly lower: number | null;
  readonly upper: number | null;
  readonly window: BandWindow;
  readonly windowDays: number;
  readonly sampleSize: number;
  readonly hitRate: readonly PeriodResult[];
  readonly retry: HorizonStatus["retry"];
  readonly status: OutlookStatus;
}

/** The Outlook of one pair (`data/derived/outlook-{code}.json`). There is no midpoint or forecast. */
export interface Outlook {
  readonly pair: string;
  readonly asOf: string;
  readonly noChange: number;
  readonly horizons: readonly OutlookHorizon[];
}

function assertOutlookConfig(config: OutlookConfig): void {
  assertConfig(config);
  const { recentWindowDays, hitRate, testPeriods } = config;
  if (!isPositiveInt(recentWindowDays)) {
    throw new Error(`OutlookConfig.recentWindowDays must be a positive integer, got ${recentWindowDays}`);
  }
  const { heldBelow, passMin, target, passMax } = hitRate ?? ({} as OutlookConfig["hitRate"]);
  const ordered = [0, heldBelow, passMin, target, passMax, 100];
  if (!ordered.every((v, i) => typeof v === "number" && Number.isFinite(v) && (i === 0 || ordered[i - 1]! <= v))) {
    throw new Error(`OutlookConfig.hitRate must satisfy 0 ≤ heldBelow ≤ passMin ≤ target ≤ passMax ≤ 100, got ${JSON.stringify(hitRate)}`);
  }
  if (!Array.isArray(testPeriods) || testPeriods.length === 0) throw new Error("OutlookConfig.testPeriods must not be empty");
  const ids = new Set<string>();
  for (const p of testPeriods) {
    utcNoon(p.start);
    if (p.end !== null) utcNoon(p.end);
    if (typeof p.id !== "string" || p.id === "" || ids.has(p.id)) throw new Error(`OutlookConfig.testPeriods ids must be unique and non-empty, got ${JSON.stringify(p.id)}`);
    if (p.end !== null && p.end < p.start) throw new Error(`OutlookConfig.testPeriods ${p.id} ends before it starts`);
    ids.add(p.id);
  }
}

/** The EVDS records of a one-pair series, sorted by date (input untouched). Throws on mixed pairs. */
function evdsSorted(series: readonly SeriesRecord[], fn: string): SeriesRecord[] {
  const pairs = new Set(series.map((r) => r.pair));
  if (pairs.size > 1) throw new Error(`${fn} expects one pair, got ${[...pairs].join(", ")}`);
  return series
    .filter((r) => r.source === EVDS)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

const windowDaysOf = (config: OutlookConfig, window: BandWindow): number =>
  window === "standard" ? config.windowDays : config.recentWindowDays;

/**
 * The backtest of one pair's bands (FR-19), per horizon and test period. Only EVDS records count.
 * Every EVDS Rate Date s inside a period is a start: the band at s is computed from the records up
 * to and including s only (no look-ahead), over `windowDays` ("standard") or `recentWindowDays`
 * ("recent") records, and the outcome is the EVDS record exactly h records after s. A hit is
 * `lower ≤ outcome ≤ upper`. A start without a record h ahead, or whose band is insufficient, is
 * skipped. `hitRate = hits / tested · 100` (unrounded), `null` when nothing was tested.
 */
export function backtest(series: readonly SeriesRecord[], config: OutlookConfig = BAND_CONFIG, window: BandWindow = "standard"): BacktestRun {
  assertOutlookConfig(config);
  if (window !== "standard" && window !== "recent") throw new Error(`window must be "standard" or "recent", got ${JSON.stringify(window)}`);
  const evds = evdsSorted(series, "backtest");
  const windowDays = windowDaysOf(config, window);
  const bandConfig: BandConfig = { ...config, windowDays };
  const last = evds[evds.length - 1]?.date ?? null;
  const shortest = Math.min(...config.horizons);

  const counts = config.horizons.map(() => config.testPeriods.map(() => ({ tested: 0, hits: 0 })));
  const ends = config.testPeriods.map((p) => p.end ?? last);
  for (let i = 0; i < evds.length && i + shortest < evds.length; i++) {
    const date = evds[i]!.date;
    const inPeriods = config.testPeriods.map((p, k) => date >= p.start && ends[k] !== null && date <= ends[k]!);
    if (!inPeriods.some(Boolean)) continue;
    const bands = computeBands(evds.slice(Math.max(0, i + 1 - windowDays), i + 1), date, bandConfig);
    bands.horizons.forEach((band, j) => {
      const outcome = evds[i + band.days];
      if (outcome === undefined || band.kind !== "band") return;
      const hit = band.lower <= outcome.value && outcome.value <= band.upper;
      inPeriods.forEach((inside, k) => {
        if (!inside) return;
        counts[j]![k]!.tested += 1;
        if (hit) counts[j]![k]!.hits += 1;
      });
    });
  }

  return {
    window,
    windowDays,
    horizons: config.horizons.map((days, j) => ({
      days,
      periods: config.testPeriods.map((p, k): BacktestPeriod => {
        const { tested, hits } = counts[j]![k]!;
        return {
          period: p.id,
          start: p.start,
          end: ends[k]!,
          tested,
          hits,
          hitRate: tested === 0 ? null : (hits / tested) * 100,
          separate: Math.ceil(tested / days),
        };
      }),
    })),
  };
}

/** A period passes when it was tested and `passMin ≤ hitRate ≤ passMax`. */
export function periodPasses(period: BacktestPeriod, config: OutlookConfig = BAND_CONFIG): boolean {
  return period.hitRate !== null && config.hitRate.passMin <= period.hitRate && period.hitRate <= config.hitRate.passMax;
}

const withVerdicts = (run: HorizonRun, config: OutlookConfig): PeriodResult[] =>
  run.periods.map((p) => ({ ...p, passed: periodPasses(p, config) }));

const allPass = (run: HorizonRun, config: OutlookConfig): boolean =>
  run.periods.length > 0 && run.periods.every((p) => periodPasses(p, config));

/**
 * The status of one horizon from its standard-window backtest (`first`) and the recent-window retry
 * (`retry`, `null` when none ran). Every period of `first` passes → pass (standard); else every
 * period of `retry` passes → pass (recent); else `first` is reported and the status is held when a
 * period has no tests or a hit rate below `heldBelow`, caution otherwise. The run not reported is
 * kept as `retry` for disclosure.
 */
export function horizonStatus(first: HorizonRun, retry: HorizonRun | null, config: OutlookConfig = BAND_CONFIG): HorizonStatus {
  const disclose = (run: HorizonRun | null) =>
    run === null ? null : { window: run.window, windowDays: run.windowDays, hitRate: withVerdicts(run, config) };
  const report = (status: OutlookStatus, run: HorizonRun, other: HorizonRun | null): HorizonStatus => ({
    status,
    window: run.window,
    windowDays: run.windowDays,
    hitRate: withVerdicts(run, config),
    retry: disclose(other),
  });
  if (allPass(first, config)) return report("pass", first, retry);
  if (retry !== null && allPass(retry, config)) return report("pass", retry, first);
  const held = first.periods.length === 0 || first.periods.some((p) => p.hitRate === null || p.hitRate < config.hitRate.heldBelow);
  return report(held ? "held" : "caution", first, retry);
}

/**
 * The Outlook of one pair, or `null` when its series has no EVDS record. `asOf` is the latest EVDS
 * Rate Date and `noChange` its Rate. Per horizon: the standard backtest, the recent one only for a
 * horizon that failed, the status, then the current band with the reported window as of `asOf`
 * (no current band ⇒ `lower`/`upper` null and held), and the end date `horizonEndDate(asOf, days,
 * calendar)`. Full precision; no midpoint or forecast.
 */
export function buildOutlook(series: readonly SeriesRecord[], calendar: CalendarFile, config: OutlookConfig = BAND_CONFIG): Outlook | null {
  assertOutlookConfig(config);
  const evds = evdsSorted(series, "buildOutlook");
  const latest = evds[evds.length - 1];
  if (!latest) return null;
  const asOf = latest.date;

  const standard = backtest(evds, config, "standard");
  const runOf = (run: BacktestRun, j: number): HorizonRun => ({ window: run.window, windowDays: run.windowDays, periods: run.horizons[j]!.periods });
  const failed = standard.horizons.some((_, j) => !allPass(runOf(standard, j), config));
  const recent = failed ? backtest(evds, config, "recent") : null;

  const bandsByWindow = new Map<BandWindow, BandsResult>();
  const bandsFor = (window: BandWindow): BandsResult => {
    let bands = bandsByWindow.get(window);
    if (!bands) {
      bands = computeBands(evds, asOf, { ...config, windowDays: windowDaysOf(config, window) });
      bandsByWindow.set(window, bands);
    }
    return bands;
  };

  const horizons = config.horizons.map((days, j): OutlookHorizon => {
    const first = runOf(standard, j);
    const verdict = horizonStatus(first, allPass(first, config) || recent === null ? null : runOf(recent, j), config);
    const band = bandsFor(verdict.window).horizons[j]!;
    const end = horizonEndDate(asOf, days, calendar);
    const hasBand = band.kind === "band";
    return {
      days,
      endDate: end.date,
      calendarIncomplete: end.calendarIncomplete,
      lower: hasBand ? band.lower : null,
      upper: hasBand ? band.upper : null,
      window: verdict.window,
      windowDays: verdict.windowDays,
      sampleSize: band.sampleSize,
      hitRate: verdict.hitRate,
      retry: verdict.retry,
      status: hasBand ? verdict.status : "held",
    };
  });

  return { pair: latest.pair, asOf, noChange: latest.value, horizons };
}
