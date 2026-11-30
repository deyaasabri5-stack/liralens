/**
 * ECB data-API helpers (Story 1.5): the query URL, the fetch-with-timeout and the SDMX-CSV parser.
 * Used only by the fetcher (`fetch-ecb.ts`). The ECB API is free and needs no key.
 *
 * The currencies asked for come from the registry: TRY (the base) plus every Launch Currency whose
 * `ecbFallback` is "derived" without a peg. The ECB quotes each as units per 1 EUR, and EUR itself
 * is the registry's "direct" fallback currency.
 *
 * Plain, erasable TypeScript only: Node runs pipeline files with built-in type stripping.
 */
import { allCurrencies } from "../src/lib/currencies.ts";
import { ECB_BASE_URL } from "./config.ts";

/** Per-request timeout so a hung ECB endpoint cannot stall a run. */
export const ECB_TIMEOUT_MS = 30_000;

/** The ECB reference rates are quoted as units of a currency per 1 unit of this one. */
export const ECB_DENOMINATOR = "EUR";

/** The ECB `EXR` series key for daily reference rates of `codes` against EUR, e.g. `D.TRY+USD.EUR.SP00.A`. */
export function seriesKey(codes: readonly string[]): string {
  return `D.${codes.join("+")}.${ECB_DENOMINATOR}.SP00.A`;
}

/** The single ECB series id of one currency, as stored in `series`: `EXR.D.TRY.EUR.SP00.A`. */
export function seriesId(code: string): string {
  return `EXR.${seriesKey([code])}`;
}

/** The registry's base currency (TRY): what the ECB EUR rate is fetched in. */
export function baseCode(): string {
  const base = allCurrencies().find((c) => c.kind === "base");
  if (!base) throw new Error("The currency registry has no base currency");
  return base.code;
}

/** The registry currency the ECB fills directly (EUR/TRY): the one with `ecbFallback: "direct"`. */
export function directCode(): string {
  const direct = allCurrencies().filter((c) => c.kind === "launch" && c.ecbFallback === "direct");
  if (direct.length !== 1 || direct[0]!.code !== ECB_DENOMINATOR) {
    throw new Error(`Exactly one currency, ${ECB_DENOMINATOR}, may have ecbFallback "direct"`);
  }
  return direct[0]!.code;
}

/** Currencies derived through EUR from ECB data (USD, GBP): `ecbFallback: "derived"` and no peg. */
export function crossCodes(): string[] {
  return allCurrencies()
    .filter((c) => c.kind === "launch" && c.ecbFallback === "derived" && c.peg === null)
    .map((c) => c.code);
}

/** Every currency asked of the ECB, in registry order: the base (TRY), then the cross currencies. */
export function ecbQuoteCodes(): string[] {
  return [baseCode(), ...crossCodes()];
}

/** Data URL for the daily EUR reference rates of `codes` between two ISO dates (inclusive), as SDMX-CSV. */
export function ecbDataUrl(codes: readonly string[], startIso: string, endIso: string): string {
  return `${ECB_BASE_URL}EXR/${seriesKey(codes)}?startPeriod=${startIso}&endPeriod=${endIso}&format=csvdata&detail=dataonly`;
}

/** A non-2xx HTTP answer from the ECB. `status` lets callers tell client errors (4xx) from outages (5xx). */
export class EcbHttpError extends Error {
  readonly status: number;
  constructor(status: number, url: string) {
    super(`HTTP ${status} for ${url}`);
    this.name = "EcbHttpError";
    this.status = status;
  }
}

/** GET `url` with a timeout and return the body text. Throws on a network error, timeout or non-2xx status (`EcbHttpError`). */
export async function getEcbText(url: string, fetchFn: typeof fetch): Promise<string> {
  const res = await fetchFn(url, { headers: { accept: "text/csv" }, signal: AbortSignal.timeout(ECB_TIMEOUT_MS) });
  if (!res.ok) throw new EcbHttpError(res.status, url);
  return await res.text();
}

/** One ECB observation, read but not validated: `value` units of `currency` per 1 EUR on `date`. */
export interface EcbObservation {
  readonly date: string;
  readonly currency: string;
  /** `null` when the ECB gave no value; `NaN` when it is not a number. */
  readonly value: number | null;
}

/** Splits CSV text into rows of fields (RFC 4180: quoted fields, doubled quotes, CRLF or LF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i]!;
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => !(r.length === 1 && r[0] === ""));
}

/**
 * Observations of an ECB SDMX-CSV body (columns `CURRENCY`, `CURRENCY_DENOM`, `TIME_PERIOD`,
 * `OBS_VALUE`, in any order). Rows quoted against another denominator are ignored. Returns `null`
 * when the body has no header with those columns.
 */
export function parseEcbCsv(text: string): EcbObservation[] | null {
  const [header, ...rows] = parseCsv(text);
  if (!header) return null;
  const col = (name: string) => header.findIndex((h) => h.trim() === name);
  const currency = col("CURRENCY");
  const denom = col("CURRENCY_DENOM");
  const period = col("TIME_PERIOD");
  const value = col("OBS_VALUE");
  if (currency < 0 || denom < 0 || period < 0 || value < 0) return null;
  return rows
    .filter((r) => r[denom]?.trim() === ECB_DENOMINATOR)
    .map((r) => {
      const raw = r[value]?.trim() ?? "";
      return {
        date: r[period]?.trim() ?? "",
        currency: r[currency]?.trim() ?? "",
        value: raw === "" ? null : Number(raw),
      };
    });
}
