/**
 * Large Moves (FR-12, AD-18). Pure functions, no I/O.
 *
 * A daily change of a pair on Rate Date D is `pctChange(prev.value, curr.value)`, where prev is the
 * record at `previousRateDate(series, D)` over the full published series. It counts only when both
 * records are EVDS records (`source: "TCMB_EVDS"`, pegs derived from EVDS USD included): an ECB
 * record on either side excludes the change. The threshold of a pair is the nearest-rank 95th
 * percentile of its counted absolute changes; a Large Move is a counted change strictly above it.
 * `explainingEvent` is the only matcher between a move and the Events (chart, coverage report,
 * pipeline alerts).
 *
 * May import only `../currencies.ts`, its own files and types from `../data/schemas.ts` (scripts/lint.mjs).
 */
import type { Rate } from "../data/schemas.ts";
import { pctChange } from "./change.ts";

/** Fewer counted changes than this ⇒ no threshold and no Large Moves for the pair. */
export const MIN_CHANGES = 20;
/** The percentile of the absolute daily changes a Large Move must exceed. */
export const LARGE_MOVE_PERCENTILE = 0.95;

/** One counted daily change (percent points, not rounded). */
export interface DailyChange {
  readonly pair: string;
  readonly date: string;
  readonly pctChange: number;
}

/** A Large Move: a counted daily change above its pair's threshold. */
export type LargeMove = DailyChange;

/** The fields of an Event the matcher needs (structural, so analytics imports no content module). */
export interface MatchableEvent {
  readonly id: string;
  readonly rateDate: string;
  readonly scope: string;
  readonly pairs?: readonly string[];
}

type SeriesRecord = Pick<Rate, "pair" | "date" | "value" | "source">;

const EVDS = "TCMB_EVDS";

/**
 * The counted daily changes of one pair's series, by date. The previous record is the one at
 * `previousRateDate(series, D)`; on a date-sorted series with unique dates (as every rates file is)
 * that is the record just before, so the series is sorted once and walked instead of searched per day.
 * Changes with an ECB record on either side, and null `pctChange`, are skipped.
 */
export function dailyChanges(series: readonly SeriesRecord[]): DailyChange[] {
  const sorted = [...series].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const out: DailyChange[] = [];
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1]!;
    const curr = sorted[i]!;
    if (prev.date === curr.date) continue;
    if (prev.source !== EVDS || curr.source !== EVDS) continue;
    const change = pctChange(prev.value, curr.value);
    if (change === null) continue;
    out.push({ pair: curr.pair, date: curr.date, pctChange: change });
  }
  return out;
}

/**
 * The nearest-rank 95th percentile of the absolute `changes` (`sorted[ceil(0.95·n)−1]`), or `null`
 * when there are fewer than 20 changes.
 */
export function largeMoveThreshold(changes: readonly Pick<DailyChange, "pctChange">[]): number | null {
  if (changes.length < MIN_CHANGES) return null;
  const abs = changes.map((c) => Math.abs(c.pctChange)).sort((a, b) => a - b);
  return abs[Math.ceil(LARGE_MOVE_PERCENTILE * abs.length) - 1]!;
}

/** The Large Moves of one pair's published series, by date (none below 20 counted changes). */
export function largeMoves(series: readonly SeriesRecord[]): LargeMove[] {
  const changes = dailyChanges(series);
  const threshold = largeMoveThreshold(changes);
  if (threshold === null) return [];
  return changes.filter((c) => Math.abs(c.pctChange) > threshold);
}

/**
 * True when `event` applies to `pair` ("USD/TRY"): it is lira-wide, or it names the pair. The one
 * pair matcher, shared by `explainingEvent` and the chart's Event slice (Story 2.7).
 */
export function appliesToPair(event: Pick<MatchableEvent, "scope" | "pairs">, pair: string): boolean {
  return event.scope === "lira-wide" || (event.pairs ?? []).includes(pair);
}

/**
 * The first Event that explains `move`: same Rate Date and either lira-wide or naming the move's
 * pair. `null` when none does.
 */
export function explainingEvent<E extends MatchableEvent>(
  move: Pick<LargeMove, "pair" | "date">,
  events: readonly E[],
): E | null {
  for (const e of events) {
    if (e.rateDate !== move.date) continue;
    if (appliesToPair(e, move.pair)) return e;
  }
  return null;
}

