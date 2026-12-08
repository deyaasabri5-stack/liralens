import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SURVEY_USD_TRY, type SurveySeriesConfig } from "../../pipeline/config";
import { SURVEY_USD_TRY_STATISTIC } from "../../src/lib/data/constants";
import { fetchSurveySeries } from "../../pipeline/fetch-survey";
import { dataUrl, dateChunks } from "../../pipeline/evds";
import { runPipeline, type PipelineDeps } from "../../pipeline/run";
import { parseDataFile } from "../../src/lib/data/load";
import { SeriesFile } from "../../src/lib/data/schemas";
import { dataDirWithCalendars, fixtureFetch, snapshot } from "./pipeline-helpers";

// Story 5.7: the survey fetcher and pipeline step 7b. Every rate series verified (as in
// pipeline-run.test.ts); the survey config is injected through PipelineDeps.survey.
vi.mock("../../src/lib/currencies.ts", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../../src/lib/currencies.ts")>();
  return {
    ...orig,
    assertVerifiedSeries: (code: string) => {
      const series = orig.byCode(code)?.evdsSeries;
      if (!series) throw new Error(`${code} has no EVDS series`);
      return { ...series, verified: true };
    },
  };
});

const KEY = "TESTKEY123";
const ENV = { EVDS_KEY: KEY };
/** Fri 2026-11-27 18:00 Istanbul: no missed EVDS days, no ECB request. */
const NOW = "2026-11-27T15:00:00.000Z";
/** The enabled config, with the fixture's clearly fake series code. */
const ENABLED: SurveySeriesConfig = { code: "TP.TEST.SURVEY", verified: true, statistic: "median", unit: "TRY", target: "year-end" };
const SURVEY = "series/survey-usd-try.json";
const SURVEY_FIELD = "TP_TEST_SURVEY";

let out: string[];
beforeEach(() => {
  out = [];
});

function deps(dataDir: string, f: typeof fetch, survey?: SurveySeriesConfig): PipelineDeps {
  return { fetch: f, now: () => new Date(NOW), dataDir, log: (s) => out.push(s), error: (s) => out.push(s), markerAlertsFrom: null, survey };
}

/** A fake fetch serving the fixtures, with the survey series answered by `survey` (status or body). */
function surveyFetch(survey: (body: { items: Record<string, unknown>[] }) => unknown = (b) => b) {
  return fixtureFetch((series, body) => (series === "TP.TEST.SURVEY" ? survey(body) : body));
}

const readSurvey = (dir: string) => SeriesFile.parse(parseDataFile(SURVEY, readFileSync(join(dir, ...SURVEY.split("/")), "utf8")));

/** A stored survey file (the last good one). */
const STORED = `${JSON.stringify(
  [
    {
      series: "survey-usd-try",
      date: "2026-08-01",
      value: 40.1,
      unit: "TRY",
      source: "TCMB_SURVEY",
      sourceLabel: "TCMB Survey of Market Participants",
      surveyDate: "2026-08-01",
      targetDate: "2026-12-31",
    },
  ],
  null,
  2,
)}\n`;
const withStoredSurvey = () => {
  const dir = dataDirWithCalendars();
  mkdirSync(join(dir, "series"));
  writeFileSync(join(dir, SURVEY), STORED);
  return dir;
};

describe("SURVEY_USD_TRY (shipped config)", () => {
  it("is on: TP.BEK.S05.B.M (median, live-verified 2026-12-08, user decision 2026-12-08), TRY at year-end", () => {
    expect(SURVEY_USD_TRY).toEqual({ code: "TP.BEK.S05.B.M", verified: true, statistic: "median", unit: "TRY", target: "year-end" });
    expect(SURVEY_USD_TRY.statistic).toBe(SURVEY_USD_TRY_STATISTIC);
  });
});

describe("fetchSurveySeries", () => {
  const today = "2026-11-27";

  it("refuses to fetch an unconfirmed series", async () => {
    const f = fixtureFetch();
    await expect(fetchSurveySeries({ ...SURVEY_USD_TRY, verified: false }, { fetch: f.fetch, key: KEY, today })).rejects.toThrow(/not confirmed/);
    await expect(fetchSurveySeries({ ...ENABLED, verified: false }, { fetch: f.fetch, key: KEY, today })).rejects.toThrow(/not confirmed/);
    expect(f.calls).toHaveLength(0);
  });

  it("maps each item with a value to a survey Observation (key only in the header)", async () => {
    const f = surveyFetch();
    const result = await fetchSurveySeries(ENABLED, { fetch: f.fetch, key: KEY, today });
    expect(result).toEqual({
      status: "ok",
      observations: [
        { series: "survey-usd-try", date: "2026-08-01", value: 41.2, unit: "TRY", source: "TCMB_SURVEY", sourceLabel: "TCMB Survey of Market Participants", surveyDate: "2026-08-01", targetDate: "2026-12-31" },
        { series: "survey-usd-try", date: "2026-11-01", value: 42.5, unit: "TRY", source: "TCMB_SURVEY", sourceLabel: "TCMB Survey of Market Participants", surveyDate: "2026-11-01", targetDate: "2026-12-31" },
      ],
    });
    // Asked in ranges under the EVDS 1000-row cap, 2005-01-01 to today.
    expect(f.calls.map((c) => c.url)).toEqual(dateChunks("2005-01-01", today).map(([a, b]) => dataUrl("TP.TEST.SURVEY", a, b)));
    expect(f.calls[0]!.url).toContain("series=TP.TEST.SURVEY&startDate=01-01-2005&");
    expect(f.calls.at(-1)!.url).toContain("endDate=27-11-2026");
    for (const c of f.calls) {
      expect(c.url).not.toContain(KEY);
      expect(c.headers).toEqual({ key: KEY });
    }
    if (result.status === "ok") expect(SeriesFile.safeParse(result.observations).success).toBe(true);
  });

  it("is unavailable on a 5xx, a network error, no items, a truncated body or no values", async () => {
    const at = (fn: typeof fetch) => fetchSurveySeries(ENABLED, { fetch: fn, key: KEY, today });
    expect(await at((async () => new Response("down", { status: 503 })) as typeof fetch)).toMatchObject({ status: "unavailable", reason: /HTTP 503/ });
    expect(await at((async () => { throw new Error("socket hang up"); }) as typeof fetch)).toMatchObject({ status: "unavailable", reason: /socket hang up/ });
    expect(await at(surveyFetch(() => ({})).fetch)).toMatchObject({ status: "unavailable", reason: /no items array/ });
    expect(await at(surveyFetch((b) => ({ ...b, totalCount: 99 })).fetch)).toMatchObject({ status: "unavailable", reason: /truncated/ });
    expect(await at(surveyFetch(() => ({ items: [{ Tarih: "2026-11", [SURVEY_FIELD]: null }] })).fetch)).toMatchObject({
      status: "unavailable",
      reason: /no values/,
    });
  });

  it("throws on a 4xx, as fetchEvdsSeries does", async () => {
    const f = (async () => new Response("bad key", { status: 403 })) as typeof fetch;
    await expect(fetchSurveySeries(ENABLED, { fetch: f, key: KEY, today })).rejects.toThrow(/survey TP\.TEST\.SURVEY: HTTP 403/);
  });
});

describe("runPipeline: the survey step (7b)", () => {
  it("disabled (verified: false): one log line, no survey request, the stored survey file untouched, result unchanged", async () => {
    const dir = withStoredSurvey();
    const f = surveyFetch();
    expect(await runPipeline(ENV, deps(dir, f.fetch, { ...SURVEY_USD_TRY, verified: false }))).toBe(0);
    expect(out.filter((l) => l.includes("survey"))).toEqual(["pipeline: survey step disabled: series not confirmed"]);
    expect(f.calls.some((c) => /TEST\.SURVEY|BEK/.test(c.url))).toBe(false);
    expect(readFileSync(join(dir, SURVEY), "utf8")).toBe(STORED);
  });

  it("the shipped config reads the recorded TP.BEK.S05.B.M answer: monthly rows dated on the month's first day", async () => {
    const f = fixtureFetch();
    const res = await fetchSurveySeries(SURVEY_USD_TRY, { fetch: f.fetch, key: KEY, today: "2026-11-27" });
    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;
    expect(res.observations.map((o) => [o.date, o.surveyDate, o.value, o.targetDate])).toEqual([
      ["2026-08-01", "2026-08-01", 51.7, "2026-12-31"],
      ["2026-09-01", "2026-09-01", 51.5, "2026-12-31"],
      ["2026-10-01", "2026-10-01", 51.5, "2026-12-31"],
      ["2026-11-01", "2026-11-01", 51.59, "2026-12-31"],
    ]);
    expect(SeriesFile.safeParse(res.observations).success).toBe(true);
  });

  it("verified but no code: the same disabled line, no survey request, exit 0", async () => {
    const dir = withStoredSurvey();
    const f = surveyFetch();
    expect(await runPipeline(ENV, deps(dir, f.fetch, { ...ENABLED, code: null }))).toBe(0);
    expect(out.filter((l) => l.includes("survey"))).toEqual(["pipeline: survey step disabled: series not confirmed"]);
    expect(f.calls.some((c) => c.url.includes("TEST.SURVEY"))).toBe(false);
    expect(readFileSync(join(dir, SURVEY), "utf8")).toBe(STORED);
  });

  it("enabled and ok: writes series/survey-usd-try.json with the rates", async () => {
    const dir = dataDirWithCalendars();
    expect(await runPipeline(ENV, deps(dir, surveyFetch().fetch, ENABLED))).toBe(0);
    expect(readSurvey(dir).map((o) => [o.date, o.value, o.targetDate])).toEqual([
      ["2026-08-01", 41.2, "2026-12-31"],
      ["2026-11-01", 42.5, "2026-12-31"],
    ]);
    expect(readFileSync(join(dir, "rates", "USD.json"), "utf8")).toContain("USD/TRY");
  });

  it("enabled, EVDS survey down: the stored survey file is kept, the rates written, exit 0", async () => {
    const dir = withStoredSurvey();
    const f = fixtureFetch();
    const down = (async (input: string | URL | Request, init?: RequestInit) =>
      String(input).includes("TP.TEST.SURVEY") ? new Response("down", { status: 502 }) : f.fetch(input, init)) as typeof fetch;
    expect(await runPipeline(ENV, deps(dir, down, ENABLED))).toBe(0);
    expect(readFileSync(join(dir, SURVEY), "utf8")).toBe(STORED);
    expect(readFileSync(join(dir, "rates", "USD.json"), "utf8")).toContain("USD/TRY");
    expect(out.join("\n")).toMatch(/survey unavailable \(survey TP\.TEST\.SURVEY: HTTP 502.*\); series\/survey-usd-try\.json is kept unchanged/);
  });

  it("enabled, invalid survey data: the stored survey file is kept, the rates still written, exit 0", async () => {
    const dir = withStoredSurvey();
    const bad = surveyFetch(() => ({ items: [{ Tarih: "2026-11", [SURVEY_FIELD]: 42.5 }, { Tarih: "2026-8", [SURVEY_FIELD]: 41.2 }] }));
    expect(await runPipeline(ENV, deps(dir, bad.fetch, ENABLED))).toBe(0);
    expect(readFileSync(join(dir, SURVEY), "utf8")).toBe(STORED);
    expect(readFileSync(join(dir, "rates", "USD.json"), "utf8")).toContain("USD/TRY");
    expect(out.join("\n")).toMatch(/survey data rejected \(1\.date: Dates must be strictly ascending.*\); series\/survey-usd-try\.json is kept unchanged/);
  });

  it("enabled, a 4xx: logged as an error, the stored file kept, the rates still written, exit 1", async () => {
    const dir = withStoredSurvey();
    const f = fixtureFetch();
    const forbidden = (async (input: string | URL | Request, init?: RequestInit) =>
      String(input).includes("TP.TEST.SURVEY") ? new Response("no", { status: 404 }) : f.fetch(input, init)) as typeof fetch;
    expect(await runPipeline(ENV, deps(dir, forbidden, ENABLED))).toBe(1);
    expect(readFileSync(join(dir, SURVEY), "utf8")).toBe(STORED);
    expect(readFileSync(join(dir, "rates", "USD.json"), "utf8")).toContain("USD/TRY");
    expect(out.join("\n")).toMatch(/survey step failed \(survey TP\.TEST\.SURVEY: HTTP 404/);
  });

  it("never reaches the Outlook files: byte-identical with and without survey data", async () => {
    const without = dataDirWithCalendars();
    const withSurvey = dataDirWithCalendars();
    await runPipeline(ENV, deps(without, surveyFetch().fetch));
    await runPipeline(ENV, deps(withSurvey, surveyFetch().fetch, ENABLED));
    const derived = (dir: string) => snapshot(join(dir, "derived"));
    expect(Object.keys(derived(without)).filter((n) => n.startsWith("outlook-"))).toHaveLength(4);
    expect(derived(withSurvey)).toEqual(derived(without));
    expect(snapshot(join(withSurvey, "rates"))).toEqual(snapshot(join(without, "rates")));
    expect(readSurvey(withSurvey)).toHaveLength(2);
  });

  it("an unchanged survey re-run writes nothing", async () => {
    const dir = dataDirWithCalendars();
    await runPipeline(ENV, deps(dir, surveyFetch().fetch, ENABLED));
    const first = snapshot(dir);
    out = [];
    expect(await runPipeline(ENV, deps(dir, surveyFetch().fetch, ENABLED))).toBe(0);
    expect(snapshot(dir)).toEqual(first);
    expect(out.join("\n")).toMatch(/no new data/);
  });
});
