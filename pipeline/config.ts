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

/** The EVDS series behind one official Learn chart series (Story 6.4). */
export interface OfficialSeriesConfig {
  /** The `data/series/{id}.json` series it writes. */
  readonly id: "cpi-yoy" | "policy-rate";
  /** The EVDS series code, `null` until a live EVDS query confirms it. */
  readonly code: string | null;
  /** `true` only once the live query confirmed the code, unit, frequency, earliest date and date fields. */
  readonly verified: boolean;
  /** The EVDS `frequency` asked for ("monthly" = 5, "daily" = 1); `null` = the series' own frequency. */
  readonly frequency: "monthly" | "daily" | null;
  /** The first date EVDS has for the series (`YYYY-MM-DD`); the query starts there when later than `FIRST_DATE`. */
  readonly earliestDate: string | null;
  /**
   * The EVDS `formulas` parameter (e.g. annual % change), `null` for the level as published. CPI may
   * come as an index that needs it (spec Design Note D3), so the live step needs no code change.
   */
  readonly formula: number | null;
  /** The unit every value is stored in (percent, e.g. 32.9 = 32.9%). */
  readonly unit: "percent";
}

/**
 * TÜİK annual CPI inflation, delivered through EVDS (Story 6.4). UNCONFIRMED: the series code, unit,
 * frequency, earliest date, formula and date fields were not checked against a live EVDS query, so
 * the pipeline step is off. The live EVDS query must set `code` (and `formula` if the code is an
 * index), confirm the rest, then set `verified: true` (docs/pre-launch-checklist.md). While off the
 * run logs one line ("cpi-yoy step disabled: series not confirmed") and does nothing else.
 */
export const CPI_YOY: OfficialSeriesConfig = {
  id: "cpi-yoy",
  code: null,
  verified: false,
  frequency: "monthly",
  earliestDate: null,
  formula: null,
  unit: "percent",
};

/**
 * The TCMB policy rate, from EVDS (Story 6.4). UNCONFIRMED, like `CPI_YOY`: the live EVDS query must
 * set `code`, confirm unit, frequency, earliest date and date fields, then set `verified: true`.
 * While off the run logs one line ("policy-rate step disabled: series not confirmed").
 */
export const POLICY_RATE: OfficialSeriesConfig = {
  id: "policy-rate",
  code: null,
  verified: false,
  frequency: null,
  earliestDate: null,
  formula: null,
  unit: "percent",
};

/** The official series of pipeline step 7c, in order. */
export const OFFICIAL_SERIES_CONFIGS: readonly OfficialSeriesConfig[] = [CPI_YOY, POLICY_RATE];
