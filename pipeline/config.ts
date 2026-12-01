/**
 * Pipeline constants (AD-2). Only the pipeline calls EVDS or the ECB.
 */

/**
 * TCMB EVDS3 web-service base URL. The API key is sent in the HTTP header `key`, never in the URL.
 * Pending confirmation by the live probe (`npm run probe:evds`, see pipeline/README.md).
 */
export const EVDS_BASE_URL = "https://evds3.tcmb.gov.tr/igmevdsms-dis/";

/**
 * First date the pipeline stores (the post-redenomination lira starts on 2005-01-01). The fetcher
 * asks EVDS from this date and drops any earlier record. Not to be confused with the probe's
 * `HISTORY_FROM` (2005-01-03, the first trading day), which only checks how far EVDS history reaches.
 */
export const FIRST_DATE = "2005-01-01";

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
