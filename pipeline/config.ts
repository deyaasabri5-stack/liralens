/**
 * Pipeline constants (AD-2). Only the pipeline calls EVDS or the ECB.
 */

/**
 * TCMB EVDS3 web-service base URL. The API key is sent in the HTTP header `key`, never in the URL.
 * Pending confirmation by the live probe (`npm run probe:evds`, see pipeline/README.md).
 */
export const EVDS_BASE_URL = "https://evds3.tcmb.gov.tr/igmevdsms-dis/";
