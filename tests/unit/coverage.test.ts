import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PERIODS, coverageReport, formatCoverageReport, inPeriod } from "../../src/lib/analytics/coverage";
import type { MatchableEvent } from "../../src/lib/analytics/largeMoves";

// Marker coverage report (Story 2.12): src/lib/analytics/coverage.ts and scripts/markers-check.ts.
const LIRA_WIDE: MatchableEvent = { id: "lira-wide-2018", rateDate: "2018-08-10", scope: "lira-wide" };
const EUR_ONLY: MatchableEvent = { id: "eur-only-2019", rateDate: "2019-03-08", scope: "pairs", pairs: ["EUR/TRY"] };
const LATE: MatchableEvent = { id: "late-2024", rateDate: "2024-03-21", scope: "lira-wide" };

const MOVES = [
  { pair: "USD/TRY", date: "2018-08-10", pctChange: 14.1234 },
  { pair: "USD/TRY", date: "2019-03-08", pctChange: -3.5 },
  { pair: "USD/TRY", date: "2023-06-23", pctChange: 2.6 },
  { pair: "EUR/TRY", date: "2019-03-08", pctChange: -3.25 },
];

describe("PERIODS", () => {
  it("are 2005–2017, 2018–2021 and 2022 with no upper bound, by calendar year", () => {
    expect(PERIODS.map((p) => p.label)).toEqual(["2005–2017", "2018–2021", "2022–today"]);
    expect(inPeriod("2017-12-31", PERIODS[0]!)).toBe(true);
    expect(inPeriod("2018-01-01", PERIODS[0]!)).toBe(false);
    expect(inPeriod("2018-01-01", PERIODS[1]!)).toBe(true);
    expect(inPeriod("2021-12-31", PERIODS[1]!)).toBe(true);
    expect(inPeriod("2099-01-01", PERIODS[2]!)).toBe(true);
  });
});

describe("coverageReport", () => {
  const report = coverageReport(MOVES, [LIRA_WIDE, EUR_ONLY, LATE]);

  it("keeps every move in the order given, with its explaining Event id or null", () => {
    expect(report.rows).toEqual([
      { pair: "USD/TRY", date: "2018-08-10", pctChange: 14.1234, explainingEvent: "lira-wide-2018" },
      { pair: "USD/TRY", date: "2019-03-08", pctChange: -3.5, explainingEvent: null },
      { pair: "USD/TRY", date: "2023-06-23", pctChange: 2.6, explainingEvent: null },
      { pair: "EUR/TRY", date: "2019-03-08", pctChange: -3.25, explainingEvent: "eur-only-2019" },
    ]);
  });

  it("counts published Events (by rateDate), moves and explained moves per period", () => {
    expect(report.periods.map(({ period, events, moves, explained }) => [period.label, events, moves, explained])).toEqual([
      ["2005–2017", 0, 0, 0],
      ["2018–2021", 2, 3, 2],
      ["2022–today", 1, 1, 0],
    ]);
  });

  it("is all zeros with no moves and no Events", () => {
    const empty = coverageReport([], []);
    expect(empty.rows).toEqual([]);
    expect(empty.periods.every((p) => p.events === 0 && p.moves === 0 && p.explained === 0)).toBe(true);
  });
});

describe("formatCoverageReport", () => {
  it("prints one plain line per move and one per period", () => {
    expect(formatCoverageReport(coverageReport(MOVES, [LIRA_WIDE, EUR_ONLY, LATE]))).toEqual([
      "Large Moves:",
      "  USD/TRY 2018-08-10 +14.12%: Event lira-wide-2018",
      "  USD/TRY 2019-03-08 -3.50%: no Event",
      "  USD/TRY 2023-06-23 +2.60%: no Event",
      "  EUR/TRY 2019-03-08 -3.25%: Event eur-only-2019",
      "By period (published Events / Large Moves / explained):",
      "  2005–2017: 0 published Events, 0 Large Moves, 0 explained",
      "  2018–2021: 2 published Events, 3 Large Moves, 2 explained",
      "  2022–today: 1 published Events, 1 Large Moves, 0 explained",
    ]);
  });

  it("has no colour codes", () => {
    const text = formatCoverageReport(coverageReport(MOVES, [LIRA_WIDE])).join("\n");
    expect(text).not.toMatch(/\u001b/);
  });

  it("prints only the period lines when there are no moves", () => {
    expect(formatCoverageReport(coverageReport([], []))).toEqual([
      "By period (published Events / Large Moves / explained):",
      "  2005–2017: 0 published Events, 0 Large Moves, 0 explained",
      "  2018–2021: 0 published Events, 0 Large Moves, 0 explained",
      "  2022–today: 0 published Events, 0 Large Moves, 0 explained",
    ]);
  });
});

describe("markers-check script", () => {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const fixtures = join(root, "tests", "fixtures", "marker-coverage");
  const run = (data: string, events = "events") =>
    spawnSync(process.execPath, [join(root, "scripts", "markers-check.ts")], {
      cwd: root,
      env: { ...process.env, LL_DATA_DIR: data, EVENTS_DIR: join(fixtures, events) },
      encoding: "utf8",
    });

  it("prints every move and the period counts, exit 0 with unexplained moves", () => {
    const res = run(join(fixtures, "data"));
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain("USD/TRY 2018-08-10 +14.12%: Event lira-wide-2018");
    expect(res.stdout).toContain("USD/TRY 2019-03-08 -3.50%: no Event");
    expect(res.stdout).toContain("EUR/TRY 2019-03-08 -3.25%: Event eur-only-2019");
    expect(res.stdout).toContain("2005–2017: 0 published Events, 0 Large Moves, 0 explained");
    expect(res.stdout).toContain("2018–2021: 2 published Events, 3 Large Moves, 2 explained");
    expect(res.stdout).not.toMatch(/no Large Moves yet/);
  });

  it("prints a note and the Event counts when there is no large-moves file, exit 0", () => {
    const empty = mkdtempSync(join(tmpdir(), "markers-check-"));
    try {
      const res = run(empty);
      expect(res.status, res.stderr).toBe(0);
      expect(res.stdout).toMatch(/no Large Moves yet/);
      expect(res.stdout).toContain("2018–2021: 2 published Events, 0 Large Moves, 0 explained");
      expect(res.stdout).toContain("2022–today: 0 published Events, 0 Large Moves, 0 explained");
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });

  it("names an invalid large-moves file and exits 1", () => {
    const res = run(join(fixtures, "bad-data"));
    expect(res.status).toBe(1);
    expect(res.stderr).toContain(join(fixtures, "bad-data", "derived", "large-moves.json"));
  });

  it("warns about an Event it cannot read and still reports the valid one, exit 0", () => {
    const res = run(join(fixtures, "data"), "events-invalid");
    expect(res.status, res.stderr).toBe(0);
    expect(res.stderr).toContain("markers:check: warning: bad-meta/meta.yaml");
    expect(res.stdout).toContain("USD/TRY 2018-08-10 +14.12%: Event good");
    expect(res.stdout).toContain("2018–2021: 1 published Events, 3 Large Moves, 1 explained");
  });
});
