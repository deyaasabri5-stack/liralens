/**
 * TCMB EVDS fetcher (Story 1.4). Returns values; never writes files and never logs.
 *
 * Every call goes through `assertVerifiedSeries()`, so a series the live probe has not confirmed
 * can never be fetched. The unit (a divisor: value = raw ÷ unit) and rounding are applied here,
 * before validation, and records dated before `FIRST_DATE` (config.ts) are dropped.
 *
 * Plain, erasable TypeScript only: Node runs pipeline files with built-in type stripping.
 */
import { assertVerifiedSeries } from "../src/lib/currencies.ts";
import { VALUE_DECIMALS } from "../src/lib/data/constants.ts";
import { FIRST_DATE } from "./config.ts";
import { EvdsHttpError, dataUrl, getEvdsJson, isTruncated, parseSeriesItems } from "./evds.ts";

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
  /** Query end date, `YYYY-MM-DD` (today in Europe/Istanbul). */
  today: string;
}

/**
 * Fetches the full daily history of `code`/TRY from `FIRST_DATE` to `deps.today`.
 *
 * Throws (a configuration or client error, not an outage, so the run fails) when the series is
 * unknown or not yet verified, or EVDS answers 4xx (bad key, bad code). Returns `unavailable` for a
 * network error, timeout, 5xx, non-JSON body, a body without an `items` array, a truncated body
 * (`totalCount` above the items received) or a body with no usable value.
 *
 * The registry `unit` is a divisor: stored value = raw ÷ unit (unit 100, raw 1234 → 12.34), then
 * rounded to `VALUE_DECIMALS`. Items without a value (weekends, holidays) are skipped; records keep
 * the order EVDS sent them in, so validation can catch duplicates and out-of-order dates.
 */
export async function fetchEvdsSeries(code: string, deps: FetchEvdsDeps): Promise<FetchResult> {
  const series = assertVerifiedSeries(code);
  let body: unknown;
  try {
    body = await getEvdsJson(dataUrl(series.code, FIRST_DATE, deps.today), deps.key, deps.fetch);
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
    if (item.date !== null && item.date < FIRST_DATE) continue;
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
