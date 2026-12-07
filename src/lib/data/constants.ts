/**
 * Data constants shared by the pipeline and the site (Story 3.5). The pipeline re-exports them
 * (pipeline/config.ts, pipeline/fetch-evds.ts) under the same names; the site reads them from here,
 * never from pipeline code, e.g. to describe the method on the Sources & Method page.
 *
 * Plain, erasable TypeScript only: pipeline scripts load this file with Node's type stripping.
 */

/**
 * First date the pipeline stores (the post-redenomination lira starts on 2005-01-01). The fetcher
 * asks EVDS from this date and drops any earlier record. Not to be confused with the probe's
 * `HISTORY_FROM` (2005-01-03, the first trading day), which only checks how far EVDS history reaches.
 */
export const FIRST_DATE = "2005-01-01";

/** Decimal places a stored Rate value keeps (values are rounded to this when fetched). */
export const VALUE_DECIMALS = 6;

/**
 * Calendar days after the Rate Date by which a Fact-Checked Event Marker is due for each new TCMB
 * rate decision, TÜİK CPI release and Large Move (FR-12a, docs/marker-routine.md). The pipeline's
 * marker alerts use it as `TARGET_DAYS`; the Sources & Method editorial rules quote it.
 */
export const MARKER_TARGET_DAYS = 7;

/** Which summary statistic of the survey answers a survey value is. */
export type SurveyStatistic = "median" | "mean";

/**
 * The statistic of the TCMB Survey of Market Participants USD/TRY value the site shows (user
 * decision 2026-12-07). UNCONFIRMED, like the rest of the survey series: the PRD, the epics and the
 * research do not say whether the EVDS series is the median or the mean of the answers, so "median"
 * is the default until the live EVDS query confirms it. `SURVEY_USD_TRY.statistic`
 * (pipeline/config.ts) is this value, and the Survey Marker sentence names it.
 */
export const SURVEY_USD_TRY_STATISTIC: SurveyStatistic = "median";
