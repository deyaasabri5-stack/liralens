/**
 * Pure builders of the History Chart's "View as table" (Story 2.2, UX-DR29): the downsampler and
 * the table's text (caption, headers, cells). No Plot and no DOM, so they are unit-tested directly
 * (tests/unit/chart-table.test.ts); the lazy draw module turns the model into a `<table>` with DOM
 * APIs. Change is `pctChange` vs the previous row (AD-5); numbers and dates via src/i18n/format.ts.
 */
import type { Locale } from "../../../site.config";
import { formatIsolatedList, formatPercent, formatRateDate } from "../../i18n/format";
import { t, type MessageKey } from "../../i18n/t";
import { pctChange } from "../../lib/analytics/change";
import { LIRA_INDEX_BASE, LIRA_INDEX_BASE_DATE } from "../../lib/analytics/liraIndex";
import type { SourceId } from "../../lib/data/schemas";
import { sourceLabel } from "../../lib/sources";
import { periodName, type CentredPeriod } from "./summary";
import { eventsByRow } from "./events";
import { formatChartValue, type ChartKind } from "./kind";
import { dayNumber, type Range } from "./range";

/** How the rows of a range are sampled. */
export type Granularity = "daily" | "weekly" | "monthly";
export const GRANULARITY: Readonly<Record<Range, Granularity>> = { "1M": "daily", "1Y": "weekly", "5Y": "monthly", All: "monthly" };

const GRANULARITY_KEY: Readonly<Record<Granularity, MessageKey>> = {
  daily: "Chart.granularityDaily",
  weekly: "Chart.granularityWeekly",
  monthly: "Chart.granularityMonthly",
};

/** The same for the lira strength index: "values", not "rates". */
const INDEX_GRANULARITY_KEY: Readonly<Record<Granularity, MessageKey>> = {
  daily: "Lira.granularityDaily",
  weekly: "Lira.granularityWeekly",
  monthly: "Lira.granularityMonthly",
};

/** The ISO week (Monday to Sunday) of a date, as a number: days since 1970-01-01 are UTC day numbers, and day 4 was a Monday. */
const isoWeek = (iso: string): number => Math.floor((dayNumber(iso) - 4) / 7);
/** The calendar month of a date, "YYYY-MM". */
const month = (iso: string): string => iso.slice(0, 7);

/**
 * The rows of the table for `range`, from the records in view (ascending by date): every record
 * for 1M; the last published record of each ISO week (Mon–Sun) for 1Y; the last published record
 * of each calendar month for 5Y and All. A period without records has no row; the latest record
 * is always the last row. Rows stay oldest first.
 */
export function tableRows<T extends { readonly date: string }>(records: readonly T[], range: Range): T[] {
  const granularity = GRANULARITY[range];
  if (granularity === "daily") return [...records];
  const period = granularity === "weekly" ? isoWeek : month;
  const rows: T[] = [];
  records.forEach((r, i) => {
    const next = records[i + 1];
    if (next === undefined || period(next.date) !== period(r.date)) rows.push(r);
  });
  return rows;
}

export interface TableCell {
  /** The visible text. */
  readonly text: string;
  /** Text for assistive technology only, read instead of `text` (which is then hidden from it). */
  readonly hiddenText?: string;
}

export interface ChartTableModel {
  readonly caption: string;
  readonly headers: readonly string[];
  /** One entry per row, oldest first: date, rate, change, (when sources mix) source and (with Events) Event. */
  readonly rows: readonly (readonly TableCell[])[];
  /** The index of the Event column (Story 2.7), or `null` when no Event is in the window. */
  readonly eventColumn: number | null;
}

/** The Events of the window the table lists (Story 2.7): its first and last days and the Events in it. */
export interface TableEvents {
  readonly windowStart: string;
  readonly windowEnd: string;
  readonly events: readonly { readonly rateDate: string; readonly title: string }[];
}

/**
 * The table of the records in view (non-empty, ascending) for `range`: its caption ("{pair},
 * {period}: {granularity}. Source: {sources}."), the column headers and the cells. The Source
 * column appears only when the rows mix sources. The first row's change is "—" with a hidden
 * "no previous row". Story 2.7: with at least one Event in the window an Event column comes last;
 * a row lists the Events dated after the previous row up to its own date ("Event: {title}", joined
 * by "; "), the first row those from the window start; other cells are empty.
 * `kind` (follow-up of 2026-12-08): for the lira strength index, `pair` is the index's name, the
 * value column reads "Index (3 Jan 2005 = 100)" and values have 2 decimals.
 */
export function chartTable(
  records: readonly { readonly date: string; readonly value: number; readonly source: SourceId }[],
  range: Range,
  pair: string,
  lang: Locale,
  center?: CentredPeriod,
  events?: TableEvents,
  kind: ChartKind = "rate",
): ChartTableModel {
  const rows = tableRows(records, range);
  if (rows.length === 0) throw new RangeError("chartTable: no records");
  const ids = [...new Set(rows.map((r) => r.source))];
  const mixed = ids.length > 1;
  const caption = t(lang, "Chart.tableCaption", {
    pair,
    period: periodName(range, lang, center),
    granularity: t(lang, (kind === "liraIndex" ? INDEX_GRANULARITY_KEY : GRANULARITY_KEY)[GRANULARITY[range]]),
    sources: formatIsolatedList(
      ids.map((id) => sourceLabel(id, lang)),
      lang,
    ),
  });
  const valueHeader = kind === "liraIndex" ? t(lang, "Lira.colIndex", { date: formatRateDate(LIRA_INDEX_BASE_DATE, lang), base: String(LIRA_INDEX_BASE) }) : t(lang, "Chart.colRate");
  const headers = [t(lang, "Chart.colDate"), valueHeader, t(lang, "Chart.colChange")];
  if (mixed) headers.push(t(lang, "Chart.colSource"));
  const withEvents = events !== undefined && events.events.length > 0;
  const byRow = withEvents ? eventsByRow(rows.map((r) => r.date), events.events, events.windowStart, events.windowEnd) : [];
  if (withEvents) headers.push(t(lang, "Chart.colEvent"));
  return {
    caption,
    headers,
    eventColumn: withEvents ? headers.length - 1 : null,
    rows: rows.map((r, i) => {
      const prev = rows[i - 1];
      const pct = prev === undefined ? null : pctChange(prev.value, r.value);
      const change: TableCell =
        prev === undefined ? { text: "—", hiddenText: t(lang, "Chart.noPrevious") } : { text: pct === null ? "—" : formatPercent(pct, lang) };
      const cells: TableCell[] = [{ text: formatRateDate(r.date, lang) }, { text: formatChartValue(r.value, lang, kind) }, change];
      if (mixed) cells.push({ text: sourceLabel(r.source, lang) });
      if (withEvents) cells.push({ text: (byRow[i] ?? []).map((e) => t(lang, "Chart.eventCell", { title: e.title })).join("; ") });
      return cells;
    }),
  };
}
