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

/** One EVDS data item, read but not yet validated. */
export interface EvdsItem {
  /** The `Tarih` field as received. */
  readonly tarih: unknown;
  /** `Tarih` as `YYYY-MM-DD`, or `null` when it is not `DD-MM-YYYY`. */
  readonly date: string | null;
  /** `null` when EVDS gave no value (null, empty or whitespace: weekends, holidays); `NaN` when it is not a number. */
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
      raw === null || raw === undefined || (typeof raw === "string" && raw.trim() === "")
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
