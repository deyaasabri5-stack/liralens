# ECB fixture: recorded

`exr-daily-eur.csv` is a **recorded** ECB data-API answer (agent-run live check of 2026-12-08, before
that day's ~16:00 CET publication), saved byte for byte:

```text
https://data-api.ecb.europa.eu/service/data/EXR/D.TRY+USD+GBP.EUR.SP00.A?startPeriod=2026-11-23&endPeriod=2026-12-08&format=csvdata&detail=dataonly
```

SDMX-CSV with `\r\n` line ends, columns `KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE`,
the TARGET working days 2026-11-23 to 2026-12-07 (no row for 2026-12-08 yet).

The test `fetch` (`tests/unit/pipeline-helpers.ts`) serves only the rows inside the request's
`startPeriod`..`endPeriod`, and answers an empty 200 when none match, as the live ECB does for a range
with no data (today before publication, a weekend). The ECB's documented "no results" 404 is covered
by its own tests.
