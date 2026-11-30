/**
 * One-off live EVDS3 probe (Story 1.2).
 *
 * Confirms, for every Launch Currency with a direct EVDS series, the series code, its name
 * (to read the unit from) and the earliest available date, and checks that USD, EUR and GBP
 * history reaches back to 2005-01-03 (NFR-C7). Results go into pipeline/README.md by hand.
 *
 * Run: add an EVDS_KEY line to lira-lens/.env (gitignored) or the shell, then `npm run probe:evds`.
 * The key is sent only in the HTTP header `key`; it is never printed or logged.
 *
 * Plain, erasable TypeScript only: Node runs this file with built-in type stripping.
 */
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { EVDS_BASE_URL } from "../config.ts";
import { launchCurrencies } from "../../src/lib/currencies.ts";

/**
 * The Outlook currencies (USD, EUR, GBP; read from the registry's `outlook` flag, never listed
 * here) must have daily history back to at least this date: their bands and backtest need it.
 */
export const HISTORY_FROM = "2005-01-03";

export interface ProbeDeps {
  fetch: typeof fetch;
  log: (line: string) => void;
  error: (line: string) => void;
  /** Today as `YYYY-MM-DD`; the query end date. */
  today: string;
}

export interface SeriesResult {
  currency: string;
  series: string;
  name: string | null;
  earliest: string | null;
  earliestValue: number | null;
  problem: string | null;
}

/** Per-request timeout so a hung EVDS endpoint cannot stall the probe. */
const TIMEOUT_MS = 30_000;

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

export function dataUrl(series: string, today: string): string {
  return `${EVDS_BASE_URL}series=${series}&startDate=01-01-1990&endDate=${toEvdsDate(today)}&type=json`;
}

export function metaUrl(series: string): string {
  return `${EVDS_BASE_URL}serieList/type=json&code=${series}`;
}

async function getJson(url: string, key: string, deps: ProbeDeps): Promise<unknown> {
  const res = await deps.fetch(url, { headers: { key }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  try {
    return await res.json();
  } catch {
    throw new Error(`non-JSON response for ${url}`);
  }
}

/** Earliest item with a numeric value, from an EVDS data response `{items:[{Tarih, TP_DK_USD_A}]}`. */
export function parseEarliest(body: unknown, series: string): { date: string; value: number } | null {
  const items = (body as { items?: unknown })?.items;
  if (!Array.isArray(items)) return null;
  const field = series.replaceAll(".", "_");
  let best: { date: string; value: number } | null = null;
  for (const item of items as Record<string, unknown>[]) {
    const raw = item[field];
    const value = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : Number.NaN;
    const date = typeof item.Tarih === "string" ? fromEvdsDate(item.Tarih) : null;
    if (date === null || raw === null || raw === "" || !Number.isFinite(value)) continue;
    if (best === null || date < best.date) best = { date, value };
  }
  return best;
}

/** Series name (English if present) from an EVDS `serieList` response. */
export function parseName(body: unknown): string | null {
  const first = Array.isArray(body) ? (body[0] as Record<string, unknown> | undefined) : undefined;
  const name = first?.SERIE_NAME_ENG ?? first?.SERIE_NAME;
  return typeof name === "string" ? name : null;
}

/** "CHECK UNIT" unless the series name clearly says it is quoted per 1 unit. */
export function unitFlag(name: string | null): string {
  return name === null || name.includes("100") || !/\b1 unit\b/i.test(name) ? "CHECK UNIT" : "ok";
}

/** Today's date in Europe/Istanbul as `YYYY-MM-DD` (EVDS publishes on Istanbul days). */
export function istanbulToday(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export async function probeSeries(currency: string, series: string, key: string, deps: ProbeDeps): Promise<SeriesResult> {
  const result: SeriesResult = { currency, series, name: null, earliest: null, earliestValue: null, problem: null };
  try {
    const earliest = parseEarliest(await getJson(dataUrl(series, deps.today), key, deps), series);
    if (earliest) {
      result.earliest = earliest.date;
      result.earliestValue = earliest.value;
    } else {
      result.problem = "no values returned";
    }
  } catch (e) {
    result.problem = e instanceof Error ? e.message : String(e);
  }
  try {
    result.name = parseName(await getJson(metaUrl(series), key, deps));
  } catch {
    // The name is informational; a missing name does not fail the probe.
  }
  return result;
}

/**
 * Runs the probe and returns the process exit code: 0 = all checks pass; 1 = no key, nothing
 * probed, or a series failed (wins over 2); 2 = history check failed.
 */
export async function runProbe(env: Record<string, string | undefined>, deps: ProbeDeps): Promise<number> {
  const key = env.EVDS_KEY?.trim();
  if (!key) {
    deps.error("probe:evds: EVDS_KEY is not set. Add an EVDS_KEY line to lira-lens/.env (gitignored) or export EVDS_KEY in the shell.");
    return 1;
  }
  // Belt and braces: never let the key reach the output, whatever an error message contains.
  const redact = (s: string) => s.split(key).join("***");
  const log = (s: string) => deps.log(redact(s));

  log(`EVDS probe — base ${EVDS_BASE_URL} — query date ${deps.today}`);
  const results: SeriesResult[] = [];
  for (const c of launchCurrencies()) {
    if (!c.evdsSeries) continue;
    results.push(await probeSeries(c.code, c.evdsSeries.code, key, deps));
  }

  if (results.length === 0) {
    deps.error("probe:evds: no Launch Currency has an EVDS series in src/lib/currencies.ts; nothing was probed.");
    return 1;
  }

  log("| Currency | Series | Name | Unit check | Earliest date | Earliest value | Problem |");
  log("| --- | --- | --- | --- | --- | --- | --- |");
  for (const r of results) {
    log(
      `| ${r.currency} | ${r.series} | ${r.name ?? "?"} | ${unitFlag(r.name)} | ${r.earliest ?? "?"} | ${r.earliestValue ?? "?"} | ${r.problem ?? ""} |`,
    );
  }

  // History verdict is always computed and printed, even when another series failed.
  const longHistory = launchCurrencies().filter((c) => c.outlook);
  const short: string[] = [];
  for (const c of longHistory) {
    const r = results.find((x) => x.currency === c.code);
    if (!r) {
      deps.error(`probe:evds: Outlook currency ${c.code} has no EVDS series, so its history was not probed.`);
      short.push(c.code);
    } else if (r.earliest === null || r.earliest > HISTORY_FROM) {
      short.push(c.code);
    }
  }
  if (short.length > 0) {
    deps.error(redact(`probe:evds: history does not reach ${HISTORY_FROM} for ${short.join(", ")}.`));
  } else {
    log(`History check: every Outlook currency reaches back to ${HISTORY_FROM} or earlier.`);
  }

  if (results.some((r) => r.problem !== null)) {
    deps.error(redact("probe:evds: one or more series failed; see the Problem column."));
    return 1;
  }
  return short.length > 0 ? 2 : 0;
}

function loadDotEnv(): void {
  try {
    process.loadEnvFile(new URL("../../.env", import.meta.url));
  } catch {
    // No .env file: the key may come from the shell.
  }
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

const isMain = isMainModule();
if (isMain) {
  loadDotEnv();
  const code = await runProbe(process.env, {
    fetch: globalThis.fetch,
    log: (s) => console.log(s),
    error: (s) => console.error(s),
    today: istanbulToday(new Date()),
  });
  process.exitCode = code;
}
