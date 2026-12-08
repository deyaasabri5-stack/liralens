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
import { dateChunks, getEvdsJson, getEvdsRange, istanbulToday, metaUrl, parseSeriesItems } from "../evds.ts";
import { quotedCurrencies } from "../../src/lib/currencies.ts";

/**
 * Probe-only check, separate from the pipeline's `FIRST_DATE` (2005-01-01, in config.ts, the first
 * date stored): 2005-01-03 is the first trading day of the new lira, so EVDS history must start on
 * or before it. The Outlook currencies (USD, EUR, GBP; read from the registry's `outlook` flag, never listed
 * here) must have daily history back to at least this date: their bands and backtest need it.
 */
export const HISTORY_FROM = "2005-01-03";

/**
 * The probe looks back to this date, so the earliest date is the series' true start. EVDS3 sends at
 * most 1000 rows per request (the last ones of the range), so the probe walks the range oldest first
 * in ranges under that cap (`dateChunks`, `getEvdsRange`) and stops at the first value.
 */
const PROBE_START = "1990-01-01";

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

/** Earliest item with a numeric value, from an EVDS data response `{items:[{Tarih, TP_DK_USD_A}]}`. */
export function parseEarliest(body: unknown, series: string): { date: string; value: number } | null {
  const items = parseSeriesItems(body, series);
  if (items === null) return null;
  let best: { date: string; value: number } | null = null;
  for (const { date, value } of items) {
    if (date === null || value === null || !Number.isFinite(value)) continue;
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

/**
 * "CHECK UNIT" when the name is missing or names a multiplier other than 1 (EVDS writes it before
 * the currency name, e.g. "(JPY) 100 Japanese Yen (Buying)"); otherwise "ok (per 1)". EVDS names
 * do not say "1 unit": a name without a multiplier is quoted per 1 unit of the currency (checked live
 * 2026-12-08: the same group lists "(JPY) 100 Japanese Yen" next to "(JPY) Japanese Yen").
 */
export function unitFlag(name: string | null): string {
  return name === null || /\b(?!1\b)\d+\b/.test(name) ? "CHECK UNIT" : "ok (per 1)";
}

export async function probeSeries(currency: string, series: string, key: string, deps: ProbeDeps): Promise<SeriesResult> {
  const result: SeriesResult = { currency, series, name: null, earliest: null, earliestValue: null, problem: null };
  try {
    let earliest: { date: string; value: number } | null = null;
    for (const [start, end] of dateChunks(PROBE_START, deps.today)) {
      earliest = parseEarliest(await getEvdsRange(series, start, end, key, deps.fetch), series);
      if (earliest) break;
    }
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
    result.name = parseName(await getEvdsJson(metaUrl(series), key, deps.fetch));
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
  for (const c of quotedCurrencies()) {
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
  const longHistory = quotedCurrencies().filter((c) => c.outlook);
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
