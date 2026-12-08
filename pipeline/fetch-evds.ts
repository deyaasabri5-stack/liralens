/**
 * TCMB EVDS fetcher (Story 1.4). Returns values; never writes files and never logs.
 *
 * Every call goes through `assertVerifiedSeries()`, so a series the live probe has not confirmed
 * can never be fetched. The unit (a divisor: value = raw ÷ unit) and rounding are applied here,
 * before validation. Records keep their EVDS dates; the run moves them to TCMB bulletin dates
 * (`bulletin-dates.ts`) and only then drops those before `FIRST_DATE` or the series' `since`.
 *
 * Plain, erasable TypeScript only: Node runs pipeline files with built-in type stripping.
 */
import { assertVerifiedSeries } from "../src/lib/currencies.ts";
import { VALUE_DECIMALS } from "../src/lib/data/constants.ts";
import { EVDS_LOOKAHEAD_DAYS, EVDS_LOOKBACK_DAYS, FIRST_DATE } from "./config.ts";
import { EvdsHttpError, getEvdsRange, isTruncated, parseSeriesItems } from "./evds.ts";

/**
 * Stored values are rounded to this many decimal places, so float noise never reaches data/. Defined
 * in src/lib/data/constants.ts (shared with the Sources & Method page) and re-exported here.
 */
export { VALUE_DECIMALS };

/** `value` rounded to `VALUE_DECIMALS` places. */
export function roundValue(value: number): number {
  return Number.isFinite(value) ? Number(value.toFixed(VALUE_DECIMALS)) : value;
}

/**
 * A direct EVDS record, not yet validated. Shaped like a `Rate` (same key order), but `date` may be
 * a raw string that is not a calendar date and `value` may be NaN: validation reports those.
 */
export interface FetchedRate {
  pair: string;
  date: string;
  value: number;
  source: "TCMB_EVDS";
  method: "direct";
  series: string;
}

export type FetchResult = { status: "ok"; records: FetchedRate[] } | { status: "unavailable"; reason: string };

export interface FetchEvdsDeps {
  fetch: typeof fetch;
  /** The EVDS API key; sent only in the `key` header. */
  key: string;
  /** Today in Europe/Istanbul, `YYYY-MM-DD`; the query runs `EVDS_LOOKAHEAD_DAYS` past it. */
  today: string;
}

/** `iso` plus `days` calendar days (negative to go back), as `YYYY-MM-DD`. */
export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days, 12)).toISOString().slice(0, 10);
}

/** The first bulletin date kept for `code`: `FIRST_DATE`, or the registry's later `since`. */
export function bulletinStart(code: string): string {
  const series = assertVerifiedSeries(code);
  return series.since !== undefined && series.since > FIRST_DATE ? series.since : FIRST_DATE;
}

/**
 * Fetches the daily history of `code`/TRY from `EVDS_LOOKBACK_DAYS` before `FIRST_DATE` to
 * `EVDS_LOOKAHEAD_DAYS` after `deps.today`, in ranges under the EVDS 1000-row cap (`getEvdsRange`),
 * merged in date order. Records keep their **EVDS dates**: `toBulletinDates()`
 * (`bulletin-dates.ts`) then moves them to TCMB bulletin dates and drops those before
 * `bulletinStart(code)`. The look-back gives the first kept record a row before it; the look-ahead
 * picks up the row EVDS files today's 15:30 bulletin under (the next working day, which can be
 * several calendar days away over a holiday).
 *
 * Throws (a configuration or client error, not an outage, so the run fails) when the series is
 * unknown or not yet verified, or EVDS answers 4xx (bad key, bad code). Returns `unavailable` for a
 * network error, timeout, 5xx, non-JSON body, a body without an `items` array, a truncated body
 * (`totalCount` above the items received, or a range still at the 1000-row cap after splitting) or a
 * body with no usable value.
 *
 * The registry `unit` is a divisor: stored value = raw ÷ unit (unit 100, raw 1234 → 12.34), then
 * rounded to `VALUE_DECIMALS`. Items without a value (weekends, holidays) are skipped; records keep
 * the order EVDS sent them in, so validation can catch duplicates and out-of-order dates.
 */
export async function fetchEvdsSeries(code: string, deps: FetchEvdsDeps): Promise<FetchResult> {
  const series = assertVerifiedSeries(code);
  let body: unknown;
  try {
    body = await getEvdsRange(series.code, addDays(FIRST_DATE, -EVDS_LOOKBACK_DAYS), addDays(deps.today, EVDS_LOOKAHEAD_DAYS), deps.key, deps.fetch);
  } catch (e) {
    if (e instanceof EvdsHttpError && e.status >= 400 && e.status < 500) throw new Error(`${code}: ${e.message}`);
    return { status: "unavailable", reason: `${code}: ${e instanceof Error ? e.message : String(e)}` };
  }
  const items = parseSeriesItems(body, series.code);
  if (items === null) return { status: "unavailable", reason: `${code}: unexpected EVDS response (no items array)` };
  if (isTruncated(body)) return { status: "unavailable", reason: `${code}: truncated response (totalCount above items received)` };
  if (!items.some((i) => i.value !== null)) return { status: "unavailable", reason: `${code}: EVDS returned no values` };

  const records: FetchedRate[] = [];
  for (const item of items) {
    if (item.value === null) continue;
    const date = item.date ?? String(item.tarih);
    records.push({
      pair: `${code}/TRY`,
      date,
      value: roundValue(item.value / series.unit),
      source: "TCMB_EVDS",
      method: "direct",
      series: series.code,
    });
  }
  return { status: "ok", records };
}
