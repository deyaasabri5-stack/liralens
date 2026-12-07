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
 * `BAND_CONFIG` is the one home of the band numbers; nothing else restates them.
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
}

/**
 * The single band configuration. `windowDays` (≈5 years of Rate Dates) and `minSample` are
 * [ASSUMPTION] values (D1); Story 5.3 adds the recent window and test periods here.
 */
export const BAND_CONFIG = {
  windowDays: 1260,
  percentiles: { lower: 0.1, upper: 0.9 },
  horizons: [5, 20, 60],
  minSample: 250,
} as const satisfies BandConfig;

/** A horizon with enough moves: the band edges as Rates (TRY per unit), unrounded. */
export interface BandHorizon {
  readonly days: number;
  readonly kind: "band";
  readonly lower: number;
  readonly upper: number;
  readonly sampleSize: number;
}

/** A horizon with fewer moves than `minSample`: no band. */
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
  const { windowDays, minSample, horizons, percentiles } = config;
  if (!isPositiveInt(windowDays)) throw new Error(`BandConfig.windowDays must be a positive integer, got ${windowDays}`);
  if (!isPositiveInt(minSample)) throw new Error(`BandConfig.minSample must be a positive integer, got ${minSample}`);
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
 * from the last `windowDays` EVDS records up to and including the anchor. Input is not mutated and
 * its order is not trusted. Throws on a bad `asOf`, a series mixing pairs or an invalid config.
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
    if (sampleSize < config.minSample) return { days, kind: "insufficient", sampleSize };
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
