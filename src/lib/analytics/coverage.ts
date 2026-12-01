/**
 * Marker coverage report (Story 2.12, `npm run markers:check`). Pure functions, no I/O.
 *
 * For every Large Move it names the published Event that explains it, using only `explainingEvent`
 * (the one matcher between moves and Events), and per period counts the published Events (by
 * `rateDate`), the Large Moves and the explained moves. Periods go by the calendar year of the ISO
 * date; the last period has no upper bound ("today" is the run date). Dates are printed as stored
 * (ISO), never formatted.
 *
 * May import only `../currencies.ts`, its own files and types from `../data/schemas.ts` (scripts/lint.mjs).
 */
import { explainingEvent, type LargeMove, type MatchableEvent } from "./largeMoves.ts";

/** A reporting period: calendar years `from` to `to` inclusive; `to: null` has no upper bound. */
export interface Period {
  readonly label: string;
  readonly from: number;
  readonly to: number | null;
}

/** The launch-coverage periods: 2005–2017, 2018–2021, 2022–today. */
export const PERIODS: readonly Period[] = [
  { label: "2005–2017", from: 2005, to: 2017 },
  { label: "2018–2021", from: 2018, to: 2021 },
  { label: "2022–today", from: 2022, to: null },
];

/** One Large Move and the id of the published Event that explains it (`null`: none). */
export interface CoverageRow {
  readonly pair: string;
  readonly date: string;
  readonly pctChange: number;
  readonly explainingEvent: string | null;
}

/** The counts of one period. */
export interface PeriodCoverage {
  readonly period: Period;
  /** Published Events whose `rateDate` falls in the period. */
  readonly events: number;
  readonly moves: number;
  readonly explained: number;
}

export interface CoverageReport {
  readonly rows: readonly CoverageRow[];
  readonly periods: readonly PeriodCoverage[];
}

const yearOf = (isoDate: string): number => Number(isoDate.slice(0, 4));

/** True when the ISO `date` falls in `period` (by calendar year). */
export function inPeriod(date: string, period: Period): boolean {
  const year = yearOf(date);
  return year >= period.from && (period.to === null || year <= period.to);
}

/**
 * The coverage of `moves` (kept in the order given: registry pair order, then date, as in
 * large-moves.json) by the published `events`.
 */
export function coverageReport(
  moves: readonly Pick<LargeMove, "pair" | "date" | "pctChange">[],
  events: readonly MatchableEvent[],
): CoverageReport {
  const rows: CoverageRow[] = moves.map((m) => ({
    pair: m.pair,
    date: m.date,
    pctChange: m.pctChange,
    explainingEvent: explainingEvent(m, events)?.id ?? null,
  }));
  const periods = PERIODS.map((period) => {
    const inside = rows.filter((r) => inPeriod(r.date, period));
    return {
      period,
      events: events.filter((e) => inPeriod(e.rateDate, period)).length,
      moves: inside.length,
      explained: inside.filter((r) => r.explainingEvent !== null).length,
    };
  });
  return { rows, periods };
}

const signed = (pct: number): string => `${pct > 0 ? "+" : ""}${pct.toFixed(2)}%`;

/** The report as plain-text lines (no colour codes): one line per move, then one per period. */
export function formatCoverageReport(report: CoverageReport): string[] {
  const lines: string[] = [];
  if (report.rows.length > 0) {
    lines.push("Large Moves:");
    for (const r of report.rows) {
      const by = r.explainingEvent === null ? "no Event" : `Event ${r.explainingEvent}`;
      lines.push(`  ${r.pair} ${r.date} ${signed(r.pctChange)}: ${by}`);
    }
  }
  lines.push("By period (published Events / Large Moves / explained):");
  for (const p of report.periods) {
    lines.push(`  ${p.period.label}: ${p.events} published Events, ${p.moves} Large Moves, ${p.explained} explained`);
  }
  return lines;
}
