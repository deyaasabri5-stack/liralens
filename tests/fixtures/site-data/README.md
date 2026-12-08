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
| BASKET/TRY | Lira Basket (Story 5.1), derived: 50% USD + 50% EUR, TCMB EVDS | 35.75 → 36.107                |
| AZN/TRY | direct, no previous Rate (no badge)    | — → 20.42                                       |
| SAR/TRY | direct, no previous Rate, an older Rate Date (26 Nov) for converter tests with differing dates | — → 9.25 (26 Nov 2026) |
| AED/TRY | direct, no previous Rate, dated Tue 27 Oct 2026 (before the 28–29 Oct Republic Day holidays) for the stale-banner holiday test | — → 9.45 (27 Oct 2026) |

**History (Story 2.1).** `rates/USD.json`, `EUR.json`, `GBP.json` and `JOD.json` also hold a synthetic
daily history for the History Chart, written by the committed, deterministic generator
`tests/fixtures/generate-history.mjs` (re-run it with `node tests/fixtures/generate-history.mjs`; never
edit those files by hand). Compact JSON, one record per line. The last two records of each file
(the table above) are fixed. `rates/BASKET.json` (Story 5.1) is computed by the same generator from
`USD.json` and `EUR.json` with the real `deriveBasket()` and registry weights (6 decimals, like the
pipeline); the generator also writes the `BASKET/TRY` entries of `latest.json` and `meta.json` (after
GBP/TRY) and leaves the rest of those two files untouched.

| Pair    | History                                                                                     |
|---------|---------------------------------------------------------------------------------------------|
| USD/TRY | every weekday from 2005-01-03, TCMB EVDS direct, with a 10-weekday outage 2015-03-02 … 2015-03-13 (drawn as a line break) |
| EUR/TRY | every weekday from 2005-01-03, TCMB EVDS direct                                             |
| GBP/TRY | every weekday from 2005-01-03, TCMB EVDS direct, then the two ECB-derived days (mixed-source caption) |
| JOD/TRY | every weekday from 2023-06-01, derived from the synthetic USD/TRY and the 0.709 peg ("Data from" caption) |
| BASKET/TRY | every date where both USD/TRY and EUR/TRY have an EVDS Rate (so the USD outage is a gap too) |

Every other pair is absent (keep at least KZT/TRY absent: the converter's no-rate test uses it), so its Currency page shows the "no data yet" state. `calendar/tcmb.json` and
`calendar/target.json` are copies of `data/calendar/`; `calendar/events.json` is a synthetic Upcoming Event
calendar for the What's Ahead page (Story 4.3; see tests/fixtures/site-upcoming/README.md).

**Large Moves (Story 2.9).** `derived/large-moves.json` is hand-written and synthetic: it is **not**
computed from the synthetic history above (its `pctChange` values are made up and the dates are not
the history's largest changes). It exists only so the History Chart's crosshair lookup can be tested
(tests/e2e/large-moves.spec.ts); it follows `LargeMovesFile`, by registry pair order then date.

| Pair    | Rate Date  | Case                                                                    |
|---------|------------|-------------------------------------------------------------------------|
| USD/TRY | 2023-06-22 | explained by a lira-wide fixture Event (2023-06-fixture-rate-decision)  |
| USD/TRY | 2024-08-05 | explained by a cause-unclear fixture Event (2024-08-fixture-unclear-move) |
| USD/TRY | 2025-03-10 | explained by a USD/TRY-only fixture Event (2025-03-fixture-rate-decision) |
| USD/TRY | 2026-11-24 | unexplained: the crosshair says "No explanation recorded yet for this move." |
| EUR/TRY | 2026-11-23 | unexplained, another pair: nothing on the USD/TRY chart                 |

**Outlook files (Story 5.4).** `derived/outlook-{usd,eur,gbp,basket}.json` are written by the committed,
deterministic generator `tests/fixtures/generate-outlook.mjs` (re-run it with
`node tests/fixtures/generate-outlook.mjs` after `generate-history.mjs`; never edit those files by hand).
It runs the real `buildOutlook()` with `BAND_CONFIG` on the synthetic histories above and the fixture
`calendar/tcmb.json`, for every registry entry with `outlook: true`, and checks each file with
`OutlookFile`. They feed the Sources & Method backtest tables (and its build gate).

One **documented synthetic override** (a list, `HELD` in the generator): the synthetic history never
yields a period below the held threshold, so each listed horizon has one period of the reported run
(2021, or 2018 for BASKET/TRY 60) hits lowered to just below `heldBelow` (`passed: false`) and its status set to `held`. Its retry run is
kept as built. The list: GBP/TRY 60 trading days (Story 5.4: a pair with caution and held) and EUR/TRY
20 trading days (Story 5.6: the Outlook page falls back from 20 to 5 trading days), and all three
BASKET/TRY horizons (user decision 2026-12-07: one all-held Outlook page, showing the all-held
explanation text).

| Pair       | 5 trading days                                                         | 20 trading days                                           | 60 trading days                                                      |
|------------|------------------------------------------------------------------------|-----------------------------------------------------------|----------------------------------------------------------------------|
| USD/TRY    | pass (standard)                                                        | pass (standard)                                           | pass (standard)                                                      |
| EUR/TRY    | pass (standard)                                                        | **held** (override: 2021 below `heldBelow`; no retry run) | pass (standard)                                                      |
| GBP/TRY    | pass with the recent window (the failed standard run is the retry row) | caution (2021 out of range; recent retry shown)           | **held** (override: 2021 below `heldBelow`; recent retry not tested) |
| BASKET/TRY | **held** (override: 2021 below `heldBelow`)                            | **held** (override: 2021 below `heldBelow`)               | **held** (override: 2018 below `heldBelow`; recent retry not tested) |

GBP/TRY's Outlook is as of 25 Nov 2026, its last EVDS Rate Date (its last two records are ECB-derived).

**Survey Marker (Story 5.7).** `series/survey-usd-try.json` is hand-written and **synthetic, not real
TCMB figures**: the values (41.2 and 42.5) and the survey months (September and November 2026, dated on their first day as EVDS dates surveys by month) are made up.
It follows `SeriesFile` (`src/lib/data/schemas.ts`) and exists only so the fixture build shows the
Survey Marker panel on the USD/TRY Outlook (tests/e2e/outlook.spec.ts). The latest record's target
date is 2026-12-31, after the fixture build's clock (2026-11-30), so the panel is shown.

| Survey date | Value (TRY) | Target date |
|-------------|-------------|-------------|
| 2026-09-01  | 41.2        | 2026-12-31  |
| 2026-11-01  | 42.5        | 2026-12-31  |

**Learn chart series (Story 6.4).** `series/cpi-yoy.json` and `series/policy-rate.json` are
hand-written and **synthetic, not real TÜİK or TCMB figures**: every value and every policy-rate
decision date below is made up, and the values are round, stepped numbers so they cannot pass as
real data. They follow `SeriesFile` and the per-series rules in
`src/lib/data/schemas.ts` (`OFFICIAL_SERIES`) and exist so the fixture build publishes
`/data/series/cpi-yoy.json` and `/data/series/policy-rate.json` (tests/e2e/currency.spec.ts) and so
Story 6.5's Learn charts have data to draw. The pipeline's own synthetic EVDS fixtures use the fake
codes `TP.TEST.CPI` and `TP.TEST.POLICY` (tests/fixtures/evds/).

| File                      | Source       | Dates                                                    | Values (percent)          |
|---------------------------|--------------|----------------------------------------------------------|---------------------------|
| `series/cpi-yoy.json`     | `TUIK_EVDS`  | monthly, first of each month, 2025-12-01 … 2026-11-01    | stepped by 2.5: 30.0 down to 10.0, then up to 17.5 |
| `series/policy-rate.json` | `TCMB_EVDS`  | 9 made-up decision dates, 2025-12-11 … 2026-11-27        | stepped by 2.5: 10.0 up to 20.0, then down to 10.0 |
