#!/usr/bin/env node
// The 5-working-day pipeline check (Story 8.11, NFR-2, AD-12), run by hand as
// `npm run check:pipeline-week` on an up-to-date `main` (run `git pull` first). It is NOT part of
// lint, build, test, e2e, CI, data refresh or deploy: it reads the local git history and data/, and
// reaches no network.
//
// For each of the last N TCMB publishing days (default 5; weekdays that are not holidays in
// data/calendar/tcmb.json; today counts only after the 17:30 deadline), it reports:
//   - whether data/rates/USD.json holds a USD/TRY Rate for that day, and from which source (an ECB
//     backup Rate is reported, since NFR-2 is about the TCMB rate);
//   - the first `data: rates refresh <day>` commit touching data/ (the message data-refresh.yml
//     writes), its author and its commit time in Istanbul;
//   - whether that commit landed by 17:30 Istanbul: TCMB publishes at 15:30 and NFR-2 wants the new
//     Rate live within 2 hours. The deploy that follows the commit is not in git: open
//     Actions → Data refresh for that day and check the `deploy` job ended by 17:30 too.
// Prints one row per day and exits 1 when any day has a problem (no Rate, only an ECB Rate, no
// refresh commit, a late commit or one not made by the bot).
//
// Options: `--days N` (1..30). LL_DATA_DIR overrides the data directory.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The repository root, resolved from this file. */
export const ROOT = fileURLToPath(new URL("..", import.meta.url));
/** data/, resolved from this file (not the working directory). */
export const DEFAULT_DATA_DIR = join(ROOT, "data");

/** TCMB publishes its indicative rates at 15:30 Istanbul (research, pipeline/README.md). */
export const TCMB_PUBLISH_TIME = "15:30";
/** NFR-2: a new Rate is live within 2 hours of TCMB publishing, so by 17:30 Istanbul. */
export const DEADLINE_TIME = "17:30";
/** The bot that commits the daily refresh (data-refresh.yml). */
export const BOT_AUTHOR = "github-actions[bot]";
/** Türkiye is UTC+3 all year (no DST since 2016), as data-refresh.yml also assumes. */
const ISTANBUL_OFFSET = "+03:00";
const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** One commit from `git log` (only commits touching data/ are passed in). */
export interface DataCommit {
  readonly sha: string;
  /** Committer date, ISO 8601 with offset (git's `%cI`). */
  readonly committedAt: string;
  readonly author: string;
  readonly subject: string;
}

/** One `data/calendar/tcmb.json` entry. */
export interface CalendarEntry {
  readonly source: string;
  readonly year: number;
  readonly holidays: readonly string[];
}

/** One day's row. `problems` is empty when the day is fine. */
export interface DayRow {
  readonly date: string;
  /** The Rate's source in data/rates/USD.json for this date, or null when there is none. */
  readonly rateSource: string | null;
  /** The first refresh commit for this date, or null. */
  readonly commit: { readonly sha: string; readonly istanbulTime: string; readonly author: string } | null;
  readonly problems: readonly string[];
}

export interface PipelineWeekReport {
  readonly days: readonly DayRow[];
  /** Every problem, prefixed with its date. */
  readonly problems: readonly string[];
}

/** `YYYY-MM-DD` and `HH:MM` in Istanbul for an instant. */
export function istanbulParts(instant: Date): { date: string; time: string } {
  if (Number.isNaN(instant.getTime())) throw new Error("Invalid date");
  const shifted = new Date(instant.getTime() + 3 * 60 * 60 * 1000).toISOString();
  return { date: shifted.slice(0, 10), time: shifted.slice(11, 16) };
}

/** The NFR-2 deadline (17:30 Istanbul) of a publishing day, as epoch ms. */
const deadlineOf = (day: string): number => Date.parse(`${day}T${DEADLINE_TIME}:00${ISTANBUL_OFFSET}`);
const utcNoon = (iso: string): number => Date.parse(`${iso}T12:00:00Z`);
const isoOf = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/**
 * The last `count` TCMB publishing days up to `now`, newest first: weekdays that are not holidays in
 * the TCMB_EVDS entries of `calendar`. Today counts only once its 17:30 deadline has passed. Throws
 * when a year it walks through has no TCMB_EVDS calendar entry.
 */
export function lastPublishingDays(calendar: readonly CalendarEntry[], now: Date, count: number): string[] {
  if (!Number.isInteger(count) || count < 1 || count > 30) throw new Error(`days must be a whole number from 1 to 30, got ${count}`);
  const entries = calendar.filter((e) => e.source === "TCMB_EVDS");
  const holidays = new Set(entries.flatMap((e) => e.holidays));
  const years = new Set(entries.map((e) => e.year));
  const { date: today, time } = istanbulParts(now);
  const days: string[] = [];
  let t = utcNoon(today);
  if (time < DEADLINE_TIME) t -= DAY_MS;
  for (let guard = 0; days.length < count && guard < 400; guard += 1, t -= DAY_MS) {
    const iso = isoOf(t);
    if (!years.has(Number(iso.slice(0, 4)))) {
      throw new Error(`No TCMB_EVDS holiday calendar entry for ${iso.slice(0, 4)}; add it to data/calendar/tcmb.json`);
    }
    const weekday = new Date(t).getUTCDay();
    if (weekday === 0 || weekday === 6 || holidays.has(iso)) continue;
    days.push(iso);
  }
  return days;
}

/** The refresh date in a commit subject `data: rates refresh YYYY-MM-DD`, or null. */
export function refreshDateOf(subject: string): string | null {
  const m = /^data: rates refresh (\d{4}-\d{2}-\d{2})$/.exec(subject.trim());
  return m ? (m[1] ?? null) : null;
}

/**
 * The report for the last `count` publishing days. `rateSources` maps each USD/TRY Rate Date in
 * data/rates/USD.json to its source (`TCMB_EVDS` or `ECB`).
 */
export function pipelineWeekReport(input: {
  readonly commits: readonly DataCommit[];
  readonly calendar: readonly CalendarEntry[];
  readonly rateSources: ReadonlyMap<string, string>;
  readonly now: Date;
  readonly count?: number;
}): PipelineWeekReport {
  const { commits, calendar, rateSources, now, count = 5 } = input;
  const days = lastPublishingDays(calendar, now, count).map((date): DayRow => {
    const problems: string[] = [];
    const rateSource = rateSources.get(date) ?? null;
    if (rateSource === null) problems.push("no USD/TRY Rate for this day in data/rates/USD.json");
    else if (rateSource !== "TCMB_EVDS") problems.push(`the USD/TRY Rate comes from ${rateSource} (the backup), not TCMB EVDS`);
    const matching = commits
      .filter((c) => refreshDateOf(c.subject) === date)
      .map((c) => ({ c, at: Date.parse(c.committedAt) }))
      .filter(({ at }) => !Number.isNaN(at))
      .sort((a, b) => a.at - b.at);
    const first = matching[0];
    let commit: DayRow["commit"] = null;
    if (first === undefined) {
      problems.push(`no "data: rates refresh ${date}" commit on this branch (check Actions → Data refresh for that day)`);
    } else {
      const local = istanbulParts(new Date(first.at));
      commit = { sha: first.c.sha.slice(0, 7), istanbulTime: local.date === date ? local.time : `${local.date} ${local.time}`, author: first.c.author };
      if (first.at > deadlineOf(date)) {
        problems.push(`refresh commit ${commit.sha} landed at ${commit.istanbulTime} Istanbul, after the ${DEADLINE_TIME} deadline (NFR-2: live within 2 hours of ${TCMB_PUBLISH_TIME})`);
      }
      if (first.c.author !== BOT_AUTHOR) problems.push(`refresh commit ${commit.sha} was made by "${first.c.author}", not ${BOT_AUTHOR}`);
    }
    return { date, rateSource, commit, problems };
  });
  return { days, problems: days.flatMap((d) => d.problems.map((p) => `${d.date}: ${p}`)) };
}

/** The report as printable lines: a header, one row per day (newest first), then a reminder. */
export function formatReport(report: PipelineWeekReport): string[] {
  const lines = ["date        rate        refresh commit (Istanbul time, author)          result"];
  for (const d of report.days) {
    const rate = (d.rateSource ?? "none").padEnd(10);
    const commit = (d.commit ? `${d.commit.sha} ${d.commit.istanbulTime} ${d.commit.author}` : "none").padEnd(46);
    lines.push(`${d.date}  ${rate}  ${commit}  ${d.problems.length === 0 ? "ok" : "PROBLEM"}`);
  }
  lines.push(
    `Deploy times are not in git: for each day, open Actions → Data refresh and check the deploy job finished by ${DEADLINE_TIME} Istanbul, then that https://<domain>/data/latest.json shows that day's Rate Date.`,
  );
  return lines;
}

/** Parses `git log --format=%H%x1f%cI%x1f%an%x1f%s` output. */
export function parseGitLog(output: string): DataCommit[] {
  return output
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const [sha = "", committedAt = "", author = "", ...rest] = line.split("\x1f");
      return { sha, committedAt, author, subject: rest.join("\x1f") };
    });
}

/** USD/TRY Rate Date → source, from the contents of data/rates/USD.json. */
export function rateSourcesFrom(json: unknown): Map<string, string> {
  const map = new Map<string, string>();
  if (!Array.isArray(json)) throw new Error("data/rates/USD.json is not an array of Rates");
  for (const r of json as { date?: unknown; source?: unknown }[]) {
    if (typeof r?.date === "string" && ISO_DATE.test(r.date) && typeof r.source === "string") map.set(r.date, r.source);
  }
  return map;
}

/** The `--days` value from argv (default 5). */
export function daysArg(argv: readonly string[]): number {
  const i = argv.indexOf("--days");
  if (i === -1) return 5;
  const n = Number(argv[i + 1]);
  if (!Number.isInteger(n) || n < 1 || n > 30) throw new Error(`--days must be a whole number from 1 to 30, got ${JSON.stringify(argv[i + 1] ?? "")}`);
  return n;
}

const isMain = (() => {
  try {
    return realpathSync(process.argv[1] ?? "") === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  try {
    const dataDir = process.env.LL_DATA_DIR || DEFAULT_DATA_DIR;
    const count = daysArg(process.argv.slice(2));
    const ratesFile = join(dataDir, "rates", "USD.json");
    if (!existsSync(ratesFile)) {
      console.error(`check-pipeline-week: ${ratesFile} is missing: the EVDS backfill has not run yet (docs/launch/go-live.md)`);
      process.exit(1);
    }
    const calendar = JSON.parse(readFileSync(join(dataDir, "calendar", "tcmb.json"), "utf8")) as CalendarEntry[];
    const rateSources = rateSourcesFrom(JSON.parse(readFileSync(ratesFile, "utf8")));
    const log = execFileSync("git", ["log", "--since=45 days ago", "--format=%H%x1f%cI%x1f%an%x1f%s", "--", "data/"], { cwd: ROOT, encoding: "utf8" });
    const report = pipelineWeekReport({ commits: parseGitLog(log), calendar, rateSources, now: new Date(), count });
    for (const line of formatReport(report)) console.log(line);
    if (report.problems.length > 0) {
      console.error(`check-pipeline-week: ${report.problems.length} problem(s) in the last ${count} publishing days:`);
      for (const p of report.problems) console.error(`  - ${p}`);
      process.exit(1);
    }
    console.log(`check-pipeline-week: ok (${count} publishing days, each with a TCMB EVDS Rate committed by ${DEADLINE_TIME} Istanbul)`);
  } catch (e) {
    console.error(`check-pipeline-week: ${(e as Error).message}`);
    process.exit(1);
  }
}
