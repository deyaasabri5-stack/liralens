/**
 * Pure validation of one pair's Rate series (Story 1.4). No I/O.
 *
 * Rejects schema failures, values ≤ 0, duplicate or out-of-order dates and any day-over-day change
 * above `MAX_DAILY_CHANGE`, unless that (pair, date) is a reviewed move (reviewed-moves.json). Every error names the pair, the date and the reason.
 *
 * Plain, erasable TypeScript only: Node runs pipeline files with built-in type stripping.
 */
import { Rate } from "../src/lib/data/schemas.ts";
import { moveKey } from "./reviewed-moves.ts";

/** Largest allowed relative change between consecutive records (20%). */
export const MAX_DAILY_CHANGE = 0.2;

export interface ValidationError {
  pair: string;
  /** The offending record's date, or "-" when the error is not tied to one record. */
  date: string;
  reason: string;
}

export function formatError(e: ValidationError): string {
  return `${e.pair} ${e.date}: ${e.reason}`;
}

/**
 * Validates `records` as the full history of `pair`, in the given order. Returns every error found
 * (empty when the series is valid). The day-over-day check compares each record with the previous
 * valid one; a (pair, date) in `reviewed` (keys from `moveKey`) is allowed past it.
 */
export function validateSeries(pair: string, records: readonly unknown[], reviewed: ReadonlySet<string> = new Set()): ValidationError[] {
  const errors: ValidationError[] = [];
  if (records.length === 0) return [{ pair, date: "-", reason: "no records" }];

  let prev: Rate | null = null;
  const seen = new Set<string>();
  for (const record of records) {
    const r = record as Partial<Rate> | null;
    const date = typeof r?.date === "string" ? r.date : "?";
    const fail = (reason: string) => errors.push({ pair, date, reason });

    if (r?.pair !== pair) fail(`record pair ${JSON.stringify(r?.pair)} does not match`);
    const nonPositive = typeof r?.value === "number" && r.value <= 0;
    if (nonPositive) fail(`value must be > 0, got ${r?.value}`);
    const parsed = Rate.safeParse(record);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        // "value ≤ 0" is reported above in plain words; do not repeat it as a schema issue.
        if (issue.path[0] === "value" && nonPositive) continue;
        fail(`schema: ${issue.path.join(".") || "record"}: ${issue.message}`);
      }
      continue;
    }
    const rate = parsed.data;

    if (seen.has(rate.date)) {
      fail("duplicate date");
      continue;
    }
    seen.add(rate.date);
    if (prev && rate.date < prev.date) {
      fail(`out of order (after ${prev.date})`);
      continue;
    }
    if (prev) {
      const change = rate.value / prev.value - 1;
      if (Math.abs(change) > MAX_DAILY_CHANGE && !reviewed.has(moveKey(pair, rate.date))) {
        fail(
          `day-over-day change ${(change * 100).toFixed(1)}% exceeds ${MAX_DAILY_CHANGE * 100}% (${prev.date} ${prev.value} → ${rate.value})`,
        );
      }
    }
    prev = rate;
  }
  return errors;
}
