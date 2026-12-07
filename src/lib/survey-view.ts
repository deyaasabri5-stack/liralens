/**
 * View logic for the Survey Marker panel on the USD/TRY Outlook (Story 5.7). Pure: the
 * `survey-usd-try` Observations (`data/series/survey-usd-try.json`) in, the panel's strings out,
 * formatted through src/i18n/format.ts (value via `formatRate`, dates via `formatRateDate`).
 *
 * The panel shows only the latest Observation, and only while its target date is today or later
 * (`today` = `todayIstanbul()` at build time): no record, or an expired one, gives `null` and the
 * page draws no panel at all (no placeholder). The survey is never drawn on the chart and never
 * feeds the bands.
 */
import type { Locale } from "../../site.config";
import { formatRate, formatRateDate } from "../i18n/format";
import { t } from "../i18n/t";
import type { Observation } from "./data/schemas";
import { sourceById } from "./sources";

export interface SurveyMarkerView {
  /** "What surveyed professionals expect". */
  readonly title: string;
  /** "Professionals surveyed by TCMB expect 42.5000 by year-end (survey of 13 Nov 2026)." */
  readonly sentence: string;
  /** "Target date: 31 Dec 2026". */
  readonly targetLine: string;
  /** "This survey is shown separately and is not used for the shaded ranges." */
  readonly note: string;
  /** The source label, "TCMB Survey of Market Participants". */
  readonly caption: string;
}

/** True when `iso` is 31 December of its year. */
const isYearEnd = (iso: string): boolean => iso.endsWith("-12-31");

/**
 * The panel for the latest of `observations` (ascending by date, as in the file), or `null` when
 * there is none, it has no target date, or its target date is before `today` (`YYYY-MM-DD`).
 */
export function surveyMarkerView(observations: readonly Observation[], lang: Locale, today: string): SurveyMarkerView | null {
  const latest = observations.at(-1);
  if (latest === undefined || latest.targetDate === undefined || latest.targetDate < today) return null;
  const value = formatRate(latest.value, lang);
  const surveyDate = formatRateDate(latest.surveyDate ?? latest.date, lang);
  const targetDate = formatRateDate(latest.targetDate, lang);
  return {
    title: t(lang, "Outlook.surveyTitle"),
    sentence: isYearEnd(latest.targetDate)
      ? t(lang, "Outlook.surveyYearEnd", { value, surveyDate })
      : t(lang, "Outlook.surveyByDate", { value, targetDate, surveyDate }),
    targetLine: t(lang, "Outlook.surveyTargetDate", { date: targetDate }),
    note: t(lang, "Outlook.surveyNote"),
    caption: sourceById(latest.source).label,
  };
}
