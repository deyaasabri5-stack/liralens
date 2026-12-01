# Synthetic site data (e2e fixture)

**Synthetic values, never real rates.** These files exist only so the e2e fixture build
(`LL_DATA_DIR=tests/fixtures/site-data LL_OUT_DIR=dist-fixtures`, see playwright.config.ts) can
show every Rate header state. They follow the AD-14 schemas (src/lib/data/schemas.ts) and are never
copied into `data/` or the default build.

| Pair    | Case                                   | Previous → latest (Rate Dates 26 → 27 Nov 2026) |
|---------|----------------------------------------|-------------------------------------------------|
| USD/TRY | direct, up (+2.1%)                     | 34.0 → 34.714                                   |
| EUR/TRY | direct, flat (0.0%)                    | 37.5 → 37.5                                     |
| GBP/TRY | ECB backup, derived through EUR, down  | 44.0 → 43.0                                     |
| JOD/TRY | derived from USD/TRY and the USD peg   | 34.0 / 0.709 → 34.714 / 0.709                   |
| AZN/TRY | direct, no previous Rate (no badge)    | — → 20.42                                       |
| SAR/TRY | direct, no previous Rate, an older Rate Date (26 Nov) for converter tests with differing dates | — → 9.25 (26 Nov 2026) |
| AED/TRY | direct, no previous Rate, dated Tue 27 Oct 2026 (before the 28–29 Oct Republic Day holidays) for the stale-banner holiday test | — → 9.45 (27 Oct 2026) |

**History (Story 2.1).** `rates/USD.json`, `EUR.json`, `GBP.json` and `JOD.json` also hold a synthetic
daily history for the History Chart, written by the committed, deterministic generator
`tests/fixtures/generate-history.mjs` (re-run it with `node tests/fixtures/generate-history.mjs`; never
edit those four files by hand). Compact JSON, one record per line. The last two records of each file
(the table above) and `latest.json` / `meta.json` are unchanged.

| Pair    | History                                                                                     |
|---------|---------------------------------------------------------------------------------------------|
| USD/TRY | every weekday from 2005-01-03, TCMB EVDS direct, with a 10-weekday outage 2015-03-02 … 2015-03-13 (drawn as a line break) |
| EUR/TRY | every weekday from 2005-01-03, TCMB EVDS direct                                             |
| GBP/TRY | every weekday from 2005-01-03, TCMB EVDS direct, then the two ECB-derived days (mixed-source caption) |
| JOD/TRY | every weekday from 2023-06-01, derived from the synthetic USD/TRY and the 0.709 peg ("Data from" caption) |

Every other pair is absent (keep at least KZT/TRY absent: the converter's no-rate test uses it), so its Currency page shows the "no data yet" state. `calendar/` is a
copy of `data/calendar/`.
