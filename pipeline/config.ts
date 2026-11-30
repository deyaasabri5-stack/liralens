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
