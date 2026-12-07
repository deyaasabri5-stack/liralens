import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatRate, formatRateDate } from "../../src/i18n/format";
import { lintEventText } from "../../src/lib/content/editorial-lint";
import type { Observation } from "../../src/lib/data/schemas";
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
const FILE = [obs("2026-09-18", 41.2, "2026-12-31"), obs("2026-11-13", 42.5, "2026-12-31")];
const TODAY = "2026-11-30";

describe("surveyMarkerView", () => {
  it("shows the latest survey with a year-end sentence, target line, note and source caption (EN)", () => {
    expect(surveyMarkerView(FILE, "en", TODAY)).toEqual({
      title: "What surveyed professionals expect",
      sentence: `Professionals surveyed by TCMB expect ${formatRate(42.5, "en")} by year-end (survey of ${formatRateDate("2026-11-13", "en")}).`,
      targetLine: `Target date: ${formatRateDate("2026-12-31", "en")}`,
      note: "This survey is shown separately and is not used for the shaded ranges.",
      caption: "TCMB Survey of Market Participants",
    });
    expect(surveyMarkerView(FILE, "en", TODAY)?.sentence).toBe("Professionals surveyed by TCMB expect 42.5000 by year-end (survey of 13 Nov 2026).");
  });

  it("names a target date that is not 31 Dec", () => {
    const view = surveyMarkerView([obs("2026-11-13", 42.5, "2027-06-30")], "en", TODAY);
    expect(view?.sentence).toBe("Professionals surveyed by TCMB expect 42.5000 by 30 Jun 2027 (survey of 13 Nov 2026).");
    expect(view?.targetLine).toBe("Target date: 30 Jun 2027");
  });

  it("formats TR through format.ts", () => {
    const view = surveyMarkerView(FILE, "tr", TODAY);
    expect(view?.sentence).toBe(
      `TCMB'nin anketine katılan profesyoneller yıl sonu için ${formatRate(42.5, "tr")} bekliyor (${formatRateDate("2026-11-13", "tr")} anketi).`,
    );
    expect(view?.targetLine).toBe(`Hedef tarih: ${formatRateDate("2026-12-31", "tr")}`);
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
    expect(surveyMarkerView([obs("2026-01-10", 40, "2027-12-31"), obs("2026-11-13", 42.5, "2026-11-01")], "en", TODAY)).toBeNull();
  });
});

describe("the Survey Marker labels", () => {
  const KEYS = ["Outlook.surveyTitle", "Outlook.surveyYearEnd", "Outlook.surveyByDate", "Outlook.surveyTargetDate", "Outlook.surveyNote"];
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
