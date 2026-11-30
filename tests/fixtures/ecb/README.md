# ECB fixtures: SYNTHETIC

`exr-daily-eur.csv` is **synthetic, replace with a recorded response**. It is shaped like the
ECB data API's SDMX-CSV answer to `EXR/D.TRY+USD+GBP.EUR.SP00.A?format=csvdata&detail=dataonly`
(TARGET working days from 2026-11-23 to 2026-12-31, so no row for 2026-12-25), but the values are
made up. After the first live ECB check (see `pipeline/README.md`), replace it with a short recorded
response and re-run `npm test`.

The test `fetch` (`tests/unit/pipeline-helpers.ts`) serves only the rows inside the request's
`startPeriod`..`endPeriod`, and answers 404 when none match, as the ECB does.
