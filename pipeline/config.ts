/**
 * Pipeline constants (AD-2). Only the pipeline calls EVDS or the ECB.
 */
import { SURVEY_USD_TRY_STATISTIC, type SurveyStatistic } from "../src/lib/data/constants.ts";

/**
 * TCMB EVDS3 web-service base URL. The API key is sent in the HTTP header `key`, never in the URL.
 * Pending confirmation by the live probe (`npm run probe:evds`, see pipeline/README.md).
 */
export const EVDS_BASE_URL = "https://evds3.tcmb.gov.tr/igmevdsms-dis/";

/**
 * First date the pipeline stores (2005-01-01, the post-redenomination lira). Defined in
 * src/lib/data/constants.ts, shared with the site's Sources & Method page, and re-exported here.
 */
export { FIRST_DATE } from "../src/lib/data/constants.ts";

/**
 * ECB data API (SDMX REST) base URL: euro foreign exchange reference rates, free and keyless.
 * Used only to fill missed EVDS days (Story 1.5). Pending its first live check (pipeline/README.md).
 */
export const ECB_BASE_URL = "https://data-api.ecb.europa.eu/service/data/";

/**
 * Marker-owed alerts (Story 2.5, FR-12a): only Large Moves dated strictly after this Rate Date
 * (`YYYY-MM-DD`) open a `marker-owed` GitHub issue. `null` turns the alerts off (one log line per
 * run); set it to the launch date once the launch Events are in.
 */
export const MARKER_ALERTS_FROM: string | null = null;

/** The label of every marker-owed issue; dedup is by exact title among issues with this label. */
export const MARKER_ISSUE_LABEL = "marker-owed";

/**
 * Per run, at most this many new marker-owed issues are opened (Story 2.5) and at most this many
 * overdue issues are labelled and commented on (Story 2.16); the rest are logged and handled on a later run.
 */
export const MAX_MARKER_ISSUES_PER_RUN = 20;

/**
 * The label added once to an open marker-owed issue past its target date (Story 2.16). Added before
 * the overdue comment: an issue carrying it is never labelled or commented on again.
 */
export const MARKER_OVERDUE_LABEL = "overdue";

/** The EVDS series of a survey the site shows (Story 5.7). */
export interface SurveySeriesConfig {
  /** The EVDS series code, `null` until a live EVDS query confirms it. */
  readonly code: string | null;
  /** `true` only once the live query confirmed the code, the unit and the date fields. */
  readonly verified: boolean;
  /**
   * Whether the series is the median or the mean of the survey answers. Unconfirmed until the live
   * query (like `code`); the Survey Marker sentence names it.
   */
  readonly statistic: SurveyStatistic;
  /** The unit every value is stored in (TRY per 1 USD). */
  readonly unit: "TRY";
  /** The date each survey answer refers to: "year-end" = 31 Dec of the survey's year. */
  readonly target: "year-end";
}

/**
 * The TCMB Survey of Market Participants: expected USD/TRY at year-end (Story 5.7). UNCONFIRMED:
 * the series code, unit, statistic (median or mean) and date fields were not checked against a
 * live EVDS query, so the pipeline step is off. The live EVDS query must set `code`, confirm `unit`,
 * `statistic` and the date fields, then set `verified: true` (docs/pre-launch-checklist.md). While `verified` is false the step logs
 * one line ("survey step disabled: series not confirmed") and does nothing else: it never blocks or
 * fails a run.
 */
export const SURVEY_USD_TRY: SurveySeriesConfig = {
  code: null,
  verified: false,
  // Default "median" (the planning docs do not say which); the live query must confirm it.
  statistic: SURVEY_USD_TRY_STATISTIC,
  unit: "TRY",
  target: "year-end",
};
