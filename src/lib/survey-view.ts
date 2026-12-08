/**
 * View logic for the Survey Marker panel on the USD/TRY Outlook (Story 5.7). Pure: the
 * `survey-usd-try` Observations (`data/series/survey-usd-try.json`) in, the panel's strings out,
 * formatted through src/i18n/format.ts (value via `formatAmount`, 2 decimals, the target date via
 * `formatRateDate`, the survey month via `formatLongMonth`: EVDS dates each survey by month only,
 * user decision 2026-12-08). The sentence names the statistic (median or mean of the answers,
 * `SURVEY_USD_TRY_STATISTIC`; user decision 2026-12-07: 2 decimals and the statistic named).
 *
 * The panel shows only the latest Observation, and only while its target date is today or later
 * (`today` = `todayIstanbul()` at build time): no record, or an expired one, gives `null` and the
 * page draws no panel at all (no placeholder). The survey is never drawn on the chart and never
 * feeds the bands.
 */
import type { Locale } from "../../site.config";
import { formatAmount, formatLongMonth, formatRateDate } from "../i18n/format";
import { t } from "../i18n/t";
import { SURVEY_USD_TRY_STATISTIC, type SurveyStatistic } from "./data/constants";
import type { Observation } from "./data/schemas";
import { sourceLabel } from "./sources";

export interface SurveyMarkerView {
  /** "What surveyed professionals expect". */
  readonly title: string;
  /** "Professionals surveyed by TCMB expect 42.50 by year-end (median of the answers, November 2026 survey)." */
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
 * `statistic` (tests) defaults to the configured `SURVEY_USD_TRY_STATISTIC`.
 */
export function surveyMarkerView(
  observations: readonly Observation[],
  lang: Locale,
  today: string,
  statistic: SurveyStatistic = SURVEY_USD_TRY_STATISTIC,
): SurveyMarkerView | null {
  const latest = observations.at(-1);
  if (latest === undefined || latest.targetDate === undefined || latest.targetDate < today) return null;
  const value = formatAmount(latest.value, lang);
  const stat = t(lang, statistic === "mean" ? "Outlook.surveyMean" : "Outlook.surveyMedian");
  const surveyMonth = formatLongMonth(latest.surveyDate ?? latest.date, lang);
  const targetDate = formatRateDate(latest.targetDate, lang);
  return {
    title: t(lang, "Outlook.surveyTitle"),
    sentence: isYearEnd(latest.targetDate)
      ? t(lang, "Outlook.surveyYearEnd", { value, statistic: stat, surveyMonth })
      : t(lang, "Outlook.surveyByDate", { value, targetDate, statistic: stat, surveyMonth }),
    targetLine: t(lang, "Outlook.surveyTargetDate", { date: targetDate }),
    note: t(lang, "Outlook.surveyNote"),
    caption: sourceLabel(latest.source, lang),
  };
}
