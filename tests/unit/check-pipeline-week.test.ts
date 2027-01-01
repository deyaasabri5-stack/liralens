import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  BOT_AUTHOR,
  daysArg,
  formatReport,
  istanbulParts,
  lastPublishingDays,
  parseGitLog,
  pipelineWeekReport,
  rateSourcesFrom,
  refreshDateOf,
  type DataCommit,
} from "../../scripts/check-pipeline-week.ts";

// Story 8.11: the by-hand 5-working-day pipeline check (NFR-2, AD-12). Pure functions on synthetic
// commits and Rates; the CLI is run only against a temporary data dir (no network).

const CLI = fileURLToPath(new URL("../../scripts/check-pipeline-week.ts", import.meta.url));

/** 2026 has 2026-10-29 (Thursday) as a TCMB holiday; 2027 has 2027-01-01. */
const CALENDAR = [
  { source: "TCMB_EVDS", year: 2026, holidays: ["2026-10-28", "2026-10-29", "2026-12-25"] },
  { source: "TCMB_EVDS", year: 2027, holidays: ["2027-01-01"] },
  { source: "ECB", year: 2026, holidays: ["2026-10-30"] },
];

/** Wednesday 9 Dec 2026, 20:00 Istanbul (after the deadline). */
const WED_EVENING = new Date("2026-12-09T20:00:00+03:00");

const commit = (date: string, at: string, author = BOT_AUTHOR, sha = `${date.replaceAll("-", "")}abcdef`): DataCommit => ({
  sha,
  committedAt: at,
  author,
  subject: `data: rates refresh ${date}`,
});

const onTimeWeek = (days: readonly string[]) => days.map((d) => commit(d, `${d}T16:09:12+03:00`));
const evds = (days: readonly string[]) => new Map(days.map((d) => [d, "TCMB_EVDS"]));

describe("lastPublishingDays()", () => {
  it("counts today only after 17:30 Istanbul and skips weekends", () => {
    expect(lastPublishingDays(CALENDAR, WED_EVENING, 5)).toEqual(["2026-12-09", "2026-12-08", "2026-12-07", "2026-12-04", "2026-12-03"]);
    expect(lastPublishingDays(CALENDAR, new Date("2026-12-09T17:29:00+03:00"), 2)).toEqual(["2026-12-08", "2026-12-07"]);
    expect(lastPublishingDays(CALENDAR, new Date("2026-12-09T17:30:00+03:00"), 1)).toEqual(["2026-12-09"]);
    // 14:30 UTC is 17:30 Istanbul.
    expect(lastPublishingDays(CALENDAR, new Date("2026-12-09T14:30:00Z"), 1)).toEqual(["2026-12-09"]);
  });

  it("skips TCMB holidays (not ECB ones) and crosses the year boundary", () => {
    expect(lastPublishingDays(CALENDAR, new Date("2026-11-02T20:00:00+03:00"), 3)).toEqual(["2026-11-02", "2026-10-30", "2026-10-27"]);
    expect(lastPublishingDays(CALENDAR, new Date("2027-01-04T20:00:00+03:00"), 4)).toEqual(["2027-01-04", "2026-12-31", "2026-12-30", "2026-12-29"]);
  });

  it("throws when a year has no TCMB calendar entry, and on a bad count", () => {
    expect(() => lastPublishingDays(CALENDAR, new Date("2028-01-05T20:00:00+03:00"), 1)).toThrow(/No TCMB_EVDS holiday calendar entry for 2028/);
    expect(() => lastPublishingDays(CALENDAR, WED_EVENING, 0)).toThrow(/1 to 30/);
    expect(() => lastPublishingDays(CALENDAR, WED_EVENING, 31)).toThrow(/1 to 30/);
  });
});

describe("pipelineWeekReport()", () => {
  const days = ["2026-12-09", "2026-12-08", "2026-12-07", "2026-12-04", "2026-12-03"];

  it("passes when each day has a TCMB EVDS Rate and a bot refresh commit by 17:30", () => {
    const report = pipelineWeekReport({ commits: onTimeWeek(days), calendar: CALENDAR, rateSources: evds(days), now: WED_EVENING });
    expect(report.problems).toEqual([]);
    expect(report.days.map((d) => [d.date, d.rateSource, d.commit?.istanbulTime, d.commit?.sha])).toEqual(
      days.map((d) => [d, "TCMB_EVDS", "16:09", d.replaceAll("-", "").slice(0, 7)]),
    );
  });

  it("accepts a commit at exactly 17:30 and flags one a minute later", () => {
    const commits = [...onTimeWeek(days.slice(1)), commit("2026-12-09", "2026-12-09T14:30:00Z")];
    expect(pipelineWeekReport({ commits, calendar: CALENDAR, rateSources: evds(days), now: WED_EVENING }).problems).toEqual([]);
    const late = [...onTimeWeek(days.slice(1)), commit("2026-12-09", "2026-12-09T17:31:05+03:00")];
    expect(pipelineWeekReport({ commits: late, calendar: CALENDAR, rateSources: evds(days), now: WED_EVENING }).problems).toEqual([
      "2026-12-09: refresh commit 2026120 landed at 17:31 Istanbul, after the 17:30 deadline (NFR-2: live within 2 hours of 15:30)",
    ]);
  });

  it("names a missing Rate, an ECB-only Rate, a missing commit and a hand commit", () => {
    const rateSources = evds(days);
    rateSources.delete("2026-12-08");
    rateSources.set("2026-12-07", "ECB");
    const commits = onTimeWeek(days).filter((c) => !c.subject.endsWith("2026-12-04"));
    commits[commits.length - 1] = commit("2026-12-03", "2026-12-03T16:20:00+03:00", "someone");
    const report = pipelineWeekReport({ commits, calendar: CALENDAR, rateSources, now: WED_EVENING });
    expect(report.problems).toEqual([
      "2026-12-08: no USD/TRY Rate for this day in data/rates/USD.json",
      "2026-12-07: the USD/TRY Rate comes from ECB (the backup), not TCMB EVDS",
      '2026-12-04: no "data: rates refresh 2026-12-04" commit on this branch (check Actions → Data refresh for that day)',
      '2026-12-03: refresh commit 2026120 was made by "someone", not github-actions[bot]',
    ]);
  });

  it("uses the earliest of several commits for a day and shows a next-day commit with its date", () => {
    const commits = [
      ...onTimeWeek(days.slice(1)),
      commit("2026-12-09", "2026-12-10T09:00:00+03:00", BOT_AUTHOR, "bbbbbbbbb"),
      commit("2026-12-09", "2026-12-09T18:40:00+03:00", BOT_AUTHOR, "aaaaaaaaa"),
    ];
    const report = pipelineWeekReport({ commits, calendar: CALENDAR, rateSources: evds(days), now: WED_EVENING });
    expect(report.days[0]?.commit).toEqual({ sha: "aaaaaaa", istanbulTime: "18:40", author: BOT_AUTHOR });
    const nextDay = pipelineWeekReport({ commits: [...onTimeWeek(days.slice(1)), commit("2026-12-09", "2026-12-10T09:00:00+03:00")], calendar: CALENDAR, rateSources: evds(days), now: WED_EVENING });
    expect(nextDay.days[0]?.commit?.istanbulTime).toBe("2026-12-10 09:00");
    expect(nextDay.problems).toHaveLength(1);
  });

  it("ignores other data commits (e.g. a hand backfill) for the day match", () => {
    const commits = [...onTimeWeek(days), { sha: "c0ffee0", committedAt: "2026-12-09T10:00:00+03:00", author: "x", subject: "data: first EVDS backfill" }];
    expect(pipelineWeekReport({ commits, calendar: CALENDAR, rateSources: evds(days), now: WED_EVENING }).problems).toEqual([]);
  });

  it("formats one row per day and a reminder about deploy times", () => {
    const report = pipelineWeekReport({ commits: onTimeWeek(days.slice(1)), calendar: CALENDAR, rateSources: evds(days), now: WED_EVENING });
    const lines = formatReport(report);
    expect(lines).toHaveLength(days.length + 2);
    expect(lines[1]).toMatch(/^2026-12-09 {2}TCMB_EVDS {3}none +PROBLEM$/);
    expect(lines[2]).toMatch(/^2026-12-08 {2}TCMB_EVDS {3}2026120 16:09 github-actions\[bot\] +ok$/);
    expect(lines.at(-1)).toContain("Actions → Data refresh");
  });
});

describe("helpers", () => {
  it("istanbulParts() is UTC+3", () => {
    expect(istanbulParts(new Date("2026-12-31T21:30:00Z"))).toEqual({ date: "2027-01-01", time: "00:30" });
    expect(() => istanbulParts(new Date("nope"))).toThrow();
  });

  it("refreshDateOf() reads only the data-refresh.yml message", () => {
    expect(refreshDateOf("data: rates refresh 2026-12-09")).toBe("2026-12-09");
    expect(refreshDateOf("data: rates refresh 2026-12-09 (manual)")).toBeNull();
    expect(refreshDateOf("feat: data: rates refresh 2026-12-09")).toBeNull();
  });

  it("parseGitLog() splits the unit-separator format, keeping separators in subjects", () => {
    const out = `abc123\x1f2026-12-09T16:09:12+03:00\x1fgithub-actions[bot]\x1fdata: rates refresh 2026-12-09\n\ndef\x1f2026-12-08T16:00:00+03:00\x1fa\x1fx\x1fy\n`;
    expect(parseGitLog(out)).toEqual([
      { sha: "abc123", committedAt: "2026-12-09T16:09:12+03:00", author: "github-actions[bot]", subject: "data: rates refresh 2026-12-09" },
      { sha: "def", committedAt: "2026-12-08T16:00:00+03:00", author: "a", subject: "x\x1fy" },
    ]);
  });

  it("rateSourcesFrom() maps Rate Dates to sources and rejects a non-array", () => {
    const map = rateSourcesFrom([
      { pair: "USD/TRY", date: "2026-12-08", value: 1, source: "TCMB_EVDS" },
      { pair: "USD/TRY", date: "2026-12-09", value: 1, source: "ECB" },
      { date: "bad", source: "TCMB_EVDS" },
    ]);
    expect([...map]).toEqual([
      ["2026-12-08", "TCMB_EVDS"],
      ["2026-12-09", "ECB"],
    ]);
    expect(() => rateSourcesFrom({})).toThrow(/not an array/);
  });

  it("daysArg() defaults to 5 and validates --days", () => {
    expect(daysArg([])).toBe(5);
    expect(daysArg(["--days", "10"])).toBe(10);
    expect(() => daysArg(["--days", "0"])).toThrow(/1 to 30/);
    expect(() => daysArg(["--days"])).toThrow(/1 to 30/);
  });
});

describe("CLI", () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it("exits 1 with a clear message while data/rates/USD.json is missing (before the backfill)", () => {
    dir = mkdtempSync(join(tmpdir(), "pipeline-week-"));
    mkdirSync(join(dir, "calendar"), { recursive: true });
    writeFileSync(join(dir, "calendar", "tcmb.json"), JSON.stringify(CALENDAR));
    const run = spawnSync(process.execPath, [CLI], { cwd: tmpdir(), encoding: "utf8", env: { ...process.env, LL_DATA_DIR: dir } });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("USD.json is missing: the EVDS backfill has not run yet");
  });

  it("exits 1 listing the days with no refresh commit when the repository has none", () => {
    dir = mkdtempSync(join(tmpdir(), "pipeline-week-"));
    mkdirSync(join(dir, "calendar"), { recursive: true });
    mkdirSync(join(dir, "rates"), { recursive: true });
    const year = new Date().getUTCFullYear();
    const cal = [year - 1, year, year + 1].map((y) => ({ source: "TCMB_EVDS", year: y, holidays: [] }));
    writeFileSync(join(dir, "calendar", "tcmb.json"), JSON.stringify(cal));
    writeFileSync(join(dir, "rates", "USD.json"), JSON.stringify([{ pair: "USD/TRY", date: "2005-01-03", value: 1.35, source: "TCMB_EVDS" }]));
    // An empty repository of its own: the real one gains a refresh commit every publishing day.
    spawnSync("git", ["init", "-q", dir]);
    const git = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "init"], {
      cwd: dir,
      encoding: "utf8",
    });
    expect(git.status, git.stderr).toBe(0);
    const env = { ...process.env, LL_DATA_DIR: dir, GIT_DIR: join(dir, ".git") };
    const run = spawnSync(process.execPath, [CLI, "--days", "2"], { cwd: tmpdir(), encoding: "utf8", env });
    expect(run.status).toBe(1);
    expect(run.stdout).toContain("Deploy times are not in git");
    expect(run.stderr).toContain("4 problem(s) in the last 2 publishing days");
    expect(run.stderr).toContain("no USD/TRY Rate for this day");
  });
});
