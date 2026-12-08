import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadSeriesFile, parseDataFile } from "../../src/lib/data/load";
import { CalendarFile, MetaFile, Observation, Rate, SeriesFile } from "../../src/lib/data/schemas";

// Story 5.7: the first Observation / series-file schemas, and Rates that never accept the survey source.

const survey = {
  series: "survey-usd-try",
  date: "2026-11-01",
  value: 42.5,
  unit: "TRY",
  source: "TCMB_SURVEY",
  sourceLabel: "TCMB Survey of Market Participants",
  surveyDate: "2026-11-01",
  targetDate: "2026-12-31",
} as const;
const later = { ...survey, date: "2026-12-01", surveyDate: "2026-12-01", value: 43.1 } as const;
/** Story 6.4: one valid Observation of each official series (synthetic values). */
const cpi = { series: "cpi-yoy", date: "2026-10-01", value: 32.9, unit: "percent", source: "TUIK_EVDS", sourceLabel: "TÜİK via TCMB EVDS" } as const;
const policy = { series: "policy-rate", date: "2026-10-23", value: 39.5, unit: "percent", source: "TCMB_EVDS", sourceLabel: "TCMB EVDS" } as const;

describe("Observation", () => {
  it("parses a valid survey Observation", () => {
    expect(Observation.safeParse(survey).success).toBe(true);
  });

  it("parses a non-survey Observation without surveyDate or targetDate", () => {
    expect(Observation.safeParse(cpi).success).toBe(true);
    expect(Observation.safeParse(policy).success).toBe(true);
  });

  it("rejects a non-ISO date, a non-calendar date and a bad target date", () => {
    expect(Observation.safeParse({ ...survey, date: "13-11-2026" }).success).toBe(false);
    expect(Observation.safeParse({ ...survey, date: "2026-02-30" }).success).toBe(false);
    expect(Observation.safeParse({ ...survey, targetDate: "2026/12/31" }).success).toBe(false);
    expect(Observation.safeParse({ ...survey, surveyDate: "2026-13-01" }).success).toBe(false);
  });

  it("a survey is monthly (user decision 2026-12-08): dated on the survey month's first day, surveyDate equal to it", () => {
    expect(Observation.safeParse({ ...survey, date: "2026-11-13", surveyDate: "2026-11-13" }).success).toBe(false);
    expect(Observation.safeParse({ ...survey, surveyDate: "2026-10-01" }).success).toBe(false);
    const { surveyDate: _omit, ...noSurveyDate } = survey;
    expect(Observation.safeParse(noSurveyDate).success).toBe(true);
  });

  it("rejects a missing or wrong sourceLabel", () => {
    const { sourceLabel: _omit, ...noLabel } = survey;
    expect(Observation.safeParse(noLabel).success).toBe(false);
    expect(Observation.safeParse({ ...survey, sourceLabel: "TCMB EVDS" }).success).toBe(false);
  });

  it("rejects a survey Observation without targetDate, in another unit or from another source", () => {
    const { targetDate: _omit, ...noTarget } = survey;
    expect(Observation.safeParse(noTarget).success).toBe(false);
    expect(Observation.safeParse({ ...survey, unit: "USD" }).success).toBe(false);
    expect(Observation.safeParse({ ...survey, source: "TCMB_EVDS", sourceLabel: "TCMB EVDS" }).success).toBe(false);
  });

  it("accepts a zero or negative value outside the survey (deflation, a 0% rate)", () => {
    expect(Observation.safeParse({ ...cpi, value: 0 }).success).toBe(true);
    expect(Observation.safeParse({ ...cpi, value: -0.4 }).success).toBe(true);
    expect(Observation.safeParse({ ...policy, value: 0 }).success).toBe(true);
    expect(Observation.safeParse({ ...cpi, value: Number.NaN }).success).toBe(false);
  });

  it("rejects a zero, negative or non-finite survey value, an empty unit, an unknown series or source and extra keys", () => {
    for (const value of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(Observation.safeParse({ ...survey, value }).success).toBe(false);
    expect(Observation.safeParse({ ...survey, unit: " " }).success).toBe(false);
    expect(Observation.safeParse({ ...survey, series: "usd-forecast" }).success).toBe(false);
    expect(Observation.safeParse({ ...survey, source: "NOPE" }).success).toBe(false);
    expect(Observation.safeParse({ ...survey, note: "x" }).success).toBe(false);
  });
});

describe("Observation: official series rules (Story 6.4)", () => {
  it("cpi-yoy: unit percent, source TUIK_EVDS, value -50…500 inclusive", () => {
    for (const value of [-50, 500, 75.45]) expect(Observation.safeParse({ ...cpi, value }).success, String(value)).toBe(true);
    for (const value of [-50.01, 500.01, 600]) expect(Observation.safeParse({ ...cpi, value }).success, String(value)).toBe(false);
    expect(Observation.safeParse({ ...cpi, unit: "%" }).success).toBe(false);
    expect(Observation.safeParse({ ...cpi, source: "TCMB_EVDS", sourceLabel: "TCMB EVDS" }).success).toBe(false);
  });

  it("cpi-yoy: monthly, dated on the first day of the month", () => {
    expect(Observation.safeParse({ ...cpi, date: "2026-10-31" }).success).toBe(false);
    expect(Observation.safeParse({ ...cpi, date: "2026-10-02" }).success).toBe(false);
    expect(Observation.safeParse({ ...cpi, date: "2005-01-01" }).success).toBe(true);
  });

  it("policy-rate: unit percent, source TCMB_EVDS, value 0…200 inclusive, any day of the month", () => {
    for (const value of [0, 200, 8.5]) expect(Observation.safeParse({ ...policy, value }).success, String(value)).toBe(true);
    for (const value of [-1, -0.01, 200.01]) expect(Observation.safeParse({ ...policy, value }).success, String(value)).toBe(false);
    expect(Observation.safeParse({ ...policy, unit: "%" }).success).toBe(false);
    expect(Observation.safeParse({ ...policy, source: "TUIK_EVDS", sourceLabel: "TÜİK via TCMB EVDS" }).success).toBe(false);
    expect(Observation.safeParse({ ...policy, source: "TCMB_SURVEY", sourceLabel: "TCMB Survey of Market Participants" }).success).toBe(false);
  });

  it("both: no survey-only surveyDate or targetDate", () => {
    for (const o of [cpi, policy]) {
      expect(Observation.safeParse({ ...o, surveyDate: o.date }).success, o.series).toBe(false);
      expect(Observation.safeParse({ ...o, targetDate: "2026-12-31" }).success, o.series).toBe(false);
    }
  });

  it("both: dated on or after 2005-01-01", () => {
    expect(Observation.safeParse({ ...cpi, date: "2004-12-01" }).success).toBe(false);
    expect(Observation.safeParse({ ...policy, date: "2004-12-31" }).success).toBe(false);
    expect(Observation.safeParse({ ...policy, date: "2005-01-01" }).success).toBe(true);
  });

  it("the survey rules are unchanged: a survey Observation needs no percent unit and may be dated any day", () => {
    expect(Observation.safeParse(survey).success).toBe(true);
    expect(Observation.safeParse({ ...survey, unit: "percent" }).success).toBe(false);
  });
});

describe("SeriesFile", () => {
  it("parses a valid survey file and the empty file", () => {
    expect(SeriesFile.safeParse([survey, later]).success).toBe(true);
    expect(SeriesFile.safeParse([]).success).toBe(true);
  });

  it("rejects out-of-order or duplicate dates", () => {
    expect(SeriesFile.safeParse([later, survey]).success).toBe(false);
    expect(SeriesFile.safeParse([survey, survey]).success).toBe(false);
  });

  it("rejects a file mixing series", () => {
    expect(SeriesFile.safeParse([survey, { ...cpi, date: "2026-12-01" }]).success).toBe(false);
  });

  it("parses ascending official series files and rejects duplicates", () => {
    expect(SeriesFile.safeParse([cpi, { ...cpi, date: "2026-11-01", value: 31.1 }]).success).toBe(true);
    expect(SeriesFile.safeParse([policy, { ...policy, date: "2026-11-20", value: 38 }]).success).toBe(true);
    expect(SeriesFile.safeParse([cpi, cpi]).success).toBe(false);
    expect(SeriesFile.safeParse([{ ...policy, date: "2026-11-20" }, policy]).success).toBe(false);
  });
});

describe("Rate sources", () => {
  it("a Rate, meta.json and a holiday calendar never accept TCMB_SURVEY", () => {
    const rate = { pair: "USD/TRY", date: "2026-11-27", value: 34.7, source: "TCMB_EVDS", method: "direct" };
    expect(Rate.safeParse(rate).success).toBe(true);
    expect(Rate.safeParse({ ...rate, source: "TCMB_SURVEY" }).success).toBe(false);
    const meta = { generatedAt: "2026-11-27T14:00:00.000Z", pairs: { "USD/TRY": { TCMB_EVDS: "2026-11-27" } } };
    expect(MetaFile.safeParse(meta).success).toBe(true);
    expect(MetaFile.safeParse({ ...meta, pairs: { "USD/TRY": { TCMB_SURVEY: "2026-11-27" } } }).success).toBe(false);
    expect(CalendarFile.safeParse([{ source: "TCMB_EVDS", year: 2026, holidays: [] }]).success).toBe(true);
    expect(CalendarFile.safeParse([{ source: "TCMB_SURVEY", year: 2026, holidays: [] }]).success).toBe(false);
  });
});

describe("series/{id}.json", () => {
  let dir: string | null = null;
  afterEach(() => {
    if (dir !== null) rmSync(dir, { recursive: true, force: true });
    dir = null;
  });

  it("is a known data file whose records must all be its own series", () => {
    expect(parseDataFile("series/survey-usd-try.json", JSON.stringify([survey]))).toEqual([survey]);
    expect(() => parseDataFile("series/survey-usd-try.json", JSON.stringify([cpi]))).toThrow(/holds cpi-yoy but its name says survey-usd-try/);
    expect(() => parseDataFile("series/usd-forecast.json", "[]")).toThrow(/not a known data file/);
    expect(() => parseDataFile("series/survey-usd-try.json", JSON.stringify([later, survey]))).toThrow(/does not match its schema/);
  });

  it("loadSeriesFile returns [] when the file is missing, else the validated records", () => {
    dir = mkdtempSync(join(tmpdir(), "ll-series-"));
    expect(loadSeriesFile("survey-usd-try", dir)).toEqual([]);
    mkdirSync(join(dir, "series"));
    writeFileSync(join(dir, "series", "survey-usd-try.json"), JSON.stringify([survey, later]));
    expect(loadSeriesFile("survey-usd-try", dir)).toEqual([survey, later]);
  });
});
