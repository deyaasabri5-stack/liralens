/**
 * ECB reference-rate fetcher (Story 1.5). Returns values; never writes files and never logs.
 *
 * Called by `run.ts` only for missed EVDS publishing days that are also TARGET working days. One
 * request covers the first to the last requested date; observations for other dates are dropped.
 *
 * Plain, erasable TypeScript only: Node runs pipeline files with built-in type stripping.
 */
import { EcbHttpError, ecbDataUrl, ecbQuoteCodes, getEcbText, parseEcbCsv } from "./ecb.ts";

/** One ECB reference rate: `value` units of `currency` per 1 EUR on `date`. */
export interface EcbRate {
  date: string;
  currency: string;
  value: number;
}

/** The same shape as the EVDS fetcher's result. */
export type EcbFetchResult = { status: "ok"; records: EcbRate[] } | { status: "unavailable"; reason: string };

export interface FetchEcbDeps {
  fetch: typeof fetch;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** An ECB client error (a 4xx other than 404, 408 or 429): a configuration problem, not an outage. */
export class EcbClientError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "EcbClientError";
    this.status = status;
  }
}

/** 4xx answers that mean "try later" (timeout, throttled), not a bad request. */
const RETRYABLE_4XX = new Set([408, 429]);

/**
 * The ECB TRY, USD and GBP (per the registry) rates per EUR for `dates` (`YYYY-MM-DD`). Makes no
 * request when `dates` is empty. Dates the ECB has no rate for are simply absent from `records`.
 *
 * An empty 200 body is the ECB's answer for a range with no data yet (checked live 2026-12-08: today
 * before the ~16:00 CET publication, a weekend): `ok` with no records. So is a 404, the answer the
 * ECB documents for "no results". Throws
 * `EcbClientError` for any other 4xx except 408 and 429 (a bad request: the run must show it).
 * Returns `unavailable` for 408, 429, a network error, timeout, 5xx, a body that is not SDMX-CSV, a
 * malformed date or value, or a duplicate observation.
 */
export async function fetchEcbRates(dates: readonly string[], deps: FetchEcbDeps): Promise<EcbFetchResult> {
  const wanted = new Set(dates);
  if (wanted.size === 0) return { status: "ok", records: [] };
  for (const d of wanted) if (!ISO_DATE.test(d)) throw new Error(`ECB: expected dates as YYYY-MM-DD, got ${JSON.stringify(d)}`);
  const sorted = [...wanted].sort();
  const codes = ecbQuoteCodes();
  let text: string;
  try {
    text = await getEcbText(ecbDataUrl(codes, sorted[0]!, sorted[sorted.length - 1]!), deps.fetch);
  } catch (e) {
    if (e instanceof EcbHttpError && e.status === 404) return { status: "ok", records: [] };
    if (e instanceof EcbHttpError && e.status >= 400 && e.status < 500 && !RETRYABLE_4XX.has(e.status)) {
      throw new EcbClientError(e.status, `ECB: ${e.message}`);
    }
    return { status: "unavailable", reason: `ECB: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (text.trim() === "") return { status: "ok", records: [] };
  const observations = parseEcbCsv(text);
  if (observations === null) return { status: "unavailable", reason: "ECB: unexpected response (not SDMX-CSV)" };

  const records: EcbRate[] = [];
  const seen = new Set<string>();
  for (const o of observations) {
    if (!codes.includes(o.currency) || o.value === null) continue;
    if (!ISO_DATE.test(o.date)) return { status: "unavailable", reason: `ECB: unexpected date ${JSON.stringify(o.date)}` };
    if (!wanted.has(o.date)) continue;
    if (!Number.isFinite(o.value) || o.value <= 0) {
      return { status: "unavailable", reason: `ECB: unexpected ${o.currency} value on ${o.date}` };
    }
    const key = `${o.currency} ${o.date}`;
    if (seen.has(key)) return { status: "unavailable", reason: `ECB: duplicate ${o.currency} observation on ${o.date}` };
    seen.add(key);
    records.push({ date: o.date, currency: o.currency, value: o.value });
  }
  records.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : codes.indexOf(a.currency) - codes.indexOf(b.currency)));
  return { status: "ok", records };
}
