/**
 * The data pipeline (Stories 1.4 and 1.5): `npm run pipeline`. The only program that writes `data/`.
 *
 * 1. Refuses to start unless every direct EVDS series is verified and `EVDS_KEY` is set, then takes
 *    the `data/.pipeline.lock` lock and refuses if an interrupted write left a `data/.staging-*` dir.
 * 2. (a) Reads (never writes) the hand-edited `calendar/events.json` (Story 4.1). A missing or
 *    invalid one only logs a warning naming the file (and the bad entry): the rates do not depend on
 *    it, and the build and CI validate it. The entries (or `null`) go to step 8. (b) Loads the
 *    stored `rates/{CODE}.json` series (an invalid one refuses the run).
 * 3. Fetches every direct series from TCMB EVDS (unit divisor applied, values rounded) a few days
 *    past today, then moves every record from its EVDS date to its TCMB bulletin date
 *    (`toBulletinDates`, bulletin-dates.ts) and drops those before 2005 or the series' `since`.
 *    Any one series unavailable (network, timeout, 5xx, truncated or empty) → all of EVDS
 *    counts as unavailable for this run, later series are not requested, and the stored EVDS
 *    records are kept instead (and the stored Outlook files too, step 7). A 4xx (bad key or code)
 *    fails the run.
 * 4. Validates the EVDS series (reviewed moves in reviewed-moves.json pass the 20% rule) and derives
 *    the pegged currencies from USD/TRY with `derivePeg()`. Any rejection prints pair, date and
 *    reason, writes nothing and exits non-zero. So does an EVDS history that would start later or
 *    end earlier than the stored EVDS records (ECB records are ignored by that check).
 * 5. ECB backup: for each pair with an `ecbFallback`, the TCMB publishing days missed since its
 *    latest EVDS date (`missedPublishingDates`) that are also TARGET working days are fetched from
 *    the ECB in one request (none when nothing is missed). EUR/TRY is direct; USD/TRY and GBP/TRY
 *    are derived through EUR; the pegged currencies are derived from the ECB USD/TRY. Any backup
 *    problem (calendar missing or lacking a year, ECB unavailable or failing) is logged and the
 *    backup skipped; EVDS data is still written. An ECB 404 means no data yet. An ECB client error
 *    (4xx other than 404/408/429) makes the run exit 1 after writing. When EVDS and the ECB both
 *    bring nothing, nothing is written.
 * 6. Merges per pair: EVDS records, stored ECB records for dates EVDS does not cover, then new ECB
 *    records for dates with neither. Only an EVDS record may replace an ECB one. Validates the result.
 *    Then derives the Lira Basket (Story 5.1) from the merged component series with `deriveBasket()`:
 *    only dates where every component has a Rate from one source, from 2005-01-03, rounded. It is
 *    never fetched and never stored-and-merged: it is rebuilt from its components on every run.
 * 7. Writes `rates/{CODE}.json` (BASKET included), `latest.json`, `meta.json` (latest Rate Date per source),
 *    `derived/large-moves.json` (the Large Moves of every pair, `largeMoves()`) and, per registry
 *    entry with `outlook: true` in registry order, `derived/outlook-{code}.json` (`buildOutlook()`:
 *    bands, backtest and status, Story 5.3) all-or-nothing. Each Outlook file is checked against
 *    `OutlookFile`; a failure rejects the run, naming the file. A pair with no EVDS record gets no
 *    Outlook file (one log line). The end dates use `calendar/tcmb.json`; when it is missing or
 *    invalid, a warning is logged and every end date counts weekdays only (`calendarIncomplete`).
 *    When EVDS was unavailable, no Outlook file is built: the stored ones stay byte-identical (one
 *    log line) and the exit code is unaffected. When nothing changed, nothing is written, so files
 *    (including `meta.json` `generatedAt`) stay byte-identical.
 *    7b. The Survey Marker series (Story 5.7), `series/survey-usd-try.json`. It runs only on runs
 *    that reach this write step (an early return above, such as EVDS and the ECB both bringing
 *    nothing or a rejected rate series, skips it). Off while `SURVEY_USD_TRY.verified` is false or
 *    `code` is null (one log line, no fetch). Its file counts as content for the unchanged check, so
 *    `meta.json` `generatedAt` moves when only the survey changed. When on, fetched from EVDS
 *    (`fetchSurveySeries`) and checked with `SeriesFile`; unavailable or invalid data is logged and
 *    the stored file kept (exit code unaffected); a 4xx is an error and the run exits 1 after
 *    writing. Survey values never reach the bands, the backtest or the Outlook files.
 *    7c. The official Learn-chart series (Story 6.4), `series/cpi-yoy.json` (TÜİK CPI inflation)
 *    and `series/policy-rate.json` (TCMB policy rate), on the same runs as 7b. Each is off while its
 *    config (`CPI_YOY`, `POLICY_RATE`) has `verified: false` or `code: null` (one log line each, no
 *    fetch). When on, fetched from EVDS (`fetchOfficialSeries`) and checked with `SeriesFile`, all or
 *    nothing per series: unavailable data is logged and the stored file kept; invalid data or a 4xx
 *    is reported on the error channel, naming the series and reason, and the stored file kept. The
 *    exit code is never changed (a non-zero exit would stop the daily rate commit). The rates and
 *    the other series are written either way. Both files count as content for the unchanged check.
 * 8. Marker-owed alerts (Story 2.5), after a write and after an unchanged run only: every Large Move
 *    dated after `MARKER_ALERTS_FROM` that no published Event explains gets one `marker-owed` GitHub
 *    issue (deduplicated by title, at most `MAX_MARKER_ISSUES_PER_RUN` per run); Lira Basket moves
 *    never do (user decision 2026-12-07, `NO_MARKER_PAIRS`). Off while the
 *    cut-off is `null`; skipped without `GITHUB_TOKEN` and `GITHUB_REPOSITORY`. A GitHub failure is
 *    logged and never changes the exit code. Then, on the same paths and independent of
 *    `MARKER_ALERTS_FROM`, the calendar step (Story 4.7): every entry of `calendar/events.json`
 *    dated before today (Istanbul) and at most 30 days old with no published Event whose id equals
 *    the calendar id gets one `marker-owed` issue titled `Marker owed: {id}` (same dedup and cap).
 *    Nothing without a valid calendar; skipped (one log line) without a GitHub client; a GitHub
 *    failure is logged and never changes the exit code.
 * 9. Overdue marker-owed issues (Story 2.16), once per run on every path after the lock is taken
 *    (written, unchanged, nothing new, rejected, failed), independent of `MARKER_ALERTS_FROM`: each
 *    open `marker-owed` issue more than 7 days past its Rate Date gets the `overdue` label and one
 *    comment (`markOverdueIssues`, at most `MAX_MARKER_ISSUES_PER_RUN`). Skipped (one log line)
 *    without a GitHub client. A GitHub failure is logged and never changes the exit code.
 *
 * The key is read from `EVDS_KEY` (shell or `lira-lens/.env`), sent only in the HTTP header `key`
 * and never logged; `GITHUB_TOKEN` likewise goes only in the GitHub `Authorization` header. Plain, erasable TypeScript only: Node runs this file with type stripping.
 */
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { deriveBasket, derivePeg } from "../src/lib/analytics/derive.ts";
import { BASKET_CODE, assertVerifiedSeries, basketComponents, launchCurrencies, quotedCurrencies } from "../src/lib/currencies.ts";
import { missedPublishingDates, todayIstanbul } from "../src/lib/analytics/freshness.ts";
import { largeMoves } from "../src/lib/analytics/largeMoves.ts";
import { buildOutlook } from "../src/lib/analytics/outlook.ts";
import { parseDataFile } from "../src/lib/data/load.ts";
import { RATE_SOURCE_IDS } from "../src/lib/sources.ts";
import { CalendarFile, LargeMovesFile, LatestFile, MetaFile, OutlookFile, RatesFile, SeriesFile, type RateSourceId, type Rate, type UpcomingCalendarFile } from "../src/lib/data/schemas.ts";
import { MARKER_ALERTS_FROM, MAX_MARKER_ISSUES_PER_RUN, OFFICIAL_SERIES_CONFIGS, SURVEY_USD_TRY, type OfficialSeriesConfig, type SurveySeriesConfig } from "./config.ts";
import { ECB_DENOMINATOR, baseCode, crossCodes, directCode, seriesId } from "./ecb.ts";
import { EcbClientError, fetchEcbRates, type EcbRate } from "./fetch-ecb.ts";
import { readPublishedEvents } from "./events.ts";
import { istanbulToday } from "./evds.ts";
import { toBulletinDates } from "./bulletin-dates.ts";
import { bulletinStart, fetchEvdsSeries, roundValue, type FetchedRate } from "./fetch-evds.ts";
import { fetchOfficialSeries } from "./fetch-series.ts";
import { fetchSurveySeries } from "./fetch-survey.ts";
import { githubClient, openCalendarMarkerIssues, openMarkerOwedIssues, type GitHubClient } from "./marker-alerts.ts";
import { markOverdueIssues } from "./marker-overdue.ts";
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
  /** The GitHub client for marker-owed issues and the overdue check; `null` or absent skips both (logged). */
  github?: GitHubClient | null;
  /** The Events directory; defaults to `src/content/events`. */
  eventsDir?: string;
  /** Overrides `MARKER_ALERTS_FROM` (tests); `null` turns the alerts off. */
  markerAlertsFrom?: string | null;
  /** Overrides `SURVEY_USD_TRY` (tests): the survey series config of step 7b. */
  survey?: SurveySeriesConfig;
  /** Overrides `OFFICIAL_SERIES_CONFIGS` (tests): the official series configs of step 7c. */
  officialSeries?: readonly OfficialSeriesConfig[];
}

const DEFAULT_EVENTS_DIR = fileURLToPath(new URL("../src/content/events", import.meta.url));

const pairOf = (code: string) => `${code}/TRY`;

/** Runs the pipeline and returns the process exit code: 0 = written, unchanged or nothing new available; 1 = refused, rejected or failed. */
export async function runPipeline(env: Record<string, string | undefined>, deps: PipelineDeps): Promise<number> {
  const direct = quotedCurrencies().filter((c) => c.evdsSeries !== null);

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
  const githubToken = env.GITHUB_TOKEN?.trim();
  const redact = (s: string) => {
    const out = s.split(key).join("***");
    return githubToken ? out.split(githubToken).join("***") : out;
  };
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

    // 2a. The hand-edited Upcoming Event calendar (Story 4.1): read and validated, never written.
    //     Rates do not depend on it, so a missing or invalid file is a warning and the run goes on
    //     (the build and CI fail on an invalid one). Step 8 uses the entries (Story 4.7).
    let upcoming: UpcomingCalendarFile | null = null;
    try {
      upcoming = loadUpcomingCalendar(deps.dataDir, log);
    } catch (e) {
      log(`pipeline: warning: ${e instanceof Error ? e.message : String(e)}\n  continuing: the rates do not depend on calendar/events.json.`);
    }

    // 2b. The stored series, so an EVDS outage keeps them and ECB records survive until EVDS covers them.
    const stored = new Map<string, Rate[]>();
    for (const c of quotedCurrencies()) {
      const read = readStored(deps.dataDir, c.code);
      if (typeof read === "string") return reject([{ pair: pairOf(c.code), date: "-", reason: read }], error);
      if (read !== null) stored.set(pairOf(c.code), read);
    }

    // 3. Fetch EVDS. One unavailable series makes all of EVDS count as unavailable for this run (later
    //    series are not requested): keep the stored EVDS records and still try the ECB for missed days.
    const evdsDated = new Map<string, FetchedRate[]>();
    let evdsOk = true;
    for (const c of direct) {
      const result = await fetchEvdsSeries(c.code, { fetch: deps.fetch, key, today });
      if (result.status === "unavailable") {
        log(`pipeline: EVDS unavailable (${result.reason}); keeping the stored EVDS records.`);
        evdsOk = false;
        break;
      }
      evdsDated.set(pairOf(c.code), result.records);
    }
    // 3b. EVDS dates → TCMB bulletin dates (user decision 2026-12-08): each record moves to the date
    //     of the EVDS row before it, rows repeating the previous bulletin (after an eve) are dropped,
    //     then records before FIRST_DATE or the series' `since` go. Stored records already carry
    //     bulletin dates and are never moved again.
    const fetched: Map<string, unknown[]> = evdsOk
      ? toBulletinDates(evdsDated, (pair) => bulletinStart(pair.slice(0, pair.indexOf("/"))), today)
      : new Map();
    if (!evdsOk && quotedCurrencies().some((c) => !stored.has(pairOf(c.code)))) {
      log("pipeline: no complete stored data to fall back on; nothing written, data/ is unchanged.");
      return 0;
    }

    // 4. The EVDS series of every pair: validated direct series, then the pegs derived from them.
    const errors: ValidationError[] = [];
    const evdsByPair = new Map<string, Rate[]>();
    if (evdsOk) {
      for (const [pair, records] of fetched) errors.push(...validateSeries(pair, records, reviewed));
      if (errors.length > 0) return reject(errors, error);
      for (const [pair, records] of fetched) evdsByPair.set(pair, records as Rate[]);
    } else {
      for (const c of direct) evdsByPair.set(pairOf(c.code), evdsOnly(stored.get(pairOf(c.code))));
    }
    for (const c of quotedCurrencies()) {
      if (!c.peg) continue;
      const base = evdsByPair.get(pairOf(c.peg.base)) ?? [];
      evdsByPair.set(pairOf(c.code), derivePegs(base, c.code));
    }

    // 4b. EVDS history may never shrink. Only EVDS records count: ECB fills come and go.
    for (const c of quotedCurrencies()) {
      const shrink = shorterThanStored(evdsOnly(stored.get(pairOf(c.code))), evdsByPair.get(pairOf(c.code)) ?? []);
      if (shrink) return reject([{ pair: pairOf(c.code), date: "-", reason: shrink }], error);
    }

    // 5. ECB backup, only for missed TCMB publishing days that are also TARGET working days. A problem
    //    here (calendar missing or lacking a year, ECB failure) never blocks the EVDS data: it is
    //    logged and the backup is skipped. An ECB client error (4xx other than 404/408/429) still
    //    makes the run exit 1, after the EVDS data is written, so a bad request stays visible.
    let ecbByPair = new Map<string, Rate[]>();
    let ecbOk = false;
    let exitCode = 0;
    try {
      const fill = new Map<string, string[]>();
      let calendars: { tcmb: CalendarFile; target: CalendarFile } | null = null;
      for (const c of quotedCurrencies()) {
        if (c.ecbFallback === "none") continue;
        const evds = evdsByPair.get(pairOf(c.code)) ?? [];
        const latestEvds = evds[evds.length - 1]?.date;
        if (latestEvds === undefined) continue;
        calendars ??= { tcmb: loadCalendar(deps.dataDir, "tcmb.json"), target: loadCalendar(deps.dataDir, "target.json") };
        const missed = missedPublishingDates(latestEvds, calendars.tcmb, now, "TCMB_EVDS");
        if (missed.length === 0) continue;
        const targetDays = new Set(missedPublishingDates(latestEvds, calendars.target, now, "ECB"));
        const dates = missed.filter((d) => targetDays.has(d));
        if (dates.length > 0) fill.set(pairOf(c.code), dates);
      }
      const ecbDates = [...new Set([...fill.values()].flat())].sort();
      if (ecbDates.length > 0) {
        const result = await fetchEcbRates(ecbDates, { fetch: deps.fetch });
        if (result.status === "unavailable") {
          log(`pipeline: ECB unavailable (${result.reason}); missed EVDS days stay unfilled.`);
        } else {
          ecbOk = true;
          ecbByPair = ecbRates(result.records, fill);
        }
      }
    } catch (e) {
      if (e instanceof EcbClientError) exitCode = 1;
      (exitCode === 1 ? error : log)(`pipeline: ECB backup skipped: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!evdsOk && !ecbOk) {
      log("pipeline: nothing new from EVDS or the ECB; nothing written, data/ is unchanged.");
      return exitCode;
    }

    // 6. Merge: EVDS records, stored ECB records for dates EVDS does not cover, new ECB records for
    //    dates with neither. An EVDS record always replaces an ECB one for the same date (the only
    //    overwrite allowed); a stored ECB record is never replaced by a newer ECB value.
    const byPair = new Map<string, Rate[]>();
    for (const c of quotedCurrencies()) {
      const pair = pairOf(c.code);
      const evds = evdsByPair.get(pair) ?? [];
      const fresh = ecbByPair.get(pair) ?? [];
      const evdsDates = new Set(evds.map((r) => r.date));
      const keptEcb = (stored.get(pair) ?? []).filter((r) => r.source === "ECB" && !evdsDates.has(r.date));
      const keptDates = new Set(keptEcb.map((r) => r.date));
      const added = fresh.filter((r) => !evdsDates.has(r.date) && !keptDates.has(r.date));
      const merged = [...evds, ...keptEcb, ...added].sort(byDate);
      errors.push(...validateSeries(pair, merged, reviewed));
      byPair.set(pair, merged);
    }
    if (errors.length > 0) return reject(errors, error);

    // 6b. The Lira Basket (Story 5.1, FR-20), from the merged component series: only dates where
    //     every component has a Rate from one source, from 2005-01-03, rounded like the pegs.
    byPair.set(pairOf(BASKET_CODE), deriveBasketSeries(byPair));

    // 7. Build every file in registry order (the Lira Basket after GBP) and check it against its schema.
    const files = new Map<string, string>();
    const latest: Record<string, { latest: Rate; previous: Rate | null }> = {};
    const pairs: Record<string, PairDates> = {};
    for (const c of launchCurrencies()) {
      const pair = pairOf(c.code);
      const rates = (byPair.get(pair) ?? []).map(canonicalRate);
      const checked = RatesFile.safeParse(rates);
      if (!checked.success) {
        return reject([{ pair, date: "-", reason: `rates/${c.code}.json: ${checked.error.issues[0]?.message ?? "invalid"}` }], error);
      }
      files.set(`rates/${c.code}.json`, serialize(rates));
      const last = rates[rates.length - 1]!;
      latest[pair] = { latest: last, previous: rates[rates.length - 2] ?? null };
      pairs[pair] = latestPerSource(rates);
    }
    const latestCheck = LatestFile.safeParse(latest);
    if (!latestCheck.success) {
      return reject([{ pair: "-", date: "-", reason: `latest.json: ${latestCheck.error.issues[0]?.message ?? "invalid"}` }], error);
    }
    files.set("latest.json", serialize(latest));

    // Large Moves over each full published series (EVDS-only changes), registry order then date.
    const moves = launchCurrencies().flatMap((c) =>
      largeMoves(byPair.get(pairOf(c.code)) ?? []).map((m) => ({ pair: m.pair, date: m.date, pctChange: round4(m.pctChange) })),
    );
    const movesCheck = LargeMovesFile.safeParse(moves);
    if (!movesCheck.success) {
      return reject([{ pair: "-", date: "-", reason: `derived/large-moves.json: ${movesCheck.error.issues[0]?.message ?? "invalid"}` }], error);
    }
    files.set("derived/large-moves.json", serialize(moves));

    // Outlook files (Story 5.3): only from fresh EVDS data; otherwise the stored ones are kept as they are.
    if (evdsOk) {
      const calendar = outlookCalendar(deps.dataDir, log);
      for (const c of launchCurrencies()) {
        if (!c.outlook) continue;
        const name = `derived/outlook-${c.code.toLowerCase()}.json`;
        const outlook = buildOutlook(byPair.get(pairOf(c.code)) ?? [], calendar);
        if (outlook === null) {
          log(`pipeline: ${pairOf(c.code)} has no EVDS data; ${name} not built.`);
          continue;
        }
        const checked = OutlookFile.safeParse(outlook);
        if (!checked.success) {
          const issue = checked.error.issues[0];
          return reject([{ pair: pairOf(c.code), date: "-", reason: `${name}: ${issue ? `${issue.path.join(".") || "(root)"}: ${issue.message}` : "invalid"}` }], error);
        }
        files.set(name, serialize(outlook));
      }
    } else {
      log("pipeline: EVDS unavailable; the stored Outlook files are kept unchanged.");
    }

    // 7b. The Survey Marker series (Story 5.7): its own fetch and its own file. It never reaches the
    //     bands, the backtest or the Outlook files, and never blocks the rates.
    const survey = await surveyFile(deps.survey ?? SURVEY_USD_TRY, { fetch: deps.fetch, key, today }, log, error);
    if (survey.content !== null) files.set(SURVEY_FILE, survey.content);
    if (survey.clientError) exitCode = 1;

    // 7c. The official Learn-chart series (Story 6.4): each all or nothing, never blocking the rates
    //     or the other series, and never changing the exit code.
    for (const config of deps.officialSeries ?? OFFICIAL_SERIES_CONFIGS) {
      const content = await officialSeriesFile(config, { fetch: deps.fetch, key, today }, log, error);
      if (content !== null) files.set(officialSeriesPath(config), content);
    }

    // `generatedAt` changes only when content changes: try the existing timestamp first.
    const previousGeneratedAt = readGeneratedAt(deps.dataDir);
    if (previousGeneratedAt !== null) {
      const candidate = new Map(files).set("meta.json", serialize({ generatedAt: previousGeneratedAt, pairs }));
      if (isUnchanged(deps.dataDir, candidate)) {
        log("pipeline: no new data; data/ is unchanged.");
        await markerAlerts(moves, upcoming, deps, log);
        return exitCode;
      }
    }
    const meta = { generatedAt: now.toISOString(), pairs };
    const metaCheck = MetaFile.safeParse(meta);
    if (!metaCheck.success) {
      return reject([{ pair: "-", date: "-", reason: `meta.json: ${metaCheck.error.issues[0]?.message ?? "invalid"}` }], error);
    }
    files.set("meta.json", serialize(meta));

    writeDataAtomic(deps.dataDir, files);
    log(`pipeline: wrote ${files.size} files to data/ (${Object.keys(pairs).length} pairs, latest EVDS date ${maxDate(pairs, "TCMB_EVDS") || "none"}${ecbSummary(pairs)}, ${moves.length} Large Moves).`);
    await markerAlerts(moves, upcoming, deps, log);
    return exitCode;
  } catch (e) {
    error(`pipeline: failed: ${e instanceof Error ? e.message : String(e)}. data/ is unchanged.`);
    return 1;
  } finally {
    // 9. Time-based, so it runs on every path once the lock is ours (never alongside another run).
    if (release !== null) await overdueCheck(deps, log);
    release?.();
  }
}

/** The survey series file (Story 5.7). */
const SURVEY_FILE = "series/survey-usd-try.json";

/**
 * Step 7b: the content of `series/survey-usd-try.json`, or `null` to keep the stored file as it is.
 * Never throws. Disabled (`verified: false` or no `code`): one log line, no fetch. EVDS unavailable or a record
 * failing `SeriesFile`: the reason is logged. A 4xx (bad key or code) is reported as an error and
 * sets `clientError` (the run exits 1 after writing, like an ECB client error), the rates unaffected.
 */
async function surveyFile(
  config: SurveySeriesConfig,
  fetchDeps: { fetch: typeof fetch; key: string; today: string },
  log: (s: string) => void,
  error: (s: string) => void,
): Promise<{ content: string | null; clientError: boolean }> {
  if (!config.verified || config.code === null) {
    log("pipeline: survey step disabled: series not confirmed");
    return { content: null, clientError: false };
  }
  try {
    const result = await fetchSurveySeries(config, fetchDeps);
    if (result.status === "unavailable") {
      log(`pipeline: survey unavailable (${result.reason}); ${SURVEY_FILE} is kept unchanged.`);
      return { content: null, clientError: false };
    }
    const checked = SeriesFile.safeParse(result.observations);
    if (!checked.success) {
      const issue = checked.error.issues[0];
      log(`pipeline: survey data rejected (${issue ? `${issue.path.join(".") || "(root)"}: ${issue.message}` : "invalid"}); ${SURVEY_FILE} is kept unchanged.`);
      return { content: null, clientError: false };
    }
    return { content: serialize(checked.data), clientError: false };
  } catch (e) {
    error(`pipeline: survey step failed (${e instanceof Error ? e.message : String(e)}); ${SURVEY_FILE} is kept unchanged.`);
    return { content: null, clientError: true };
  }
}

/** The file of an official series (Story 6.4), relative to `data/`. */
const officialSeriesPath = (config: OfficialSeriesConfig) => `series/${config.id}.json`;

/**
 * Step 7c: the content of `series/{id}.json` for one official series, or `null` to keep the stored
 * file as it is. Never throws and never changes the exit code (spec D1: never break the daily rate
 * update). Disabled (`verified: false` or no `code`): one log line, no fetch. EVDS unavailable: one
 * log line. A record failing `SeriesFile` (schema, duplicate or out-of-order date, non-numeric or
 * out-of-range value) or a 4xx (bad key or code): one error line naming the series and the reason.
 */
async function officialSeriesFile(
  config: OfficialSeriesConfig,
  fetchDeps: { fetch: typeof fetch; key: string; today: string },
  log: (s: string) => void,
  error: (s: string) => void,
): Promise<string | null> {
  const file = officialSeriesPath(config);
  if (!config.verified || config.code === null) {
    log(`pipeline: ${config.id} step disabled: series not confirmed`);
    return null;
  }
  try {
    const result = await fetchOfficialSeries(config, fetchDeps);
    if (result.status === "unavailable") {
      log(`pipeline: ${config.id} unavailable (${result.reason}); ${file} is kept unchanged.`);
      return null;
    }
    const checked = SeriesFile.safeParse(result.observations);
    if (!checked.success) {
      const issue = checked.error.issues[0];
      error(`pipeline: ${config.id} data rejected (${issue ? `${issue.path.join(".") || "(root)"}: ${issue.message}` : "invalid"}); ${file} is kept unchanged.`);
      return null;
    }
    return serialize(checked.data);
  } catch (e) {
    error(`pipeline: ${config.id} step failed (${e instanceof Error ? e.message : String(e)}); ${file} is kept unchanged.`);
    return null;
  }
}

/** Step 9: the overdue check. Never throws: anything unexpected is logged and the exit code stays as it was. */
async function overdueCheck(deps: PipelineDeps, log: (s: string) => void): Promise<void> {
  try {
    await markOverdueIssues(deps.github ?? null, { now: deps.now(), log, max: MAX_MARKER_ISSUES_PER_RUN });
  } catch (e) {
    log(`pipeline: overdue check failed (the refresh is unaffected): ${e instanceof Error ? e.message : String(e)}`);
  }
}

/**
 * Step 8: the marker-owed alerts for Large Moves (Story 2.5), then for passed calendar events
 * (Story 4.7, independent of `MARKER_ALERTS_FROM`), each in its own try/catch. The published Events
 * are read once, only when a client exists and either step needs them. Never throws: anything
 * unexpected is logged and the exit code stays as it was.
 */
async function markerAlerts(
  moves: readonly LargeMovesFile[number][],
  upcoming: UpcomingCalendarFile | null,
  deps: PipelineDeps,
  log: (s: string) => void,
): Promise<void> {
  const cutoff = deps.markerAlertsFrom === undefined ? MARKER_ALERTS_FROM : deps.markerAlertsFrom;
  const client = deps.github ?? null;
  let events: ReturnType<typeof readPublishedEvents>["events"] | null = null;
  const publishedEvents = () => {
    if (events === null) {
      const read = readPublishedEvents(deps.eventsDir ?? DEFAULT_EVENTS_DIR);
      for (const p of read.problems) log(`pipeline: marker-owed alerts ignore an invalid Event: ${p}`);
      events = read.events;
    }
    return events;
  };
  try {
    const needed = cutoff !== null && client !== null;
    await openMarkerOwedIssues(moves, needed ? publishedEvents() : [], { cutoff, client, log, max: MAX_MARKER_ISSUES_PER_RUN });
  } catch (e) {
    log(`pipeline: marker-owed alerts failed (the refresh is unaffected): ${e instanceof Error ? e.message : String(e)}`);
  }
  try {
    if (upcoming === null) {
      log("pipeline: calendar marker-owed alerts skipped: calendar/events.json is missing or invalid.");
      return;
    }
    const ids = new Set(client !== null ? publishedEvents().map((e) => e.id) : []);
    await openCalendarMarkerIssues(upcoming, ids, { today: todayIstanbul(deps.now()), client, log, max: MAX_MARKER_ISSUES_PER_RUN });
  } catch (e) {
    log(`pipeline: calendar marker-owed alerts failed (the refresh is unaffected): ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** `n` rounded to 4 decimals (the precision of `large-moves.json`). */
function round4(n: number): number {
  return Math.round(n * 1e4) / 1e4;
}

/** Latest Rate Date per source of one pair, as stored in `meta.json` (EVDS first). */
type PairDates = Partial<Record<RateSourceId, string>>;

const byDate = (a: Rate, b: Rate) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

/** Only the EVDS-sourced records of a series (direct or derived from EVDS). */
function evdsOnly(rates: readonly Rate[] | undefined): Rate[] {
  return (rates ?? []).filter((r) => r.source === "TCMB_EVDS");
}

/** The pegged currency `code` derived with `derivePeg()` from each USD/TRY Rate, rounded. */
function derivePegs(base: readonly Rate[], code: string): Rate[] {
  return base
    .map((r) => derivePeg(r, code))
    .filter((r): r is Rate => r !== null)
    .map((r) => ({ ...r, value: roundValue(r.value) }));
}

/** The first Rate Date kept in `rates/BASKET.json`. */
const BASKET_FROM = "2005-01-03";

/**
 * The Lira Basket series from the merged component series in `byPair` (`deriveBasket()`): dates
 * from `BASKET_FROM`, values rounded like the pegs. Throws when a component has no series.
 */
function deriveBasketSeries(byPair: ReadonlyMap<string, readonly Rate[]>): Rate[] {
  const seriesByCode: Record<string, readonly Rate[]> = {};
  for (const c of basketComponents()) seriesByCode[c.code] = byPair.get(pairOf(c.code)) ?? [];
  return deriveBasket(seriesByCode)
    .filter((r) => r.date >= BASKET_FROM)
    .map((r) => ({ ...r, value: roundValue(r.value) }));
}

/**
 * ECB Rates per pair from the ECB observations (units per 1 EUR), for the dates in `fill` only:
 * EUR/TRY direct; the cross currencies (USD, GBP) as ECB TRY-per-EUR ÷ ECB currency-per-EUR; the
 * pegged currencies with `derivePeg()` from the ECB USD/TRY. Pairs with `ecbFallback: "none"` get none.
 */
function ecbRates(records: readonly EcbRate[], fill: ReadonlyMap<string, readonly string[]>): Map<string, Rate[]> {
  const perEur = new Map<string, Map<string, number>>();
  for (const r of records) {
    if (!perEur.has(r.date)) perEur.set(r.date, new Map());
    perEur.get(r.date)!.set(r.currency, r.value);
  }
  const base = baseCode();
  const direct = directCode();
  const cross = new Set(crossCodes());
  /** The ECB Rate of a direct or cross currency on `date`, or `null` when the ECB has no value for it. */
  const rateOf = (code: string, date: string): Rate | null => {
    const day = perEur.get(date);
    const tryPerEur = day?.get(base);
    if (tryPerEur === undefined) return null;
    const pair = pairOf(code);
    if (code === direct) {
      return { pair, date, value: roundValue(tryPerEur), source: "ECB", method: "direct", series: seriesId(base) };
    }
    const perEurOfCode = day?.get(code);
    if (perEurOfCode === undefined || !cross.has(code)) return null;
    return {
      pair,
      date,
      value: roundValue(tryPerEur / perEurOfCode),
      source: "ECB",
      method: "derived",
      inputs: [`ECB:${ECB_DENOMINATOR}/${base}`, `ECB:${ECB_DENOMINATOR}/${code}`],
    };
  };
  const out = new Map<string, Rate[]>();
  for (const c of quotedCurrencies()) {
    const dates = fill.get(pairOf(c.code));
    if (!dates || c.ecbFallback === "none") continue;
    const rates: Rate[] = [];
    for (const date of dates) {
      if (c.peg) {
        const usd = rateOf(c.peg.base, date);
        const pegged = usd ? derivePegs([usd], c.code) : [];
        rates.push(...pegged);
      } else {
        const r = rateOf(c.code, date);
        if (r) rates.push(r);
      }
    }
    if (rates.length > 0) out.set(pairOf(c.code), rates.sort(byDate));
  }
  return out;
}

/** The latest Rate Date per source in a date-sorted series, EVDS first. */
function latestPerSource(rates: readonly Rate[]): PairDates {
  const out: PairDates = {};
  for (const source of SOURCE_ORDER) {
    const last = rates.filter((r) => r.source === source).at(-1);
    if (last) out[source] = last.date;
  }
  return out;
}

const SOURCE_ORDER: readonly RateSourceId[] = RATE_SOURCE_IDS;

/**
 * The stored `rates/{CODE}.json`, `null` when there is none, or a reason to refuse when it is not
 * valid JSON or does not match its schema (it is never silently replaced).
 */
function readStored(dataDir: string, code: string): Rate[] | null | string {
  const path = join(dataDir, "rates", `${code}.json`);
  if (!existsSync(path)) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return `stored rates/${code}.json is not valid JSON; inspect it before re-running`;
  }
  const parsed = RatesFile.safeParse(raw);
  if (!parsed.success) {
    return `stored rates/${code}.json does not match its schema (${parsed.error.issues[0]?.message ?? "invalid"}); inspect it before re-running`;
  }
  if (parsed.data[0]!.pair !== pairOf(code)) return `stored rates/${code}.json holds ${parsed.data[0]!.pair}; inspect it before re-running`;
  return parsed.data;
}

/**
 * The Upcoming Event calendar `data/calendar/events.json` (Story 4.1), validated with
 * `parseDataFile` (UpcomingCalendarFile); `null`, with one warning line through `log`, when the
 * file does not exist. Read only: the pipeline never writes this file. Throws, naming the file and
 * the bad entry, on invalid data.
 */
export function loadUpcomingCalendar(dataDir: string, log: (s: string) => void = () => {}): UpcomingCalendarFile | null {
  const path = join(dataDir, "calendar", "events.json");
  if (!existsSync(path)) {
    log("pipeline: warning: calendar/events.json missing");
    return null;
  }
  return parseDataFile("calendar/events.json", readFileSync(path, "utf8"), path) as UpcomingCalendarFile;
}

/**
 * The TCMB calendar for the Outlook end dates, or `[]` (end dates then count weekdays only and say
 * `calendarIncomplete`) with one warning when `calendar/tcmb.json` is missing or invalid.
 */
function outlookCalendar(dataDir: string, log: (s: string) => void): CalendarFile {
  try {
    return loadCalendar(dataDir, "tcmb.json");
  } catch (e) {
    log(`pipeline: warning: ${e instanceof Error ? e.message : String(e)}; Outlook end dates count weekdays only (calendarIncomplete).`);
    return [];
  }
}

/** A holiday calendar from `data/calendar/`, checked against its schema. */
function loadCalendar(dataDir: string, name: string): CalendarFile {
  const path = join(dataDir, "calendar", name);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    throw new Error(`cannot read the holiday calendar ${path}: ${e instanceof Error ? e.message : String(e)}`);
  }
  const parsed = CalendarFile.safeParse(raw);
  if (!parsed.success) throw new Error(`${path} does not match its schema: ${parsed.error.issues[0]?.message ?? "invalid"}`);
  return parsed.data;
}

/**
 * A reason to refuse when the new EVDS records of a pair would shrink the stored EVDS history
 * (start later or end earlier), else `null`. ECB records are ignored on both sides.
 */
function shorterThanStored(storedEvds: readonly Rate[], newEvds: readonly Rate[]): string | null {
  if (storedEvds.length === 0) return null;
  const first = storedEvds[0]!.date;
  const last = storedEvds[storedEvds.length - 1]!.date;
  const newFirst = newEvds[0]?.date ?? "";
  const newLast = newEvds[newEvds.length - 1]?.date ?? "";
  if (newFirst > first) return `EVDS history now starts ${newFirst}, later than the stored ${first}; refusing to drop history`;
  if (newLast < last) return `EVDS history now ends ${newLast}, earlier than the stored ${last}; refusing to drop history`;
  return null;
}

function reject(errors: readonly ValidationError[], error: (s: string) => void): number {
  for (const e of errors) error(`pipeline: rejected ${formatError(e)}`);
  error(`pipeline: ${errors.length} validation error(s); nothing written, data/ is unchanged.`);
  return 1;
}

function maxDate(pairs: Record<string, PairDates>, source: RateSourceId): string {
  return Object.values(pairs).reduce((m, p) => ((p[source] ?? "") > m ? p[source]! : m), "");
}

/** `, ECB records up to DATE in N pairs` when any pair has an ECB record, else "". */
function ecbSummary(pairs: Record<string, PairDates>): string {
  const n = Object.values(pairs).filter((p) => p.ECB !== undefined).length;
  return n > 0 ? `, ECB records up to ${maxDate(pairs, "ECB")} in ${n} pairs` : "";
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
    github: githubClient({ fetch: globalThis.fetch, token: process.env.GITHUB_TOKEN, repo: process.env.GITHUB_REPOSITORY }),
  });
}
