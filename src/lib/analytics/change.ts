/**
 * Day-over-day change (FR-3). Pure functions, no I/O.
 *
 * May import only `../currencies.ts` and types from `../data/schemas.ts` (enforced by scripts/lint.mjs).
 */
import type { Rate } from "../data/schemas.ts";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Percentage change from `prev` to `curr` (e.g. 50 → 49.5 is −1). Not rounded.
 * Returns `null` when `prev` ≤ 0 or either value is not a finite number.
 */
export function pctChange(prev: number, curr: number): number | null {
  if (!Number.isFinite(prev) || !Number.isFinite(curr) || prev <= 0) return null;
  return ((curr - prev) / prev) * 100;
}

/**
 * The Rate Date of the last record in `series` dated before `date`, or `null` if there is none.
 * Only real records count, so weekends and holidays are skipped and no gap day is invented.
 * ISO `YYYY-MM-DD` strings compare correctly as strings; the series need not be sorted.
 * Throws when `date` is not in `YYYY-MM-DD` form.
 */
export function previousRateDate(series: readonly Pick<Rate, "date">[], date: string): string | null {
  if (!ISO_DATE.test(date)) throw new Error(`Expected a date as YYYY-MM-DD, got ${JSON.stringify(date)}`);
  let best: string | null = null;
  for (const r of series) {
    if (r.date < date && (best === null || r.date > best)) best = r.date;
  }
  return best;
}
