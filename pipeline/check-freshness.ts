/**
 * The freshness check run at the end of the daily data refresh (Story 1.19, AD-12):
 * `npm run check:freshness`. Reads `data/` only; never calls EVDS or ECB and needs no secrets.
 *
 * For every Launch Currency with its own EVDS series it takes the latest TCMB EVDS Rate Date from
 * `data/meta.json` and counts the EVDS publishing days missed since then (`missedPublishingDays`,
 * Turkish holidays from `data/calendar/tcmb.json`, today only after 16:30 Istanbul). Exit 1 when any
 * pair has missed `STALE_AFTER_MISSED_DAYS` or more, so the run fails and GitHub emails the builder.
 * ECB dates never make a pair fresh here: the check is about TCMB being late, even when the site
 * already shows ECB backup rates. Pegged currencies (no EVDS series) follow USD/TRY and are skipped.
 *
 * Also exits 1 when `meta.json` is missing or invalid, the calendar is missing or invalid, a pair has
 * no EVDS Rate Date, the calendar lacks a year in the span, or no currency has an EVDS series. Plain, erasable TypeScript only: Node
 * runs this file with type stripping.
 */
import { readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { STALE_AFTER_MISSED_DAYS, missedPublishingDays } from "../src/lib/analytics/freshness.ts";
import { quotedCurrencies } from "../src/lib/currencies.ts";
import { CalendarFile, MetaFile } from "../src/lib/data/schemas.ts";

export interface FreshnessResult {
  /** 0 = every direct EVDS pair is fresh; 1 = stale, or the data could not be judged. */
  exitCode: 0 | 1;
  /** Log lines, one per problem, or one summary line when all is well. */
  lines: string[];
}

const PREFIX = "check-freshness:";

/** Reads and validates a JSON file; returns the parsed value or a one-line problem. */
function load<T>(path: string, label: string, parse: (v: unknown) => T): { ok: true; value: T } | { ok: false; line: string } {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (e) {
    const missing = (e as NodeJS.ErrnoException).code === "ENOENT";
    return { ok: false, line: `${PREFIX} ${label} is ${missing ? "missing" : "unreadable"}; run \`npm run pipeline\` and commit data/` };
  }
  try {
    return { ok: true, value: parse(JSON.parse(text)) };
  } catch (e) {
    const reason = e instanceof SyntaxError ? "is not valid JSON" : "does not match its schema";
    return { ok: false, line: `${PREFIX} ${label} ${reason}` };
  }
}

/** Judges the TCMB EVDS freshness of every direct pair in `dataDir` at `now`. Reads files only. */
export function checkFreshness(dataDir: string, now: Date): FreshnessResult {
  const meta = load(join(dataDir, "meta.json"), "data/meta.json", (v) => MetaFile.parse(v));
  const calendar = load(join(dataDir, "calendar", "tcmb.json"), "data/calendar/tcmb.json", (v) => CalendarFile.parse(v));
  const problems = [meta, calendar].flatMap((r) => (r.ok ? [] : [r.line]));
  if (!meta.ok || !calendar.ok) return { exitCode: 1, lines: problems };

  const direct = quotedCurrencies().filter((c) => c.evdsSeries !== null);
  if (direct.length === 0) {
    return { exitCode: 1, lines: [`${PREFIX} no Launch Currency has an EVDS series; nothing to judge, so the check cannot pass`] };
  }
  const lines: string[] = [];
  let oldest: string | null = null;
  for (const c of direct) {
    const pair = `${c.code}/TRY`;
    const date = meta.value.pairs[pair]?.TCMB_EVDS;
    if (date === undefined) {
      lines.push(`${PREFIX} ${pair} has no TCMB EVDS Rate Date in data/meta.json`);
      continue;
    }
    let missed: number;
    try {
      missed = missedPublishingDays(date, calendar.value, now, "TCMB_EVDS");
    } catch (e) {
      lines.push(`${PREFIX} ${pair}: cannot count missed days since ${date}: ${e instanceof Error ? e.message : String(e)}`);
      continue;
    }
    if (missed >= STALE_AFTER_MISSED_DAYS) {
      lines.push(
        `${PREFIX} ${pair} is stale: latest TCMB EVDS Rate Date ${date}, ${missed} EVDS publishing days missed (stale at ${STALE_AFTER_MISSED_DAYS})`,
      );
    }
    if (oldest === null || date < oldest) oldest = date;
  }
  if (lines.length > 0) return { exitCode: 1, lines };
  return {
    exitCode: 0,
    lines: [`${PREFIX} all ${direct.length} direct TCMB EVDS pairs are fresh (oldest latest Rate Date ${oldest ?? "none"})`],
  };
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

if (isMainModule()) {
  const result = checkFreshness(fileURLToPath(new URL("../data", import.meta.url)), new Date());
  for (const line of result.lines) (result.exitCode === 0 ? console.log : console.error)(line);
  process.exitCode = result.exitCode;
}
