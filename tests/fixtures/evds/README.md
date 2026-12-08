# EVDS fixtures

## Recorded (live EVDS3, 2026-12-08)

Short answers recorded by the agent-run live check of 2026-12-08 at
`https://evds3.tcmb.gov.tr/igmevdsms-dis/`, saved unchanged except for JSON indentation. The key
travels only in the request header `key`, so no answer contains it.

| File | Request (after the base URL) |
| --- | --- |
| `TP_DK_{USD,EUR,GBP,AZN,RUB,KZT,SAR,AED,QAR,KWD}_A.json` | `series=TP.DK.{CODE}.A&startDate=23-11-2026&endDate=30-11-2026&type=json` (re-recorded 2026-12-08 one row longer: EVDS files each bulletin under the next row's date, so these rows are the TCMB bulletins of 20–27 Nov 2026, and the run keeps bulletin dates 23–27 Nov; see `pipeline/bulletin-dates.ts`) |
| `TP_TUKFIY2025_GENEL.json` (CPI, `CPI_YOY`) | `series=TP.TUKFIY2025.GENEL&startDate=01-08-2026&endDate=30-11-2026&type=json&frequency=5&formulas=3` |
| `TP_BEK_S05_B_M.json` (survey, `SURVEY_USD_TRY`, recorded 2026-12-08) | `series=TP.BEK.S05.B.M&startDate=01-08-2026&endDate=30-11-2026&type=json` |
| `TP_PY_P02_1H.json` (policy rate, `POLICY_RATE`) | `series=TP.PY.P02.1H&startDate=19-10-2026&endDate=25-10-2026&type=json` |

What they show: values are strings with 8 decimals, weekend rows come with a `null` value (daily
series) or not at all (the business-day policy series), monthly rows are dated `YYYY-M`, and a
formula's value field is `{CODE}-{formula}` with `_` for `.`. Every row carries `UNIXTIME`.

## Synthetic

`TP_TEST_CPI.json`, `TP_TEST_POLICY.json` and `TP_TEST_SURVEY.json` are made up, with clearly fake
series codes, to test edge cases (pre-2005 rows, empty and null values, date shapes). They are not
real TÜİK or TCMB figures.

## How tests serve them

`fixtureFetch()` in `tests/unit/pipeline-helpers.ts` answers each request with the items inside its
`startDate`..`endDate` (EVDS answers in ranges, and the pipeline asks in ranges under the 1000-row
cap), so a request for a range the file does not cover gets an empty `items` array.
