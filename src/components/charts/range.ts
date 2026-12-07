/**
 * Pure helpers of the History Chart (Story 2.1): the range window, line segments, axis ticks and
 * the captions. No Plot and no DOM here, so they are unit-tested directly
 * (tests/unit/chart-range.test.ts); only the lazy draw module (rate-chart-draw.ts) imports them in
 * the browser, so the labels they read never reach a page's initial JS.
 *
 * Rate Dates stay ISO `YYYY-MM-DD` strings. Date arithmetic here is UTC day arithmetic on their
 * parts (`Date.UTC`), never local-time parsing.
 */
import type { Locale } from "../../../site.config";
import { formatChartTick, formatIsolatedList, formatRateDate } from "../../i18n/format";
import { t } from "../../i18n/t";
import type { SourceId } from "../../lib/data/schemas";
import { sourceLabel } from "../../lib/sources";

/** The Range chips, in display order. */
export const RANGES = ["1M", "1Y", "5Y", "All"] as const;
export type Range = (typeof RANGES)[number];
/** The chip checked when the page loads. */
export const DEFAULT_RANGE: Range = "1Y";

export const isRange = (value: unknown): value is Range => (RANGES as readonly unknown[]).includes(value);

/** Pairs whose history must start in January 2005 (FR-6): their caption names the new lira. */
export const NEW_LIRA_PAIRS: readonly string[] = ["USD/TRY", "EUR/TRY", "GBP/TRY"];

/** The months each fixed range spans back from the latest Rate Date. */
const RANGE_MONTHS: Readonly<Record<Exclude<Range, "All">, number>> = { "1M": 1, "1Y": 12, "5Y": 60 };

const DAY_MS = 86_400_000;

interface Ymd {
  readonly y: number;
  readonly m: number; // 1–12
  readonly d: number;
}

function parseIso(iso: string): Ymd {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new RangeError(`Not a YYYY-MM-DD date: ${JSON.stringify(iso)}`);
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) };
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");
const toIso = ({ y, m, d }: Ymd) => `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Days since 1970-01-01 of an ISO date (UTC calendar arithmetic). */
export function dayNumber(iso: string): number {
  const { y, m, d } = parseIso(iso);
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

/** The UTC midnight `Date` of an ISO date, built from its parts (for Plot's time scale). */
export function isoToUtcDate(iso: string): Date {
  return new Date(dayNumber(iso) * DAY_MS);
}

/** The ISO date of a UTC `Date` (the inverse of `isoToUtcDate`). */
export function utcDateToIso(value: Date): string {
  return value.toISOString().slice(0, 10);
}

/** `iso` minus `months` calendar months; the day is clamped to the end of the target month. */
export function minusMonths(iso: string, months: number): string {
  const { y, m, d } = parseIso(iso);
  const index = y * 12 + (m - 1) - months;
  const ty = Math.floor(index / 12);
  const tm = (index % 12) + 1;
  return toIso({ y: ty, m: tm, d: Math.min(d, daysInMonth(ty, tm)) });
}

/** `iso` minus `days` calendar days (negative adds), by UTC day arithmetic. */
export function minusDays(iso: string, days: number): string {
  return utcDateToIso(new Date((dayNumber(iso) - days) * DAY_MS));
}

export interface RangeWindow<T> {
  /** The records dated from `start` to `end`, inclusive, in file order. */
  readonly records: T[];
  /** The window's first day: never before the earliest record. */
  readonly start: string;
  /** The latest Rate Date in the file. */
  readonly end: string;
  /** True when the window starts at the pair's earliest Rate (the range caption shows). */
  readonly startsAtEarliest: boolean;
}

/**
 * The records shown for `range`. The window ends at the latest Rate Date in `records` (ascending
 * by date, as RatesFile guarantees) and starts 1 month, 1 year or 5 years before it (calendar
 * arithmetic, day clamped to the month end), inclusive; "All" starts at the earliest record. The
 * start is never before the earliest record. Throws for no records.
 */
export function rangeWindow<T extends { readonly date: string }>(records: readonly T[], range: Range): RangeWindow<T> {
  const first = records[0];
  const last = records.at(-1);
  if (first === undefined || last === undefined) throw new RangeError("rangeWindow: no records");
  const end = last.date;
  const wanted = range === "All" ? first.date : minusMonths(end, RANGE_MONTHS[range]);
  const startsAtEarliest = wanted <= first.date;
  const start = startsAtEarliest ? first.date : wanted;
  return { records: records.filter((r) => r.date >= start && r.date <= end), start, end, startsAtEarliest };
}

/** The calendar days a centred chart (Story 2.6, an Event page) shows each side of its centre. */
export const CENTRED_WINDOW_DAYS = 90;

/** The range a centred chart draws with: it sets only the axis unit, table sampling and crosshair steps. */
export const CENTRED_RANGE: Range = "1Y";

export interface CentredWindow<T> extends RangeWindow<T> {
  /** True when the data cut the window short at either end (it is not the full ±days). */
  readonly clamped: boolean;
}

/** True when `records` hold at least one record within `days` calendar days of `center` (a centred chart can draw). */
export function hasCentredRecords(
  records: readonly { readonly date: string }[],
  center: string,
  days: number = CENTRED_WINDOW_DAYS,
): boolean {
  const c = dayNumber(center);
  return records.some((r) => Math.abs(dayNumber(r.date) - c) <= days);
}

/**
 * The records within `days` calendar days either side of `center` (an ISO Rate Date), inclusive,
 * for a centred chart (Story 2.6). The window runs from `center` − `days` to `center` + `days`
 * (calendar days), clamped to the data: `start` is never before the earliest record and `end` never
 * after the latest; `clamped` says whether either end was cut. `startsAtEarliest` is true when the wanted start
 * reaches the earliest record (the range caption shows). Throws for no records, or when no record
 * lies in the window.
 */
export function centredWindow<T extends { readonly date: string }>(
  records: readonly T[],
  center: string,
  days: number = CENTRED_WINDOW_DAYS,
): CentredWindow<T> {
  const first = records[0];
  const last = records.at(-1);
  if (first === undefined || last === undefined) throw new RangeError("centredWindow: no records");
  const wantedStart = minusDays(center, days);
  const wantedEnd = minusDays(center, -days);
  const startsAtEarliest = wantedStart <= first.date;
  const start = startsAtEarliest ? first.date : wantedStart;
  const endClamped = wantedEnd > last.date;
  const end = endClamped ? last.date : wantedEnd;
  const inView = records.filter((r) => r.date >= start && r.date <= end);
  if (inView.length === 0) throw new RangeError(`centredWindow: no record within ${days} days of ${center}`);
  return { records: inView, start, end, startsAtEarliest, clamped: wantedStart < first.date || endClamped };
}

/** The most weekdays that may lie between two consecutive Rate Dates before the line breaks (FR-5). */
export const MAX_JOINED_GAP_WEEKDAYS = 5;

/** How many weekdays (Mon–Fri) lie strictly between the ISO dates `a` and `b` (a < b), counting at most `cap + 1`. */
export function weekdaysBetween(a: string, b: string, cap = Number.POSITIVE_INFINITY): number {
  let count = 0;
  for (let day = dayNumber(a) + 1; day < dayNumber(b); day++) {
    const w = (((day + 4) % 7) + 7) % 7; // 0 = Sunday; 1970-01-01 was a Thursday.
    if (w >= 1 && w <= 5) {
      count += 1;
      if (count > cap) break;
    }
  }
  return count;
}

/**
 * The records split into line segments: a new segment starts where more than 5 weekdays lie
 * strictly between consecutive Rate Dates (a source outage). Weekends and shorter gaps stay joined.
 * Nothing is added: every point is a published record.
 */
export function lineSegments<T extends { readonly date: string }>(records: readonly T[]): T[][] {
  const segments: T[][] = [];
  let current: T[] = [];
  records.forEach((r, i) => {
    const prev = records[i - 1];
    if (prev !== undefined && weekdaysBetween(prev.date, r.date, MAX_JOINED_GAP_WEEKDAYS) > MAX_JOINED_GAP_WEEKDAYS) {
      segments.push(current);
      current = [];
    }
    current.push(r);
  });
  if (current.length > 0) segments.push(current);
  return segments;
}

export interface ChartCaptions {
  /** "Data starts 2005 (new lira)" or "Data from {date}" when the window starts at the earliest Rate; else null. */
  readonly range: string | null;
  /** "Source: {sources}. Latest rate: {date}." from the records in view. */
  readonly source: string;
}

/**
 * The captions under the chart. `records` are the records in view (non-empty); `pair` is the
 * page's pair. Sources are the distinct `source` ids of those records in first-appearance order,
 * by their registry label (ECB and ECB-derived records read "ECB"); the date is the latest Rate
 * Date in view, never the build time.
 */
export function chartCaptions(
  records: readonly { readonly date: string; readonly source: SourceId }[],
  pair: string,
  startsAtEarliest: boolean,
  lang: Locale,
): ChartCaptions {
  const first = records[0];
  const last = records.at(-1);
  if (first === undefined || last === undefined) throw new RangeError("chartCaptions: no records");
  const ids = [...new Set(records.map((r) => r.source))];
  const sources = formatIsolatedList(
    ids.map((id) => sourceLabel(id, lang)),
    lang,
  );
  const range = !startsAtEarliest
    ? null
    : NEW_LIRA_PAIRS.includes(pair)
      ? t(lang, "Chart.dataStarts2005")
      : t(lang, "Chart.dataFrom", { date: formatRateDate(first.date, lang) });
  return { range, source: t(lang, "Chart.source", { sources, date: formatRateDate(last.date, lang) }) };
}

/** The unit of the x-axis labels per range: day and month (1M), month and year (1Y) or year (5Y, All). */
export type TickUnit = "day" | "month" | "year";
export const TICK_UNIT: Readonly<Record<Range, TickUnit>> = { "1M": "day", "1Y": "month", "5Y": "year", All: "year" };

/** Steps (in candidate ticks) tried in order, so labels land on round intervals. */
const TICK_STEPS: Readonly<Record<TickUnit, readonly number[]>> = {
  day: [1, 2, 3, 4, 5],
  month: [1, 2, 3, 4, 6, 12],
  year: [1, 2, 5, 10, 20, 50],
};

/**
 * The x-axis tick dates (ISO) for a window from `start` to `end`, at most `maxTicks` of them:
 * Mondays for "day", first days of months for "month", 1 January for "year", thinned to a round
 * step aligned to the calendar (every 3rd month = Jan/Apr/Jul/Oct; every 5th year = 2005, 2010…).
 */
export function chartTicks(start: string, end: string, unit: TickUnit, maxTicks: number): string[] {
  const limit = Math.max(1, Math.floor(maxTicks));
  const s = parseIso(start);
  const candidates: { iso: string; ordinal: number }[] = [];
  if (unit === "day") {
    for (let day = dayNumber(start); day <= dayNumber(end); day++) {
      if ((((day + 4) % 7) + 7) % 7 === 1) candidates.push({ iso: utcDateToIso(new Date(day * DAY_MS)), ordinal: Math.floor(day / 7) });
    }
  } else if (unit === "month") {
    for (let index = s.y * 12 + s.m - 1; ; index++) {
      const iso = toIso({ y: Math.floor(index / 12), m: (index % 12) + 1, d: 1 });
      if (iso > end) break;
      if (iso >= start) candidates.push({ iso, ordinal: index });
    }
  } else {
    for (let y = s.y; ; y++) {
      const iso = toIso({ y, m: 1, d: 1 });
      if (iso > end) break;
      if (iso >= start) candidates.push({ iso, ordinal: y });
    }
  }
  // A window shorter than its unit (one Rate, or less than a month on 1Y): label its own ends instead.
  if (candidates.length === 0) return start === end ? [start] : limit >= 2 ? [start, end] : [start];
  const steps = TICK_STEPS[unit];
  for (const step of steps) {
    const picked = candidates.filter((c) => c.ordinal % step === 0);
    if (picked.length <= limit) return picked.map((c) => c.iso);
  }
  const step = Math.ceil(candidates.length / limit);
  return candidates.filter((_, i) => i % step === 0).map((c) => c.iso);
}

/** One x-axis label: day and short month, month and year, or year (src/i18n/format.ts formatChartTick). */
export function tickLabel(iso: string, unit: TickUnit, lang: Locale): string {
  return formatChartTick(iso, lang, unit);
}
