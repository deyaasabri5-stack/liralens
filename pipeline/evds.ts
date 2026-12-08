/**
 * Shared TCMB EVDS3 helpers: URLs, dates, the fetch-with-timeout and response parsing.
 * Used by the live probe (`scripts/probe-evds.ts`) and the fetcher (`fetch-evds.ts`).
 *
 * The API key is sent only in the HTTP header `key`, never in a URL, and never logged.
 * Plain, erasable TypeScript only: Node runs pipeline files with built-in type stripping.
 */
import { EVDS_BASE_URL } from "./config.ts";

/** Per-request timeout so a hung EVDS endpoint cannot stall a run. */
export const EVDS_TIMEOUT_MS = 30_000;

/** `YYYY-MM-DD` → EVDS `DD-MM-YYYY`. */
export function toEvdsDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}-${m}-${y}`;
}

/** EVDS `DD-MM-YYYY` → `YYYY-MM-DD`; `null` if it is not in that form. */
export function fromEvdsDate(evds: string): string | null {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(evds);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
}

/** Data URL for one series between two ISO dates (inclusive). */
export function dataUrl(series: string, startIso: string, endIso: string): string {
  return `${EVDS_BASE_URL}series=${series}&startDate=${toEvdsDate(startIso)}&endDate=${toEvdsDate(endIso)}&type=json`;
}

/** Series metadata URL (name, unit text). */
export function metaUrl(series: string): string {
  return `${EVDS_BASE_URL}serieList/type=json&code=${series}`;
}

/** Today's date in Europe/Istanbul as `YYYY-MM-DD` (EVDS publishes on Istanbul days). */
export function istanbulToday(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

/** A non-2xx HTTP answer from EVDS. `status` lets callers tell client errors (4xx) from outages (5xx). */
export class EvdsHttpError extends Error {
  readonly status: number;
  constructor(status: number, url: string) {
    super(`HTTP ${status} for ${url}`);
    this.name = "EvdsHttpError";
    this.status = status;
  }
}

/**
 * GET `url` with the key in the `key` header and a timeout; returns the parsed JSON body.
 * Throws on a network error, timeout, non-2xx status (`EvdsHttpError`) or a body that is not JSON. Error messages
 * contain the URL (which never holds the key) but never the key itself.
 */
export async function getEvdsJson(url: string, key: string, fetchFn: typeof fetch): Promise<unknown> {
  const res = await fetchFn(url, { headers: { key }, signal: AbortSignal.timeout(EVDS_TIMEOUT_MS) });
  if (!res.ok) throw new EvdsHttpError(res.status, url);
  try {
    return await res.json();
  } catch {
    throw new Error(`non-JSON response for ${url}`);
  }
}

/** True when the body says it has more items (`totalCount`) than it actually carries. */
export function isTruncated(body: unknown): boolean {
  const b = body as { totalCount?: unknown; items?: unknown } | null;
  const total = typeof b?.totalCount === "number" ? b.totalCount : Number(b?.totalCount);
  return Array.isArray(b?.items) && Number.isFinite(total) && total > b.items.length;
}

/**
 * EVDS3 returns at most this many rows per data request: for a longer range it silently sends the
 * LAST 1000 rows (calendar days for a daily series) with `totalCount` 1000 (checked live 2026-12-08).
 * A reply with this many rows (or a `totalCount` this high) may therefore be cut short.
 */
export const EVDS_MAX_ROWS = 1000;

/** Calendar days per data request, safely under `EVDS_MAX_ROWS` (one row per calendar day at most). */
export const EVDS_CHUNK_DAYS = 900;

const DAY_MS = 86_400_000;
const isoPlusDays = (iso: string, days: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);

/**
 * `startIso`..`endIso` (inclusive) split into consecutive, non-overlapping ranges of at most `days`
 * calendar days each, oldest first. Empty when `startIso` is after `endIso`.
 */
export function dateChunks(startIso: string, endIso: string, days: number = EVDS_CHUNK_DAYS): [string, string][] {
  if (!Number.isInteger(days) || days < 1) throw new Error(`dateChunks: days must be a positive integer, got ${days}`);
  const chunks: [string, string][] = [];
  for (let start = startIso; start <= endIso; start = isoPlusDays(start, days)) {
    const end = isoPlusDays(start, days - 1);
    chunks.push([start, end < endIso ? end : endIso]);
  }
  return chunks;
}

/** A reply that may have lost rows to the EVDS row cap and could not be split any further. */
export class EvdsTruncatedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EvdsTruncatedError";
  }
}

/** True when a reply carries (or claims) at least `EVDS_MAX_ROWS` rows, so it may have been cut short by the cap. */
function mayBeCapped(body: unknown): boolean {
  const b = body as { totalCount?: unknown; items?: unknown[] };
  const total = typeof b.totalCount === "number" ? b.totalCount : Number(b.totalCount);
  return (b.items?.length ?? 0) >= EVDS_MAX_ROWS || (Number.isFinite(total) && total >= EVDS_MAX_ROWS);
}

/**
 * The EVDS data reply for `series` over `startIso`..`endIso`, fetched in ranges of `chunkDays`
 * calendar days so the 1000-row cap never drops rows (`url` builds each request; `dataUrl` by default).
 *
 * Returns `{totalCount, items}` with the items of every range in order. A row whose `Tarih` already
 * came in an earlier range is dropped (monthly rows repeat at range edges); repeats within one reply
 * are kept, so validation still sees them. Defensive: a range whose reply holds (or claims) 1000 or
 * more rows is split in half and fetched again; a one-day range that still does is an
 * `EvdsTruncatedError`, as is a reply with `totalCount` above its items. A reply without an `items`
 * array is returned as it came, so callers report it as they always have. Network, timeout, HTTP and
 * non-JSON errors are thrown unchanged (`getEvdsJson`), so callers keep their 4xx and outage rules.
 */
export async function getEvdsRange(
  series: string,
  startIso: string,
  endIso: string,
  key: string,
  fetchFn: typeof fetch,
  opts: { url?: (start: string, end: string) => string; chunkDays?: number } = {},
): Promise<unknown> {
  const url = opts.url ?? ((s: string, e: string) => dataUrl(series, s, e));
  const items: unknown[] = [];
  const seen = new Set<string>();
  const pending = dateChunks(startIso, endIso, opts.chunkDays ?? EVDS_CHUNK_DAYS);
  while (pending.length > 0) {
    const [start, end] = pending.shift() as [string, string];
    const body = await getEvdsJson(url(start, end), key, fetchFn);
    const chunkItems = (body as { items?: unknown } | null)?.items;
    if (!Array.isArray(chunkItems)) return body;
    if (isTruncated(body)) throw new EvdsTruncatedError(`truncated response (totalCount above items received) for ${start}..${end}`);
    if (mayBeCapped(body)) {
      const span = daysBetween(start, end) + 1;
      if (span <= 1) throw new EvdsTruncatedError(`truncated response (${EVDS_MAX_ROWS} or more rows for ${start}..${end})`);
      const half = Math.floor(span / 2);
      pending.unshift([start, isoPlusDays(start, half - 1)], [isoPlusDays(start, half), end]);
      continue;
    }
    const firstSeen = new Set<string>();
    for (const item of chunkItems) {
      const tarih = (item as { Tarih?: unknown } | null)?.Tarih;
      if (typeof tarih === "string") {
        if (seen.has(tarih)) continue;
        firstSeen.add(tarih);
      }
      items.push(item);
    }
    for (const t of firstSeen) seen.add(t);
  }
  return { totalCount: items.length, items };
}

/** One EVDS data item, read but not yet validated. */
export interface EvdsItem {
  /** The `Tarih` field as received. */
  readonly tarih: unknown;
  /** `Tarih` as `YYYY-MM-DD`, or `null` when it is not `DD-MM-YYYY`. */
  readonly date: string | null;
  /** `null` when EVDS gave no value (null, empty, whitespace or `"ND"`, "no data": weekends, holidays, a formula without its base period); `NaN` when it is not a number. */
  readonly value: number | null;
}

/**
 * Items of an EVDS data response `{items:[{Tarih:"DD-MM-YYYY", TP_DK_USD_A:"1.35"}]}`, in the
 * order received. Series keys use `_` where the code has `.`; values may be strings or numbers.
 * Returns `null` when the body has no `items` array.
 */
export function parseSeriesItems(body: unknown, series: string): EvdsItem[] | null {
  const items = (body as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return null;
  const field = series.replaceAll(".", "_");
  return (items as Record<string, unknown>[]).map((item) => {
    const raw = item?.[field];
    const value =
      raw === null || raw === undefined || (typeof raw === "string" && (raw.trim() === "" || raw.trim() === "ND"))
        ? null
        : typeof raw === "number"
          ? raw
          : typeof raw === "string"
            ? Number(raw)
            : Number.NaN;
    const tarih = item?.Tarih;
    return { tarih, date: typeof tarih === "string" ? fromEvdsDate(tarih) : null, value };
  });
}
