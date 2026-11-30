/**
 * The data pipeline (Story 1.4): `npm run pipeline`. The only program that writes `data/`.
 *
 * 1. Refuses to start unless every direct EVDS series is verified and `EVDS_KEY` is set, then takes
 *    the `data/.pipeline.lock` lock and refuses if an interrupted write left a `data/.staging-*` dir.
 * 2. Fetches every direct series from TCMB EVDS (unit divisor applied, values rounded, pre-2005
 *    dropped). Any series unavailable (network, timeout, 5xx, truncated or empty) → logs the reason,
 *    writes nothing, exits 0. A 4xx (bad key or code) fails the run.
 * 3. Validates everything in memory (reviewed moves in reviewed-moves.json pass the 20% rule); any
 *    rejection prints pair, date and reason, writes nothing, exits non-zero. So does a series that
 *    would start later or end earlier than the stored file.
 * 4. Derives the pegged currencies from USD/TRY with `derivePeg()`.
 * 5. Writes `rates/{CODE}.json`, `latest.json` and `meta.json` all-or-nothing. When nothing changed,
 *    nothing is written, so files (including `meta.json` `generatedAt`) stay byte-identical.
 *
 * The key is read from `EVDS_KEY` (shell or `lira-lens/.env`), sent only in the HTTP header `key`
 * and never logged. Plain, erasable TypeScript only: Node runs this file with type stripping.
 */
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { derivePeg } from "../src/lib/analytics/derive.ts";
import { assertVerifiedSeries, launchCurrencies } from "../src/lib/currencies.ts";
import { LatestFile, MetaFile, RatesFile, type Rate } from "../src/lib/data/schemas.ts";
import { istanbulToday } from "./evds.ts";
import { fetchEvdsSeries, roundValue } from "./fetch-evds.ts";
import { loadReviewedMoves } from "./reviewed-moves.ts";
import { formatError, validateSeries, type ValidationError } from "./validate.ts";
import { acquireLock, canonicalRate, isUnchanged, leftoverStaging, serialize, writeDataAtomic } from "./write.ts";

export interface PipelineDeps {
  fetch: typeof fetch;
  now: () => Date;
  /** The `data/` directory to write into. */
  dataDir: string;
  log: (line: string) => void;
  error: (line: string) => void;
  /** Reviewed (pair, date) keys allowed past the 20% rule; defaults to `pipeline/reviewed-moves.json`. */
  reviewedMoves?: ReadonlySet<string>;
}

const pairOf = (code: string) => `${code}/TRY`;

/** Runs the pipeline and returns the process exit code: 0 = written, unchanged or EVDS unavailable; 1 = refused or rejected. */
export async function runPipeline(env: Record<string, string | undefined>, deps: PipelineDeps): Promise<number> {
  const direct = launchCurrencies().filter((c) => c.evdsSeries !== null);

  // 1a. Every direct series must be verified by the live probe before anything is fetched.
  const unverified: string[] = [];
  for (const c of direct) {
    try {
      assertVerifiedSeries(c.code);
    } catch (e) {
      unverified.push(e instanceof Error ? e.message : String(e));
    }
  }
  if (unverified.length > 0) {
    for (const m of unverified) deps.error(`pipeline: ${m}`);
    deps.error("pipeline: refusing to run until every EVDS series is verified; nothing was fetched and data/ is unchanged.");
    return 1;
  }

  // 1b. The key.
  const key = env.EVDS_KEY?.trim();
  if (!key) {
    deps.error("pipeline: EVDS_KEY is not set. Add an EVDS_KEY line to lira-lens/.env (gitignored) or export EVDS_KEY in the shell. data/ is unchanged.");
    return 1;
  }
  // Belt and braces: never let the key reach the output, whatever a message contains.
  const redact = (s: string) => s.split(key).join("***");
  const log = (s: string) => deps.log(redact(s));
  const error = (s: string) => deps.error(redact(s));

  let release: (() => void) | null = null;
  try {
    // One run at a time, and never on top of an interrupted write.
    release = acquireLock(deps.dataDir);
    const leftovers = leftoverStaging(deps.dataDir);
    if (leftovers.length > 0) {
      error(
        `pipeline: ${leftovers.map((d) => join(deps.dataDir, d)).join(", ")} left by an interrupted write. ` +
          "Inspect it: its old/ folder holds backups of the files being replaced. Restore any missing file from it, " +
          "then delete the staging directory and re-run. Nothing was fetched or written.",
      );
      return 1;
    }
    const reviewed = deps.reviewedMoves ?? loadReviewedMoves();
    const now = deps.now();
    const today = istanbulToday(now);

    // 2. Fetch.
    const fetched = new Map<string, unknown[]>();
    for (const c of direct) {
      const result = await fetchEvdsSeries(c.code, { fetch: deps.fetch, key, today });
      if (result.status === "unavailable") {
        log(`pipeline: EVDS unavailable (${result.reason}); nothing written, data/ is unchanged.`);
        return 0;
      }
      fetched.set(pairOf(c.code), result.records);
    }

    // 3. Validate the direct series.
    const errors: ValidationError[] = [];
    for (const [pair, records] of fetched) errors.push(...validateSeries(pair, records, reviewed));
    if (errors.length > 0) return reject(errors, error);
    const byPair = new Map<string, Rate[]>();
    for (const [pair, records] of fetched) byPair.set(pair, records as Rate[]);

    // 4. Derive the pegged currencies, then validate them too.
    for (const c of launchCurrencies()) {
      if (!c.peg) continue;
      const base = byPair.get(pairOf(c.peg.base)) ?? [];
      const derived = base
        .map((r) => derivePeg(r, c.code))
        .filter((r): r is Rate => r !== null)
        .map((r) => ({ ...r, value: roundValue(r.value) }));
      errors.push(...validateSeries(pairOf(c.code), derived, reviewed));
      byPair.set(pairOf(c.code), derived);
    }
    if (errors.length > 0) return reject(errors, error);

    // 5. Build every file in registry order and check it against its schema.
    const files = new Map<string, string>();
    const latest: Record<string, { latest: Rate; previous: Rate | null }> = {};
    const pairs: Record<string, { TCMB_EVDS: string }> = {};
    for (const c of launchCurrencies()) {
      const pair = pairOf(c.code);
      const rates = (byPair.get(pair) ?? []).map(canonicalRate);
      const checked = RatesFile.safeParse(rates);
      if (!checked.success) {
        return reject([{ pair, date: "-", reason: `rates/${c.code}.json: ${checked.error.issues[0]?.message ?? "invalid"}` }], error);
      }
      const shrink = shorterThanStored(deps.dataDir, c.code, rates);
      if (shrink) return reject([{ pair, date: "-", reason: shrink }], error);
      files.set(`rates/${c.code}.json`, serialize(rates));
      const last = rates[rates.length - 1]!;
      latest[pair] = { latest: last, previous: rates[rates.length - 2] ?? null };
      pairs[pair] = { TCMB_EVDS: last.date };
    }
    const latestCheck = LatestFile.safeParse(latest);
    if (!latestCheck.success) {
      return reject([{ pair: "-", date: "-", reason: `latest.json: ${latestCheck.error.issues[0]?.message ?? "invalid"}` }], error);
    }
    files.set("latest.json", serialize(latest));

    // `generatedAt` changes only when content changes: try the existing timestamp first.
    const previousGeneratedAt = readGeneratedAt(deps.dataDir);
    if (previousGeneratedAt !== null) {
      const candidate = new Map(files).set("meta.json", serialize({ generatedAt: previousGeneratedAt, pairs }));
      if (isUnchanged(deps.dataDir, candidate)) {
        log("pipeline: no new data; data/ is unchanged.");
        return 0;
      }
    }
    const meta = { generatedAt: now.toISOString(), pairs };
    const metaCheck = MetaFile.safeParse(meta);
    if (!metaCheck.success) {
      return reject([{ pair: "-", date: "-", reason: `meta.json: ${metaCheck.error.issues[0]?.message ?? "invalid"}` }], error);
    }
    files.set("meta.json", serialize(meta));

    writeDataAtomic(deps.dataDir, files);
    log(`pipeline: wrote ${files.size} files to data/ (${Object.keys(pairs).length} pairs, latest EVDS date ${maxDate(pairs)}).`);
    return 0;
  } catch (e) {
    error(`pipeline: failed: ${e instanceof Error ? e.message : String(e)}. data/ is unchanged.`);
    return 1;
  } finally {
    release?.();
  }
}

/**
 * A reason to refuse when the new series for `code` would shrink the stored history (starts later or
 * ends earlier than `data/rates/{CODE}.json`), else `null`. An unreadable stored file also refuses.
 */
function shorterThanStored(dataDir: string, code: string, rates: readonly Rate[]): string | null {
  const path = join(dataDir, "rates", `${code}.json`);
  if (!existsSync(path)) return null;
  let stored: unknown;
  try {
    stored = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return `stored rates/${code}.json is not valid JSON; inspect it before re-running`;
  }
  const dates = Array.isArray(stored) ? stored.map((r) => (r as { date?: unknown })?.date).filter((d) => typeof d === "string") : [];
  if (dates.length === 0) return `stored rates/${code}.json has no dated records; inspect it before re-running`;
  const first = dates.reduce((a, b) => (b < a ? b : a));
  const last = dates.reduce((a, b) => (b > a ? b : a));
  const newFirst = rates[0]?.date ?? "";
  const newLast = rates[rates.length - 1]?.date ?? "";
  if (newFirst > first) return `EVDS history now starts ${newFirst}, later than the stored ${first}; refusing to drop history`;
  if (newLast < last) return `EVDS history now ends ${newLast}, earlier than the stored ${last}; refusing to drop history`;
  return null;
}

function reject(errors: readonly ValidationError[], error: (s: string) => void): number {
  for (const e of errors) error(`pipeline: rejected ${formatError(e)}`);
  error(`pipeline: ${errors.length} validation error(s); nothing written, data/ is unchanged.`);
  return 1;
}

function maxDate(pairs: Record<string, { TCMB_EVDS: string }>): string {
  return Object.values(pairs).reduce((m, p) => (p.TCMB_EVDS > m ? p.TCMB_EVDS : m), "");
}

/** `generatedAt` of the existing `meta.json`, or `null` when it is missing or invalid. */
function readGeneratedAt(dataDir: string): string | null {
  const path = join(dataDir, "meta.json");
  if (!existsSync(path)) return null;
  try {
    const parsed = MetaFile.safeParse(JSON.parse(readFileSync(path, "utf8")));
    return parsed.success ? parsed.data.generatedAt : null;
  } catch {
    return null;
  }
}

function loadDotEnv(): void {
  try {
    process.loadEnvFile(new URL("../.env", import.meta.url));
  } catch (e) {
    // No .env file: the key may come from the shell. Any other problem (unreadable, malformed) is fatal.
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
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

if (isMainModule()) {
  loadDotEnv();
  process.exitCode = await runPipeline(process.env, {
    fetch: globalThis.fetch,
    now: () => new Date(),
    dataDir: fileURLToPath(new URL("../data", import.meta.url)),
    log: (s) => console.log(s),
    error: (s) => console.error(s),
  });
}
