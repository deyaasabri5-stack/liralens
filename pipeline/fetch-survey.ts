/**
 * TCMB Survey of Market Participants fetcher (Story 5.7). Returns values; never writes files and
 * never logs. Mirrors `fetch-evds.ts`: the survey is delivered through EVDS, so the same helpers,
 * the same key header and the same outage rules apply.
 *
 * Each EVDS item with a value becomes one `survey-usd-try` Observation: `date` = `surveyDate` = the
 * survey month as its first day (EVDS dates each survey by month only, `Tarih` "2026-11" →
 * `2026-11-01`; user decision 2026-12-08), `targetDate` from `config.target` ("year-end" = 31 Dec of
 * that year), `unit` "TRY", `source` "TCMB_SURVEY". Records keep the order EVDS sent them in, so
 * validation (`SeriesFile`) catches duplicates and out-of-order dates; an item date that is neither
 * monthly nor `DD-MM-YYYY` is kept as received so validation reports it (as is a day that is not
 * the first of a month).
 *
 * Plain, erasable TypeScript only: Node runs pipeline files with built-in type stripping.
 */
import { SURVEY_SERIES } from "../src/lib/data/schemas.ts";
import { sourceById } from "../src/lib/sources.ts";
import { FIRST_DATE, type SurveySeriesConfig } from "./config.ts";
import { EvdsHttpError, getEvdsRange, isTruncated, parseSeriesItems } from "./evds.ts";
import { roundValue } from "./fetch-evds.ts";
import { normaliseEvdsDate } from "./fetch-series.ts";

/** A survey Observation, not yet validated (`date` may be a raw string, `value` NaN). */
export interface FetchedObservation {
  series: "survey-usd-try";
  date: string;
  value: number;
  unit: "TRY";
  source: "TCMB_SURVEY";
  sourceLabel: string;
  surveyDate: string;
  targetDate: string;
}

export type SurveyFetchResult = { status: "ok"; observations: FetchedObservation[] } | { status: "unavailable"; reason: string };

export interface FetchSurveyDeps {
  fetch: typeof fetch;
  /** The EVDS API key; sent only in the `key` header. */
  key: string;
  /** Query end date, `YYYY-MM-DD` (today in Europe/Istanbul). */
  today: string;
}

/** The date a survey answer dated `date` refers to, by `target` ("year-end": 31 Dec of that year). */
function targetDateOf(date: string, target: SurveySeriesConfig["target"]): string {
  switch (target) {
    case "year-end":
      return `${date.slice(0, 4)}-12-31`;
  }
}

/**
 * Fetches the survey series of `config` from `FIRST_DATE` to `deps.today`, in ranges under the EVDS
 * 1000-row cap (`getEvdsRange`).
 *
 * Throws when the series is not verified (or has no code), or EVDS answers 4xx (bad key, bad
 * code), as `fetchEvdsSeries` does. Returns `unavailable` for a network error, timeout, 5xx,
 * non-JSON body, a body without an `items` array, a truncated body or a body with no value.
 */
export async function fetchSurveySeries(config: SurveySeriesConfig, deps: FetchSurveyDeps): Promise<SurveyFetchResult> {
  if (!config.verified || config.code === null) {
    throw new Error("survey series is not confirmed (pipeline/config.ts SURVEY_USD_TRY); it cannot be fetched");
  }
  const code = config.code;
  let body: unknown;
  try {
    body = await getEvdsRange(code, FIRST_DATE, deps.today, deps.key, deps.fetch);
  } catch (e) {
    if (e instanceof EvdsHttpError && e.status >= 400 && e.status < 500) throw new Error(`survey ${code}: ${e.message}`);
    return { status: "unavailable", reason: `survey ${code}: ${e instanceof Error ? e.message : String(e)}` };
  }
  const items = parseSeriesItems(body, code);
  if (items === null) return { status: "unavailable", reason: `survey ${code}: unexpected EVDS response (no items array)` };
  if (isTruncated(body)) return { status: "unavailable", reason: `survey ${code}: truncated response (totalCount above items received)` };
  if (!items.some((i) => i.value !== null)) return { status: "unavailable", reason: `survey ${code}: EVDS returned no values` };

  const sourceLabel = sourceById(SURVEY_SERIES.source).label.en;
  const observations: FetchedObservation[] = [];
  for (const item of items) {
    if (item.value === null) continue;
    const date = normaliseEvdsDate(item.tarih, item.date);
    observations.push({
      series: SURVEY_SERIES.id,
      date,
      value: roundValue(item.value),
      unit: config.unit,
      source: SURVEY_SERIES.source,
      sourceLabel,
      surveyDate: date,
      targetDate: targetDateOf(date, config.target),
    });
  }
  return { status: "ok", observations };
}
