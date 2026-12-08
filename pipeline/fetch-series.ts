/**
 * Official Learn-chart series fetcher (Story 6.4): TÜİK CPI inflation and the TCMB policy rate,
 * both delivered through EVDS. Returns values; never writes files and never logs. Mirrors
 * `fetch-survey.ts`: the same helpers, the same key header and the same outage rules.
 *
 * Each EVDS item with a value becomes one Observation of `config.id`: `unit` "percent", `source` and
 * `sourceLabel` from `OFFICIAL_SERIES` and the registry. Item dates are normalised: `DD-MM-YYYY` →
 * `YYYY-MM-DD`, monthly `YYYY-M` / `YYYY-MM` → `YYYY-MM-01`; any other date is kept as received so
 * validation (`SeriesFile`) reports it. Records dated before `FIRST_DATE` are dropped (not an
 * error); items without a value are skipped (never invented or interpolated). Records keep the order
 * EVDS sent them in, so validation catches duplicates and out-of-order dates.
 *
 * Plain, erasable TypeScript only: Node runs pipeline files with built-in type stripping.
 */
import { OFFICIAL_SERIES, type OfficialSeriesId, type SourceId } from "../src/lib/data/schemas.ts";
import { sourceById } from "../src/lib/sources.ts";
import { FIRST_DATE, type OfficialSeriesConfig } from "./config.ts";
import { EvdsHttpError, dataUrl, getEvdsRange, isTruncated, parseSeriesItems } from "./evds.ts";
import { roundValue } from "./fetch-evds.ts";

/** An official-series Observation, not yet validated (`date` may be a raw string, `value` NaN). */
export interface FetchedOfficialObservation {
  series: OfficialSeriesId;
  date: string;
  value: number;
  unit: "percent";
  source: SourceId;
  sourceLabel: string;
}

export type OfficialSeriesFetchResult = { status: "ok"; observations: FetchedOfficialObservation[] } | { status: "unavailable"; reason: string };

export interface FetchOfficialSeriesDeps {
  fetch: typeof fetch;
  /** The EVDS API key; sent only in the `key` header. */
  key: string;
  /** Query end date, `YYYY-MM-DD` (today in Europe/Istanbul). */
  today: string;
}

/** EVDS `frequency` codes (EVDS web-service guide; confirmed with the live query). */
const EVDS_FREQUENCY: Record<NonNullable<OfficialSeriesConfig["frequency"]>, number> = { daily: 1, monthly: 5 };

/** The first date asked for: `FIRST_DATE`, or the later `earliestDate`. */
export function officialSeriesStart(config: OfficialSeriesConfig): string {
  return config.earliestDate !== null && config.earliestDate > FIRST_DATE ? config.earliestDate : FIRST_DATE;
}

/**
 * The EVDS data URL of `config`: `dataUrl` plus the optional `frequency` and `formulas` parameters.
 * By default it spans `officialSeriesStart(config)` to `today`; `range` asks for one part of it
 * (the fetcher asks in ranges under the EVDS 1000-row cap).
 */
export function officialSeriesUrl(config: OfficialSeriesConfig & { code: string }, today: string, range?: readonly [string, string]): string {
  const [start, end] = range ?? [officialSeriesStart(config), today];
  let url = dataUrl(config.code, start, end);
  if (config.frequency !== null) url += `&frequency=${EVDS_FREQUENCY[config.frequency]}`;
  if (config.formula !== null) url += `&formulas=${config.formula}`;
  return url;
}

/**
 * An EVDS item date as `YYYY-MM-DD`: `DD-MM-YYYY` (already parsed into `parsed`) or monthly
 * `YYYY-M` / `YYYY-MM` (→ the first of the month); anything else is returned as received.
 */
export function normaliseEvdsDate(tarih: unknown, parsed: string | null): string {
  if (parsed !== null) return parsed;
  const raw = String(tarih);
  const m = /^(\d{4})-(\d{1,2})$/.exec(raw);
  if (m) {
    const month = Number(m[2]);
    if (month >= 1 && month <= 12) return `${m[1]}-${String(month).padStart(2, "0")}-01`;
  }
  return raw;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Fetches the official series of `config` from `FIRST_DATE` (or the later `earliestDate`) to
 * `deps.today`, in ranges under the EVDS 1000-row cap (`getEvdsRange`; a monthly row repeated at a
 * range edge is kept once). With `changesOnly`, only the first value and each change are kept.
 *
 * Throws when the series is not verified (or has no code), EVDS answers 4xx (bad key, bad
 * code), or a non-empty `items` array has no item carrying the value field (wrong code or formula
 * field name). Returns `unavailable` for a network error, timeout, 5xx, non-JSON body, a body without an
 * `items` array, a truncated body or a body with no value on or after `FIRST_DATE`.
 */
export async function fetchOfficialSeries(config: OfficialSeriesConfig, deps: FetchOfficialSeriesDeps): Promise<OfficialSeriesFetchResult> {
  if (!config.verified || config.code === null) {
    throw new Error(`${config.id} series is not confirmed (pipeline/config.ts); it cannot be fetched`);
  }
  const code = config.code;
  const label = `${config.id} ${code}`;
  let body: unknown;
  try {
    body = await getEvdsRange(code, officialSeriesStart(config), deps.today, deps.key, deps.fetch, {
      url: (start, end) => officialSeriesUrl({ ...config, code }, deps.today, [start, end]),
    });
  } catch (e) {
    if (e instanceof EvdsHttpError && e.status >= 400 && e.status < 500) throw new Error(`${label}: ${e.message}`);
    return { status: "unavailable", reason: `${label}: ${e instanceof Error ? e.message : String(e)}` };
  }
  // With `formulas`, EVDS names the value field `{CODE}-{formula}` (confirmed live 2026-12-08: `TP_TUKFIY2025_GENEL-3`).
  const fieldCode = config.formula === null ? code : `${code}-${config.formula}`;
  const items = parseSeriesItems(body, fieldCode);
  if (items === null) return { status: "unavailable", reason: `${label}: unexpected EVDS response (no items array)` };
  // Items but none carrying the value field at all: a misconfiguration (wrong code or formula field
  // name), not an outage, so it is thrown and reported on the error channel rather than logged.
  const field = fieldCode.replaceAll(".", "_");
  const raw = (body as { items: unknown[] }).items;
  if (raw.length > 0 && !raw.some((i) => i !== null && typeof i === "object" && Object.hasOwn(i, field))) {
    throw new Error(`${label}: no EVDS item carries the value field ${field}`);
  }
  if (isTruncated(body)) return { status: "unavailable", reason: `${label}: truncated response (totalCount above items received)` };

  const rules = OFFICIAL_SERIES[config.id];
  const sourceLabel = sourceById(rules.source).label.en;
  const observations: FetchedOfficialObservation[] = [];
  for (const item of items) {
    if (item.value === null) continue;
    const date = normaliseEvdsDate(item.tarih, item.date);
    if (ISO.test(date) && date < FIRST_DATE) continue;
    const value = roundValue(item.value);
    // `changesOnly`: keep the first value and each value that differs from the one kept before it
    // (a daily rate series becomes the dates it changed on). Nothing is added or moved.
    if (config.changesOnly === true && observations.length > 0 && Object.is(observations.at(-1)?.value, value)) continue;
    observations.push({ series: config.id, date, value, unit: config.unit, source: rules.source, sourceLabel });
  }
  if (observations.length === 0) return { status: "unavailable", reason: `${label}: EVDS returned no values` };
  return { status: "ok", observations };
}
