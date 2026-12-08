import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatAmount, formatLongMonth, formatRateDate } from "../../src/i18n/format";
import { lintEventText } from "../../src/lib/content/editorial-lint";
import type { Observation } from "../../src/lib/data/schemas";
import { SURVEY_USD_TRY_STATISTIC } from "../../src/lib/data/constants";
import { surveyMarkerView } from "../../src/lib/survey-view";

// Story 5.7: the Survey Marker panel strings, and when there is no panel.

const obs = (date: string, value: number, targetDate: string): Observation => ({
  series: "survey-usd-try",
  date,
  value,
  unit: "TRY",
  source: "TCMB_SURVEY",
  sourceLabel: "TCMB Survey of Market Participants",
  surveyDate: date,
  targetDate,
});
const FILE = [obs("2026-09-01", 41.2, "2026-12-31"), obs("2026-11-01", 42.5, "2026-12-31")];
const TODAY = "2026-11-30";

describe("surveyMarkerView", () => {
  it("shows the latest survey with a year-end sentence, target line, note and source caption (EN)", () => {
    expect(surveyMarkerView(FILE, "en", TODAY)).toEqual({
      title: "What surveyed professionals expect",
      sentence: `Professionals surveyed by TCMB expect ${formatAmount(42.5, "en")} by year-end (median of the answers, ${formatLongMonth("2026-11-01", "en")} survey).`,
      targetLine: `Target date: ${formatRateDate("2026-12-31", "en")}`,
      note: "This survey is shown separately and is not used for the shaded ranges.",
      caption: "TCMB Survey of Market Participants",
    });
    expect(surveyMarkerView(FILE, "en", TODAY)?.sentence).toBe(
      "Professionals surveyed by TCMB expect 42.50 by year-end (median of the answers, November 2026 survey).",
    );
  });

  it("names a target date that is not 31 Dec", () => {
    const view = surveyMarkerView([obs("2026-11-01", 42.5, "2027-06-30")], "en", TODAY);
    expect(view?.sentence).toBe("Professionals surveyed by TCMB expect 42.50 by 30 Jun 2027 (median of the answers, November 2026 survey).");
    expect(view?.targetLine).toBe("Target date: 30 Jun 2027");
  });

  it("formats TR through format.ts", () => {
    const view = surveyMarkerView(FILE, "tr", TODAY);
    expect(view?.sentence).toBe(
      `TCMB'nin anketine katılan profesyoneller yıl sonu için ${formatAmount(42.5, "tr")} bekliyor (yanıtların medyanı, ${formatLongMonth("2026-11-01", "tr")} anketi).`,
    );
    expect(view?.targetLine).toBe(`Hedef tarih: ${formatRateDate("2026-12-31", "tr")}`);
  });

  it("2 decimals, rounded half away from zero as format.ts does (user decision 2026-12-07)", () => {
    expect(surveyMarkerView([obs("2026-11-01", 42.5, "2026-12-31")], "tr", TODAY)?.sentence).toContain(" 42,50 ");
    expect(surveyMarkerView([obs("2026-11-01", 41.2345, "2026-12-31")], "en", TODAY)?.sentence).toContain(" 41.23 ");
  });

  it("names the statistic: median by default (the configured SURVEY_USD_TRY_STATISTIC), mean when configured", () => {
    expect(SURVEY_USD_TRY_STATISTIC).toBe("median");
    expect(surveyMarkerView(FILE, "en", TODAY, "mean")?.sentence).toBe(
      "Professionals surveyed by TCMB expect 42.50 by year-end (mean of the answers, November 2026 survey).",
    );
    expect(surveyMarkerView(FILE, "tr", TODAY, "mean")?.sentence).toContain("(yanıtların ortalaması, ");
    expect(surveyMarkerView(FILE, "tr", TODAY, "median")?.sentence).toContain("(yanıtların medyanı, ");
  });

  it("is null with no record, a record without a target date, or an expired target date", () => {
    expect(surveyMarkerView([], "en", TODAY)).toBeNull();
    const { targetDate: _omit, ...noTarget } = FILE[1]!;
    expect(surveyMarkerView([noTarget], "en", TODAY)).toBeNull();
    expect(surveyMarkerView(FILE, "en", "2027-01-01")).toBeNull();
    // Shown up to and including the target date itself.
    expect(surveyMarkerView(FILE, "en", "2026-12-31")).not.toBeNull();
  });

  it("reads only the latest record: an expired latest hides the panel even if an older one is current", () => {
    expect(surveyMarkerView([obs("2026-01-01", 40, "2027-12-31"), obs("2026-11-01", 42.5, "2026-11-01")], "en", TODAY)).toBeNull();
  });
});

describe("the Survey Marker labels", () => {
  const KEYS = [
    "Outlook.surveyTitle",
    "Outlook.surveyYearEnd",
    "Outlook.surveyByDate",
    "Outlook.surveyMedian",
    "Outlook.surveyMean",
    "Outlook.surveyTargetDate",
    "Outlook.surveyNote",
  ];
  const labels = (lang: string) => JSON.parse(readFileSync(new URL(`../../src/i18n/${lang}.json`, import.meta.url), "utf8")) as Record<string, string>;

  it("exist in TR and EN, pass the editorial lint, hold no digits and never say what a currency will do", () => {
    for (const lang of ["tr", "en"]) {
      for (const key of KEYS) {
        const text = labels(lang)[key];
        expect(text, `${lang} ${key}`).toBeTypeOf("string");
        expect(lintEventText(text!, lang), `${lang} ${key}`).toEqual([]);
        expect(text, `${lang} ${key}`).not.toMatch(/[0-9]/);
        expect(text, `${lang} ${key}`).not.toMatch(/\b(dollar|lira|euro) will\b|\bwill (rise|fall)\b/i);
      }
    }
  });

  it("are rendered by the view: lint the strings it builds too", () => {
    for (const lang of ["tr", "en"] as const) {
      const view = surveyMarkerView(FILE, lang, TODAY)!;
      for (const text of [view.title, view.sentence, view.targetLine, view.note]) expect(lintEventText(text, lang)).toEqual([]);
    }
  });
});
