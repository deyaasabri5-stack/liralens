/**
 * Pipeline constants (AD-2). Only the pipeline calls EVDS or the ECB.
 */
import { SURVEY_USD_TRY_STATISTIC, type SurveyStatistic } from "../src/lib/data/constants.ts";

/**
 * TCMB EVDS3 web-service base URL. The API key is sent in the HTTP header `key`, never in the URL.
 * Confirmed by the live probe of 2026-12-08 (`npm run probe:evds`, see pipeline/README.md).
 */
export const EVDS_BASE_URL = "https://evds3.tcmb.gov.tr/igmevdsms-dis/";

/**
 * First date the pipeline stores (2005-01-01, the post-redenomination lira). Defined in
 * src/lib/data/constants.ts, shared with the site's Sources & Method page, and re-exported here.
 */
export { FIRST_DATE } from "../src/lib/data/constants.ts";

/**
 * Calendar days the rate query starts before `FIRST_DATE` (or ends after today). EVDS files each
 * TCMB bulletin under the next EVDS row's date (pipeline/bulletin-dates.ts), so the run needs the
 * row before the first kept one, and the row after today: the one holding today's 15:30 bulletin,
 * dated the next working day (Friday's bulletin is EVDS Monday; before a holiday, later still).
 */
export const EVDS_LOOKBACK_DAYS = 10;
export const EVDS_LOOKAHEAD_DAYS = 14;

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
 * The TCMB Survey of Market Participants: expected USD/TRY at year-end (Story 5.7). OFF.
 *
 * Live EVDS query of 2026-12-08 (agent-observed): the candidate is `TP.BEK.S05.B.M`, "5B. (Median)
 * Expectation of US Dollar Rate in the Interbank Foreign Exchange Market by the End of the Current
 * Year (TRY)", data group `bie_urbek` (the mean is `TP.BEK.S05.B.A`, the modified mean
 * `TP.PKAUO.S05.B.U`), monthly from 2013-01 to 2026-11, TRY per 1 USD (2026-11: 51.59). It stays
 * off because EVDS dates each survey by month only (`Tarih` "2026-11"): the fetcher expects a day
 * and the panel prints "survey of {day month year}", so a real survey day would have to be invented.
 * Enabling it needs a decision (show the survey month instead, or take the publication day from
 * the TCMB release calendar); see the overnight log. The live EVDS query must set `code`, confirm `unit`,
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
  /**
   * `true` keeps only the first value and each date the value changed on (a daily quote of a rate
   * that only moves on decisions becomes one Observation per change). Absent or `false`: every value.
   */
  readonly changesOnly?: boolean;
}

/**
 * TÜİK annual CPI inflation, delivered through EVDS (Story 6.4). Confirmed by the live EVDS query of
 * 2026-12-08: `TP.TUKFIY2025.GENEL` is the TÜİK CPI general index (2025=100, data group
 * `bie_tukfiy2025`, monthly, `Tarih` "YYYY-M"); EVDS `formulas=3` (annual % change) turns it into
 * annual inflation in percent, read from the value field `TP_TUKFIY2025_GENEL-3`. It matches TÜİK's
 * announced figures: Oct 2022 85.51, Dec 2024 44.38, Nov 2025 31.07, Dec 2025 30.89. EVDS computes
 * the change from the month a year earlier even when it lies before the requested range. The first
 * annual change is 2006-01 (the index starts 2005-01; the 2005 rows come back "ND").
 */
export const CPI_YOY: OfficialSeriesConfig = {
  id: "cpi-yoy",
  code: "TP.TUKFIY2025.GENEL",
  verified: true,
  frequency: "monthly",
  earliestDate: "2006-01-01",
  formula: 3,
  unit: "percent",
};

/**
 * The TCMB policy rate (the one-week repo rate), from EVDS (Story 6.4). Confirmed by the live EVDS
 * query of 2026-12-08: EVDS3 has no series named "policy rate"; `TP.PY.P02.1H`, "Central Bank
 * (Interbank) Quotations OFFER (%) (1 Week)" (data group `bie_pyintbnk`, business days, percent), is
 * the rate at which the TCMB lends for one week, and it changes exactly on the announced decisions
 * (e.g. 2021-09-23 18, 2022-11-24 9, 2023-06-22 15, 2024-03-21 50, 2024-12-26 47.5, 2025-04-17 46,
 * 2025-12-11 38). It is 0 before 2018-09-14 (no one-week quote then), so the query starts there:
 * the first Observation is 24% on 2018-09-14, the day after the 2018-09-13 decision; earlier
 * decisions are not in the file. `changesOnly` keeps the first value
 * and each change, i.e. one Observation per decision (its effective date), the shape the Learn chart
 * was built for (step line, "decisions" table).
 */
export const POLICY_RATE: OfficialSeriesConfig = {
  id: "policy-rate",
  code: "TP.PY.P02.1H",
  verified: true,
  frequency: null,
  earliestDate: "2018-09-14",
  formula: null,
  unit: "percent",
  changesOnly: true,
};

/** The official series of pipeline step 7c, in order. */
export const OFFICIAL_SERIES_CONFIGS: readonly OfficialSeriesConfig[] = [CPI_YOY, POLICY_RATE];
