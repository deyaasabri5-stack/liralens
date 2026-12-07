/**
 * Pure helpers of the Learn charts (Story 6.5, SeriesChart): the range window, line segments, the
 * "View as table" rows, the text summary, the keyboard year step and the crosshair texts of an
 * official series (`cpi-yoy`, `policy-rate`; never FX Rates). No Plot and no DOM, so they are
 * unit-tested directly (tests/unit/series-chart.test.ts); in the browser only the lazy draw module
 * (series-chart-draw.ts) imports them, and the Astro frame uses the names at build time.
 *
 * Observations are ascending by date (as SeriesFile guarantees). Every point shown is a published
 * Observation: nothing is added, interpolated or carried forward, and gaps stay gaps. Numbers and
 * dates go through src/i18n/format.ts only; the words are neutral and never forecast.
 */
import type { Locale } from "../../../site.config";
import { isolateFor } from "../../i18n/bidi";
import { formatLevelPercent, formatMonth, formatRateDate } from "../../i18n/format";
import { t, type MessageKey } from "../../i18n/t";
import type { LearnChart } from "../../lib/content/learn-schemas";
import { OFFICIAL_SERIES, type OfficialSeriesId } from "../../lib/data/schemas";
import { sourceLabel, type SourceId } from "../../lib/sources";
import { STEP_KEYS, type StepKey } from "./crosshair";
import { dayNumber, minusMonths } from "./range";

export { STEP_KEYS, type StepKey };

/** A Learn chart's range (meta.yaml `charts[].range`): fixed per chart. */
export type SeriesRange = LearnChart["range"];

/** What the chart needs of an Observation. */
export interface SeriesPoint {
  readonly date: string;
  readonly value: number;
  /** Its Data Source; captions show the source's label in the page language (`sourceLabel`). */
  readonly source: SourceId;
}

/** The series a SeriesChart may draw: the official ones (never the survey, never FX Rates). */
export const isChartSeries = (id: string): id is OfficialSeriesId => Object.hasOwn(OFFICIAL_SERIES, id);

/** The chart's h2 name per series. */
const SERIES_NAME: Readonly<Record<OfficialSeriesId, MessageKey>> = {
  "cpi-yoy": "SeriesChart.nameCpiYoy",
  "policy-rate": "SeriesChart.namePolicyRate",
};

/** The range as a name ("past year", "all data"): the History Chart's period names. */
const PERIOD_NAME: Readonly<Record<SeriesRange, MessageKey>> = {
  "1m": "Chart.period1M",
  "1y": "Chart.period1Y",
  "5y": "Chart.period5Y",
  all: "Chart.periodAll",
};

/** The months each fixed range spans back from the latest Observation. */
const RANGE_MONTHS: Readonly<Record<Exclude<SeriesRange, "all">, number>> = { "1m": 1, "1y": 12, "5y": 60 };

/** The most calendar days between two policy-rate Observations before the line breaks (D3). */
export const POLICY_GAP_DAYS = 400;

/** "Annual consumer price inflation" / "TCMB policy rate". */
export function seriesName(id: OfficialSeriesId, lang: Locale): string {
  return t(lang, SERIES_NAME[id]);
}

/** The focusable plot's accessible name: "Annual consumer price inflation chart, all data". */
export function seriesChartName(id: OfficialSeriesId, range: SeriesRange, lang: Locale): string {
  return t(lang, "SeriesChart.chartName", { name: seriesName(id, lang), period: t(lang, PERIOD_NAME[range]) });
}

/** The keyboard shortcuts note: months for a monthly series, values otherwise. */
export function seriesKeysNote(id: OfficialSeriesId, lang: Locale): string {
  return t(lang, OFFICIAL_SERIES[id].monthly ? "SeriesChart.keysMonthly" : "SeriesChart.keys");
}

export interface SeriesWindow<T> {
  /** The Observations dated from `start` to `end`, inclusive, ascending. */
  readonly records: T[];
  /** The window's first day (never before the earliest Observation), or null with no Observation. */
  readonly start: string | null;
  /** The latest Observation's date, or null with no Observation. */
  readonly end: string | null;
}

/**
 * The Observations shown for `range` (D2): those dated within 1 month, 1 year or 5 years back from
 * the latest Observation (calendar arithmetic, day clamped to the month end), inclusive; "all" is
 * every Observation. No Observation gives an empty window.
 */
export function seriesWindow<T extends { readonly date: string }>(records: readonly T[], range: SeriesRange): SeriesWindow<T> {
  const first = records[0];
  const last = records.at(-1);
  if (first === undefined || last === undefined) return { records: [], start: null, end: null };
  const end = last.date;
  const wanted = range === "all" ? first.date : minusMonths(end, RANGE_MONTHS[range]);
  const start = wanted < first.date ? first.date : wanted;
  return { records: records.filter((r) => r.date >= start && r.date <= end), start, end };
}

/**
 * True when the line must break between consecutive Observations `a` and `b` (D3): for a monthly
 * series (`cpi-yoy`) when `b` is more than one calendar month after `a`; for `policy-rate` when
 * they are more than 400 days apart (a rate stays in force until the next decision).
 */
export function isGap(id: OfficialSeriesId, a: string, b: string): boolean {
  return OFFICIAL_SERIES[id].monthly ? b > minusMonths(a, -1) : dayNumber(b) - dayNumber(a) > POLICY_GAP_DAYS;
}

/** The Observations split into line segments at each gap (D3). Nothing is added. */
export function seriesSegments<T extends { readonly date: string }>(records: readonly T[], id: OfficialSeriesId): T[][] {
  const segments: T[][] = [];
  let current: T[] = [];
  records.forEach((r, i) => {
    const prev = records[i - 1];
    if (prev !== undefined && isGap(id, prev.date, r.date)) {
      segments.push(current);
      current = [];
    }
    current.push(r);
  });
  if (current.length > 0) segments.push(current);
  return segments;
}

/** The line's shape (D3): `cpi-yoy` straight between months, `policy-rate` a step after each decision. */
export const seriesCurve = (id: OfficialSeriesId): "linear" | "step-after" => (OFFICIAL_SERIES[id].monthly ? "linear" : "step-after");

/**
 * The table rows (D4): one per calendar month that has an Observation (its last Observation in that
 * month), oldest first. Months without data are not listed.
 */
export function seriesTableRows<T extends { readonly date: string }>(records: readonly T[]): T[] {
  return records.filter((r, i) => {
    const next = records[i + 1];
    return next === undefined || next.date.slice(0, 7) !== r.date.slice(0, 7);
  });
}

export interface SeriesTableModel {
  readonly caption: string;
  readonly headers: readonly [string, string];
  /** Month and value per row, oldest first. */
  readonly rows: readonly (readonly [string, string])[];
}

/**
 * The table of the Observations in view (non-empty): caption names series, range and source (D4).
 * A non-monthly series (the policy rate) says its rows are decisions, so months without one do not
 * read as months without a rate.
 */
export function seriesTable(records: readonly SeriesPoint[], id: OfficialSeriesId, range: SeriesRange, lang: Locale): SeriesTableModel {
  const rows = seriesTableRows(records);
  if (rows.length === 0) throw new RangeError("seriesTable: no Observations");
  return {
    caption: t(lang, OFFICIAL_SERIES[id].monthly ? "SeriesChart.tableCaption" : "SeriesChart.tableCaptionDecisions", {
      name: seriesName(id, lang),
      period: t(lang, PERIOD_NAME[range]),
      source: sourceLabels(rows, lang),
    }),
    headers: [t(lang, "SeriesChart.colMonth"), t(lang, "SeriesChart.colValue")],
    rows: rows.map((r) => [formatMonth(r.date, lang), formatLevelPercent(r.value, lang)] as const),
  };
}

/** The distinct source labels of `records` in `lang`, in first-appearance order, joined by ", ". */
function sourceLabels(records: readonly SeriesPoint[], lang: Locale): string {
  return [...new Set(records.map((r) => sourceLabel(r.source, lang)))].join(", ");
}

/** The caption under the plot: "{source} · {latest month}", or null with no Observation. */
export function seriesCaption(records: readonly SeriesPoint[], lang: Locale): string | null {
  const last = records.at(-1);
  if (last === undefined) return null;
  return t(lang, "SeriesChart.caption", { source: sourceLabels(records, lang), month: formatMonth(last.date, lang) });
}

/**
 * The value a year before `latest` (D5), with the month it is for: for `cpi-yoy` the Observation of
 * the same month one year earlier; for `policy-rate` the last Observation on or before the date one
 * year earlier (the rate then in force), reported for that date's month, unless more than 400 days
 * lie between that decision and the date (a gap, D3). Null when there is none.
 * `history` is the whole file, ascending.
 */
export function yearEarlier(
  history: readonly SeriesPoint[],
  latest: SeriesPoint,
  id: OfficialSeriesId,
): { readonly date: string; readonly value: number } | null {
  const target = minusMonths(latest.date, 12);
  if (OFFICIAL_SERIES[id].monthly) {
    const hit = history.find((r) => r.date === target);
    return hit === undefined ? null : { date: hit.date, value: hit.value };
  }
  let inForce: SeriesPoint | undefined;
  for (const r of history) {
    if (r.date > target) break;
    inForce = r;
  }
  // A decision before a gap the line breaks at (D3) is not "in force" across that gap.
  if (inForce === undefined || isGap(id, inForce.date, target)) return null;
  return { date: target, value: inForce.value };
}

/** The highest Observation in `records` (non-empty); on a tie the earliest. */
export function highest<T extends SeriesPoint>(records: readonly T[]): T {
  let top = records[0];
  if (top === undefined) throw new RangeError("highest: no Observations");
  for (const r of records) if (r.value > top.value) top = r;
  return top;
}

/**
 * The text summary (D5) of the Observations in view (`records`, ascending), with `history` (the
 * whole file) for the year-earlier value. Empty: "No data yet for this chart."; one Observation: its
 * own sentence; otherwise the latest value and month, the value a year earlier (omitted when there
 * is none) and the highest value in view with its month (earliest when tied).
 */
export function seriesSummary(records: readonly SeriesPoint[], history: readonly SeriesPoint[], id: OfficialSeriesId, lang: Locale): string {
  const latest = records.at(-1);
  if (latest === undefined) return t(lang, "SeriesChart.empty");
  const value = (v: number) => formatLevelPercent(v, lang);
  if (records.length === 1) return t(lang, "SeriesChart.summaryOne", { value: value(latest.value), month: formatMonth(latest.date, lang) });
  const sentences = [t(lang, "SeriesChart.summaryLatest", { value: value(latest.value), month: formatMonth(latest.date, lang) })];
  const before = yearEarlier(history, latest, id);
  if (before !== null) sentences.push(t(lang, "SeriesChart.summaryYearEarlier", { value: value(before.value), month: formatMonth(before.date, lang) }));
  const top = highest(records);
  sentences.push(t(lang, "SeriesChart.summaryHighest", { value: value(top.value), month: formatMonth(top.date, lang) }));
  return sentences.join(" ");
}

/**
 * The index after pressing `key` at `index` (null: no crosshair yet, any step key places it on the
 * last Observation). ← → move one Observation; Home/End go to the first/last; PageUp (D6) goes to
 * the last Observation on or before the date one year earlier, else the first; PageDown to the
 * first on or after the date one year later, else the last. Always clamped to `[0, n-1]`.
 */
export function seriesStepIndex(records: readonly { readonly date: string }[], index: number | null, key: StepKey): number {
  const n = records.length;
  if (n === 0) throw new RangeError("seriesStepIndex: no Observations");
  const last = n - 1;
  if (index === null) return last;
  const i = Math.min(Math.max(0, Math.round(index)), last);
  switch (key) {
    case "ArrowLeft":
      return Math.max(0, i - 1);
    case "ArrowRight":
      return Math.min(last, i + 1);
    case "Home":
      return 0;
    case "End":
      return last;
    case "PageUp": {
      const target = minusMonths(records[i]!.date, 12);
      for (let j = i; j >= 0; j--) if (records[j]!.date <= target) return j;
      return 0;
    }
    case "PageDown": {
      const target = minusMonths(records[i]!.date, -12);
      for (let j = i; j <= last; j++) if (records[j]!.date >= target) return j;
      return last;
    }
  }
}

/** The date of an Observation as shown: its month for a monthly series, else its day. */
export function seriesDateText(point: SeriesPoint, id: OfficialSeriesId, lang: Locale): string {
  return OFFICIAL_SERIES[id].monthly ? formatMonth(point.date, lang) : formatRateDate(point.date, lang);
}

/** The Crosshair label's lines: the date, the value and the Data Source label (each bidi-isolated in Arabic, Story 7.6). */
export function seriesLabel(point: SeriesPoint, id: OfficialSeriesId, lang: Locale): string[] {
  return [seriesDateText(point, id, lang), formatLevelPercent(point.value, lang), sourceLabel(point.source, lang)].map((s) =>
    isolateFor(lang, s),
  );
}

/**
 * The live-region text (D7): "Oct 2026, 47.1 percent, source TÜİK via TCMB EVDS"; in TR the source
 * reads "TÜİK (TCMB EVDS üzerinden)".
 */
export function seriesAnnouncement(point: SeriesPoint, id: OfficialSeriesId, lang: Locale): string {
  return t(lang, "SeriesChart.announce", {
    date: seriesDateText(point, id, lang),
    value: formatLevelPercent(point.value, lang, { symbol: false }),
    source: sourceLabel(point.source, lang),
  });
}
