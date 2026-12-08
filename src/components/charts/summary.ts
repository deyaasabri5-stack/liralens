/**
 * Pure text builders of the History Chart (Story 2.2, UX-DR23): the focusable plot's accessible
 * name and the text summary below it. No Plot and no DOM, so they are unit-tested directly
 * (tests/unit/chart-summary.test.ts). In the browser only the lazy draw module imports them; the
 * Astro frame uses `chartName` at build time for the 1Y name in the markup.
 *
 * The change is always `pctChange` (src/lib/analytics/change.ts, AD-5); numbers and dates go
 * through src/i18n/format.ts only. Neutral verbs ("rose", "fell"), never hype.
 */
import type { Locale } from "../../../site.config";
import { formatPercent, formatRateDate } from "../../i18n/format";
import { t, type MessageKey } from "../../i18n/t";
import { pctChange } from "../../lib/analytics/change";
import { CALENDARS, type UpcomingEventType } from "../../lib/calendars";
import { formatChartValue, type ChartKind } from "./kind";
import { CENTRED_WINDOW_DAYS, type Range } from "./range";

/** The range as a name: "past month", "past year", "past 5 years", "all data". */
export const PERIOD_NAME: Readonly<Record<Range, MessageKey>> = {
  "1M": "Chart.period1M",
  "1Y": "Chart.period1Y",
  "5Y": "Chart.period5Y",
  All: "Chart.periodAll",
};

/** The range inside a sentence: "over the past month" / "son bir ayda" (All always uses "since"). */
const PERIOD_PHRASE: Readonly<Record<Exclude<Range, "All">, MessageKey>> = {
  "1M": "Chart.over1M",
  "1Y": "Chart.over1Y",
  "5Y": "Chart.over5Y",
};

/**
 * A centred chart's window (Story 2.6): its centre (an ISO Rate Date) while it spans the full ±90
 * days, or the actual first and last days when the data cut it short.
 */
export type CentredPeriod = string | { readonly start: string; readonly end: string };

/**
 * The window as a name: the range's ("past year"), or for a centred chart "90 days either side of
 * {center}", or "between {start} and {end}" when the data cut it short.
 */
export function periodName(range: Range, lang: Locale, center?: CentredPeriod): string {
  if (center === undefined) return t(lang, PERIOD_NAME[range]);
  if (typeof center === "string") {
    return t(lang, "Chart.periodAround", { days: String(CENTRED_WINDOW_DAYS), date: formatRateDate(center, lang) });
  }
  return t(lang, "Chart.between", { start: formatRateDate(center.start, lang), end: formatRateDate(center.end, lang) });
}

/** The plot's accessible name: "USD/TRY history chart, past year" (or, centred, "…, 90 days either side of 22 Jun 2023"). */
export function chartName(pair: string, range: Range, lang: Locale, center?: CentredPeriod): string {
  return t(lang, "Chart.name", { pair, period: periodName(range, lang, center) });
}

/**
 * The text summary of the records in view (`records` non-empty, ascending), e.g. "USD/TRY rose from
 * 32.1000 to 34.8200 over the past year (+8.5%)." With one record it states that Rate and its Rate
 * Date (no division). The period reads "since {first date}" for All or when the window starts at
 * the pair's earliest Rate. A centred chart (Story 2.6, `center` set) reads "between {first date}
 * and {last date}".
 *
 * Story 2.7: with `markers` ≥ 1 (the Events in the window) the sentence ends ", with N Event
 * Markers." ("1 Event Marker"; TR "… N olay işaretiyle."); 0 leaves it unchanged.
 *
 * Story 4.5: with `highlight` (the past-effects type and the count of its Events in the window) and
 * a count ≥ 1, a separate sentence follows ("3 TCMB rate decisions are marked."; D3, so the Story
 * 2.7 clause stays as it is); a count of 0 adds nothing.
 *
 * Direction comes from `pctChange(first, last)`: rose above 0, fell below 0, unchanged only at
 * exactly 0. When `pctChange` is null (a value it cannot divide by), the sentence drops the percent
 * and the direction is read from the two values themselves.
 *
 * `kind` (follow-up of 2026-12-08): for the lira strength index, `pair` is the index's name, values
 * have 2 decimals and the one-record sentence says "one value", not "one rate".
 */
export function chartSummary(
  records: readonly { readonly date: string; readonly value: number }[],
  range: Range,
  startsAtEarliest: boolean,
  pair: string,
  lang: Locale,
  center?: CentredPeriod,
  markers = 0,
  highlight?: ChartHighlight,
  kind: ChartKind = "rate",
): string {
  let sentence = summarySentence(records, range, startsAtEarliest, pair, lang, center, kind);
  if (markers >= 1) {
    // Story 2.7: ", with N Event Markers." replaces the sentence's final full stop.
    const clause = markers === 1 ? t(lang, "Chart.withEventMarker") : t(lang, "Chart.withEventMarkers", { n: String(markers) });
    sentence = sentence.replace(/\.$/, "") + clause;
  }
  if (highlight === undefined || highlight.count < 1) return sentence;
  const facts = CALENDARS[highlight.type];
  const count =
    highlight.count === 1 ? t(lang, facts.highlightCountOneKey) : t(lang, facts.highlightCountKey, { n: String(highlight.count) });
  return `${sentence} ${count}`;
}

/** The highlighted past-effects type of a chart (Story 4.5) and the number of its Events drawn. */
export interface ChartHighlight {
  readonly type: UpcomingEventType;
  readonly count: number;
}

function summarySentence(
  records: readonly { readonly date: string; readonly value: number }[],
  range: Range,
  startsAtEarliest: boolean,
  pair: string,
  lang: Locale,
  center: CentredPeriod | undefined,
  kind: ChartKind,
): string {
  const fmt = (value: number) => formatChartValue(value, lang, kind);
  const first = records[0];
  const last = records.at(-1);
  if (first === undefined || last === undefined) throw new RangeError("chartSummary: no records");
  if (records.length === 1) {
    const key = kind === "liraIndex" ? "Lira.summaryOne" : "Chart.summaryOne";
    return t(lang, key, { pair, value: fmt(last.value), date: formatRateDate(last.date, lang) });
  }
  const period =
    center !== undefined
      ? t(lang, "Chart.between", { start: formatRateDate(first.date, lang), end: formatRateDate(last.date, lang) })
      : range === "All" || startsAtEarliest
      ? t(lang, "Chart.since", { date: formatRateDate(first.date, lang) })
      : t(lang, PERIOD_PHRASE[range]);
  const pct = pctChange(first.value, last.value);
  const sign = pct !== null ? Math.sign(pct) : Math.sign(last.value - first.value);
  const vars = { pair, period, first: fmt(first.value), last: fmt(last.value) };
  if (Number.isNaN(sign)) throw new RangeError("chartSummary: a Rate is not a finite number");
  if (sign === 0) return t(lang, "Chart.summaryUnchanged", vars);
  if (pct === null) return t(lang, sign > 0 ? "Chart.summaryRoseNoPct" : "Chart.summaryFellNoPct", vars);
  return t(lang, sign > 0 ? "Chart.summaryRose" : "Chart.summaryFell", { ...vars, pct: formatPercent(pct, lang) });
}
