# Pipeline

The pipeline is the only code that calls TCMB EVDS or the ECB, and the only code that writes
`data/`. Constants live in `config.ts`; the currency list comes from `src/lib/currencies.ts`.

| File | Role |
| ---- | ---- |
| `evds.ts` | Shared EVDS helpers: URLs, `DD-MM-YYYY` dates, fetch with a 30 s timeout, response parsing, and `getEvdsRange()`, which asks in ranges under the EVDS3 1000-row cap (see "The EVDS3 row cap" below). Used by the probe and every fetcher. |
| `fetch-evds.ts` | `fetchEvdsSeries(code, deps)`: returns `{status:"ok",records}` or `{status:"unavailable",reason}`. Divides by the unit, rounds to 6 decimals, drops records before `FIRST_DATE` (2005-01-01, in `config.ts`), never writes files. Calls `assertVerifiedSeries()` first. |
| `ecb.ts` | ECB data-API helpers: the `EXR/D.TRY+USD+GBP.EUR.SP00.A` URL for a date range (currencies taken from the registry), fetch with a 30 s timeout, SDMX-CSV parsing. |
| `fetch-ecb.ts` | `fetchEcbRates(dates, deps)`: the ECB TRY, USD and GBP rates per EUR for the given dates, as `{status:"ok",records}` or `{status:"unavailable",reason}`. One request, none for no dates; never writes files. |
| `fetch-survey.ts` | `fetchSurveySeries(config, deps)` (Story 5.7): the TCMB Survey of Market Participants series (expected USD/TRY at year-end) as `survey-usd-try` Observations, `{status:"ok",observations}` or `{status:"unavailable",reason}`. Reuses the `evds.ts` helpers; throws while `SURVEY_USD_TRY` (`config.ts`) is not verified and on a 4xx; never writes files. |
| `fetch-series.ts` | `fetchOfficialSeries(config, deps)` (Story 6.4): an official Learn-chart series (`cpi-yoy` TÜİK CPI inflation, `policy-rate` TCMB policy rate) as Observations, `{status:"ok",observations}` or `{status:"unavailable",reason}`. Reuses the `evds.ts` helpers; normalises monthly `YYYY-M` dates to `YYYY-MM-01`, drops records before `FIRST_DATE`, skips null values; throws while the config (`CPI_YOY`, `POLICY_RATE` in `config.ts`) is not verified and on a 4xx; never writes files. |
| `validate.ts` | Pure validation: schema, value ≤ 0, duplicate or out-of-order dates, day-over-day change above 20% (unless reviewed). |
| `reviewed-moves.ts` / `reviewed-moves.json` | Schema-checked list of real historic moves above 20% allowed past the 20% rule. |
| `write.ts` | Deterministic JSON, the run lock and the all-or-nothing write (staging directory inside `data/`, then rename per file). The only file that writes into `data/`. |
| `events.ts` | `readPublishedEvents(dir)`: the published Events (≥1 language past the review gate) for the alerts; invalid Events are reported and ignored. |
| `marker-alerts.ts` | The GitHub client (`GITHUB_TOKEN`, `GITHUB_REPOSITORY`) and `openMarkerOwedIssues()`: one `marker-owed` issue per unexplained Large Move. Never throws. |
| `run.ts` | The orchestrator behind `npm run pipeline`. |

## Daily run: `npm run pipeline`

```sh
npm run pipeline
```

Reads `EVDS_KEY` from the shell or `lira-lens/.env` (the key goes only in the HTTP header `key` and
is never logged). Then, in order:

1. **Refuses** (exit 1, nothing fetched) while any EVDS series in `src/lib/currencies.ts` is
   `verified: false`, or when `EVDS_KEY` is missing. Then takes the lock `data/.pipeline.lock`
   (refuses if another run holds it) and refuses if a `data/.staging-*` directory exists (see
   "Interrupted write" below).
2. Fetches the full daily history (`FIRST_DATE` 2005-01-01, or a series' later `since` date, to today
   in Europe/Istanbul) of every Launch Currency with a direct EVDS series, in ranges of 900 days
   (see "The EVDS3 row cap" below). The registry `unit` is a **divisor**: stored value =
   raw ÷ unit (unit 100, raw 1234 → 12.34). Values are rounded to 6 decimal places.
   **If EVDS is unavailable** for any series (network error, timeout, HTTP 5xx, truncated response,
   unexpected body or no values) it logs the reason; all of EVDS then counts as unavailable for that
   run (later series are not requested) and the stored EVDS records of `data/rates/` are kept instead (if there are none, it writes nothing and exits 0). An HTTP **4xx** (bad
   key, wrong code) is a failure: exit 1, the status is printed (never the key).
3. Validates everything in memory. **Any rejection** prints `PAIR DATE: reason`, writes nothing and
   exits 1. A move above 20% in one day stops the pipeline unless it is a reviewed move (below).
   An EVDS history that would start later or end earlier than the stored EVDS records is also
   refused, so a short EVDS reply can never drop committed history (ECB records are not compared).
   A stored `data/rates/{CODE}.json` that is not valid JSON or fails its schema refuses the run.
4. Derives the pegged currencies (those with a `peg` in the registry) from USD/TRY with `derivePeg()`.
   Then fills missed EVDS days from the ECB (see "ECB backup" below).
   After the merge it derives the **Lira Basket** (Story 5.1, FR-20) with `deriveBasket()`:
   `BASKET/TRY` = the weighted sum of the component pairs (weights only in `src/lib/currencies.ts`,
   `basketWeight`), on dates where every component has a Rate from one source (never filled in, never
   mixed), from 2005-01-03, rounded like the pegs. EVDS dates give an EVDS Basket Rate (counted for
   Large Moves); dates where every component is ECB give an ECB Basket Rate (not counted). The Basket
   is never fetched (EVDS or ECB) and is rebuilt from its components on every run.
5. Writes `data/rates/{CODE}.json` (one per Launch Currency, plus `BASKET.json`), `data/latest.json`, `data/meta.json`,
   `data/derived/large-moves.json` and `data/derived/outlook-{code}.json` (see "Outlook files" below) all-or-nothing, then runs the marker-owed alerts (below). Output is deterministic (fixed key order, 2-space indent, trailing newline). When
   nothing changed, nothing is written, so `meta.json` `generatedAt` changes only with the content.
   Files are replaced one by one; in `data/rates/` only stale files of registry currencies are
   removed. `data/calendar/` and any other file are never touched.

### The EVDS3 row cap (checked live 2026-12-08)

EVDS3 answers a data request with **at most 1000 rows, the last 1000 of the range**, and then says
`totalCount: 1000`; nothing marks the reply as cut short. A daily series has one row per calendar
day (weekends come back with a `null` value), so one request for 2005..today silently returned only
the last ~2.7 years. Every EVDS query (rates, survey, CPI, policy rate, the probe) therefore goes
through `getEvdsRange()` in `evds.ts`:

- the range is split into consecutive ranges of `EVDS_CHUNK_DAYS` (900) calendar days, oldest first;
- a reply holding (or claiming) 1000 or more rows is split in half and asked again (a 1000-day range
  came back as exactly 1000 rows, the same answer as a capped one); a one-day range that still does
  is a truncation error, so the series counts as unavailable rather than losing rows;
- a row whose `Tarih` came in an earlier range is dropped (monthly rows repeat at range edges: a
  range ending 19 June and one starting 20 June both return month `YYYY-6`); repeats inside one
  reply are kept so validation still reports them;
- HTTP, network and non-JSON errors pass through unchanged, so the 4xx and outage rules above hold.

A full backfill makes about 9 requests per daily series and takes roughly 15 s on a good connection.

Exit codes: `0` written, unchanged, or nothing new because EVDS (and the ECB) were unavailable;
`1` refused, rejected or failed (including an EVDS 4xx, and an ECB client error, which still
lets the EVDS data be written first).

### ECB backup for missed EVDS days

When TCMB misses publishing days, EUR, USD, GBP and the pegged currencies are filled from the ECB
euro reference rates (`ECB_BASE_URL` in `config.ts`, free, no key) for **those days only**:

- For each pair with an `ecbFallback` in the registry, the missed days are
  `missedPublishingDates(latest EVDS date, data/calendar/tcmb.json, now)` (weekdays after the latest
  EVDS date, not Turkish holidays, today only after 16:30 Istanbul), kept only when they are also
  TARGET working days (`data/calendar/target.json`). No missed days → **no ECB request at all**.
- One request covers the first to the last of those dates:
  `EXR/D.TRY+USD+GBP.EUR.SP00.A?startPeriod=…&endPeriod=…&format=csvdata&detail=dataonly`.

| Currency | Stored as |
| --- | --- |
| EUR/TRY | ECB TRY per EUR: `source:"ECB"`, `method:"direct"`, `series:"EXR.D.TRY.EUR.SP00.A"` |
| USD/TRY | ECB TRY per EUR ÷ ECB USD per EUR: `method:"derived"`, `inputs:["ECB:EUR/TRY","ECB:EUR/USD"]` |
| GBP/TRY | ECB TRY per EUR ÷ ECB GBP per EUR: `method:"derived"`, `inputs:["ECB:EUR/TRY","ECB:EUR/GBP"]` |
| JOD, BHD, OMR | `derivePeg()` from the ECB USD/TRY (`inputs` keep the ECB chain) |
| SAR, AED, QAR, KWD, AZN, KZT, RUB | nothing (`ecbFallback: "none"`): they go stale |
| BASKET | never fetched: derived from the merged components on dates where all are ECB |

- **EVDS always wins.** When EVDS later publishes a date, its record replaces the ECB record for
  that date and the pegged records are recomputed from EVDS. That is the only overwrite allowed:
  stored ECB records for dates EVDS has not covered are kept, and never replaced by a newer ECB value.
- **EVDS down, ECB up:** the stored EVDS records are kept and the missed days are filled.
  **Both down:** nothing is written, exit 0.
- **A backup problem never blocks EVDS data.** Calendar missing or lacking a year, ECB unavailable
  (network, timeout, 5xx, HTTP 408 or 429, unexpected body) or failing: the reason is logged
  (`ECB backup skipped: …` or `ECB unavailable (…)`), the missed days stay unfilled and the EVDS data
  is still written. An ECB **404** is its answer for "no data yet": the days simply stay unfilled.
  Any other ECB **4xx** (400, 401, 403, …) is a bad request: the EVDS data is written, then the run
  exits 1 with the status printed.
- **Calendars are required.** `data/calendar/tcmb.json` and `data/calendar/target.json` must exist
  and must get next year's entry **before 1 January**. A missing file or year skips the ECB backup
  (logged) until it is added.
- `meta.json` lists, for each pair, the latest Rate Date per source (`TCMB_EVDS`, and `ECB` while
  the pair has an ECB record).

> **Live ECB check: done 2026-12-08 (agent-run).** The query for 2026-11-23..2026-12-08 answered
> HTTP 200 SDMX-CSV with `\r\n` line ends and the columns `KEY,FREQ,CURRENCY,CURRENCY_DENOM,EXR_TYPE,EXR_SUFFIX,TIME_PERIOD,OBS_VALUE`;
> the parser reads it, and it is now the recorded fixture `tests/fixtures/ecb/exr-daily-eur.csv`.
> A range with **no data yet** (that day before the ~16:00 CET publication, a weekend) is answered
> with an **empty HTTP 200** (0 bytes, `text/csv`), not 404: `fetch-ecb.ts` now treats an empty body
> as "no data yet" (no records), like a 404. One request for 25–26 December answered a 503 HTML page
> once (an outage, logged as `ECB unavailable`, as designed).

### Reviewed moves (the 20% rule)

A real day-over-day move above 20% (for example a crash day) stops every run until it is reviewed.
To allow it, add one entry to `pipeline/reviewed-moves.json` (it starts as `[]`):

```json
[
  {
    "pair": "XXX/TRY",
    "date": "YYYY-MM-DD",
    "reason": "One sentence on why the move is real.",
    "source": "URL or citation where it was checked"
  }
]
```

- `pair` and `date` are exactly what the rejection printed; `reason` and `source` must not be empty.
- Add an entry only after checking the move against a cited, independent source. Never add one just
  to make the run pass.
- The file is schema-checked on every run; an invalid file or a duplicate (pair, date) fails the run.
  Only the listed (pair, date) passes; every other jump still fails.

### Outlook files

Every write with fresh EVDS data also builds `data/derived/outlook-{code}.json` (code in lowercase)
for each registry entry with `outlook: true` (USD, EUR, GBP and the Lira Basket), in registry
order, with `buildOutlook()` in `src/lib/analytics/outlook.ts`. All numbers (windows, percentiles,
horizons, minimum sample, minimum separate periods, hit-rate thresholds, test periods) live only in
`BAND_CONFIG` there. Each file holds `{pair, asOf, noChange, horizons[]}`; per horizon: `days`,
`endDate` and `calendarIncomplete` (`horizonEndDate()` with `data/calendar/tcmb.json`), `lower` /
`upper` (or both `null`), the reported `window` and `windowDays`, `sampleSize`, the per-period
backtest `hitRate[]` (`{period, start, end, tested, hits, hitRate, separate, passed}`), the other
run as `retry` (or `null`) and `status` (`pass`, `caution` or `held`). Full precision, no midpoint
or forecast; pages only render these files. An Outlook file's `asOf`/`noChange` can trail
`latest.json`/`meta.json` (ECB-filled days, or kept files while EVDS is down), so pages must show
the Outlook's own `asOf`.

- Bands and the backtest use EVDS records only; `asOf` is the latest EVDS Rate Date.
- Backtest: every EVDS Rate Date in a test period is a start; the band uses only records up to it
  (no look-ahead) and the outcome is the EVDS record `days` records later. Starts without an
  outcome or with an insufficient band are skipped.
- Status: all periods pass on the standard window → `pass`; else all pass on the recent window →
  `pass` on `recent`; else the standard run is reported, `held` when a period is untested or below
  the held threshold, `caution` otherwise. No current band → `null` edges and `held`.
- Each file is validated against `OutlookFile` (`src/lib/data/schemas.ts`) before anything is
  written; a failure rejects the run, naming the file. A pair with no EVDS data gets no file (one
  log line).
- `calendar/tcmb.json` missing or invalid: one warning, and end dates count weekdays only
  (`calendarIncomplete: true`).
- EVDS unavailable: no Outlook file is built; the stored ones stay byte-identical (one log line) and
  the exit code is unaffected.

### Survey Marker series (Story 5.7, off)

After the Outlook files, the run builds `data/series/survey-usd-try.json` (`SeriesFile` of
`Observation`s in `src/lib/data/schemas.ts`) for the Survey Marker panel on the USD/TRY Outlook page.
**The step is still off:** `SURVEY_USD_TRY` in `config.ts` has `code: null, verified: false`. The
live query of 2026-12-08 found the series, `TP.BEK.S05.B.M` ("5B. (Median) Expectation of US Dollar
Rate in the Interbank Foreign Exchange Market by the End of the Current Year (TRY)", group
`bie_urbek`, monthly 2013-01 to 2026-11; the mean is `TP.BEK.S05.B.A`, the modified mean
`TP.PKAUO.S05.B.U`), but EVDS dates each survey by **month only** (`Tarih` "2026-11"), while this
step and the panel need the survey's day ("survey of 13 Nov 2026"). Turning it on needs a decision
first (overnight log, "Needs the user's attention"). `statistic` (`"median" | "mean"`, default `"median"` because the
planning docs do not say which; the value is `SURVEY_USD_TRY_STATISTIC` in
`src/lib/data/constants.ts`) decides whether the panel says "median" or "mean" of the answers. While `verified` is false the run logs one line, `survey step
disabled: series not confirmed`, fetches nothing and leaves any stored survey file alone (a `null`
`code` counts as disabled too). The step runs only on runs that reach the write step (step 7): an
early return before it (EVDS and the ECB both bringing nothing, no complete stored data, a rejected
rate series) skips it, with no log line. Its file counts as content for the unchanged check, so
`meta.json` `generatedAt` moves when only the survey changed.

Once verified: `fetchSurveySeries()` reads the series from EVDS (same key header and timeout); each
item with a value becomes `{series:"survey-usd-try", date, value, unit, source:"TCMB_SURVEY",
sourceLabel, surveyDate, targetDate}` (`unit` is TRY) with `date` = `surveyDate` = the item date and `targetDate` =
31 Dec of that year. The result is checked with `SeriesFile` and written with the other files.

- Unavailable (network, timeout, 5xx, no items, truncated, no values) or invalid data: the reason
  is logged, the stored survey file is kept, the exit code is unaffected.
- A 4xx (bad key or code): reported as an error, the stored survey file kept, the rates still
  written, and the run exits 1 (like an ECB client error).
- Survey values never reach `computeBands`, the backtest or the Outlook files.

### Learn chart series: CPI inflation and the policy rate (Story 6.4, on since 2026-12-08)

After the survey (step 7c), the run builds `data/series/cpi-yoy.json` (TÜİK annual CPI inflation,
source `TUIK_EVDS`, "TÜİK via TCMB EVDS") and `data/series/policy-rate.json` (the TCMB policy rate,
source `TCMB_EVDS`) for the Learn charts. Both are `SeriesFile`s of `Observation`s with
`unit: "percent"`; the schema (`OFFICIAL_SERIES` in `src/lib/data/schemas.ts`) also checks the
source, the value range (CPI −50…500, policy rate 0…200), dates on or after 2005-01-01, and for CPI
a first-of-month date: a `cpi-yoy` date is the reference month (its first day), not TÜİK's release
date. **Both are on** since the live EVDS query of 2026-12-08 (agent-run; details in the comments of
`CPI_YOY` and `POLICY_RATE` in `config.ts`):

| Series | EVDS code | Query | First Observation | What it is |
| --- | --- | --- | --- | --- |
| `cpi-yoy` | `TP.TUKFIY2025.GENEL` | `frequency=5&formulas=3`, from 2006-01-01 | 2006-01 (7.93) | TÜİK CPI index 2025=100; formula 3 = annual % change, matching TÜİK's figures (Oct 2022 85.51, Dec 2024 44.38, Dec 2025 30.89) |
| `policy-rate` | `TP.PY.P02.1H` | business days, from 2018-09-14, `changesOnly` | 2018-09-14 (24) | TCMB 1-week quotation (offer), equal to the one-week repo (policy) rate on every decision checked 2018–2025; 0 before 2018-09-14, so earlier decisions are not covered |

EVDS sends a formula's missing values as the string `"ND"` (read as no value). `changesOnly` keeps
the first value and each change, so the daily quote becomes one Observation per decision (its
effective date), the shape the Learn chart was designed for. With `verified: false` (or a `null`
`code`) a step is off: the run logs one line per series, `<id> step disabled: series not
confirmed`, fetches nothing and leaves any stored file alone. Like the survey, the step runs only on runs that reach the write step, and both files
count as content for the unchanged check.

When on: `fetchOfficialSeries()` asks EVDS from `FIRST_DATE` (or the later `earliestDate`), in ranges under the row cap, with
the optional `frequency` (monthly = 5, daily = 1) and `formulas` parameters (CPI may be an index
that needs the annual-%-change formula; with a formula the value field is read as `{CODE}-{formula}`,
confirmed live 2026-12-08, e.g. `TP_TUKFIY2025_GENEL-3`). Item dates `DD-MM-YYYY` become ISO, monthly `YYYY-M` / `YYYY-MM` become `YYYY-MM-01`,
and any other date is kept so validation reports it. Records before 2005-01-01 are dropped; items
without a value are skipped (nothing is invented or interpolated).

Each series is all or nothing, and **never changes the exit code** (a non-zero exit stops
`data-refresh.yml` before its commit, which would block the daily rates):

- Unavailable (network, timeout, 5xx, no items, truncated, no values): one log line, the stored file
  kept byte-identical.
- Invalid data (schema, duplicate or out-of-order date, non-numeric or out-of-range value) or a 4xx
  (bad key or code): one line on the error channel naming the series and the reason, the stored file
  kept byte-identical.
- In every case the rates and the other series are still written.

### Large Moves and marker-owed issues

Every write also builds `data/derived/large-moves.json` (`{pair, date, pctChange}[]`, `pctChange` in
percent points rounded to 4 decimals, registry pair order then date; `[]` when there are none). It
is part of the same all-or-nothing write and the same "unchanged" check, and is validated against
`LargeMovesFile` in `src/lib/data/schemas.ts` (the build then copies it to `/data/derived/`).
The rules live in `src/lib/analytics/largeMoves.ts`:

- A daily change counts only when the day and the previous Rate Date are both EVDS records (pegs
  derived from EVDS USD count); any ECB record excludes the change on both sides.
- The threshold per pair is the nearest-rank 95th percentile of the counted absolute changes; a
  Large Move is strictly above it. Fewer than 20 counted changes → no Large Moves for that pair.
- `explainingEvent(move, events)` is the only matcher: a published Event with `rateDate` equal to
  the move's date and either `scope: lira-wide` or the move's pair in `pairs`.

After a write **or** an unchanged run (never after a rejection or failure, and not after a run
that returns early because neither EVDS nor the ECB brought anything new; the next successful run
catches up, and dedup keeps it from opening an issue twice), each Large Move dated
after `MARKER_ALERTS_FROM` (`config.ts`) that no published Event explains gets one GitHub issue
titled `Marker owed: USD/TRY 2026-11-27` with the label `marker-owed` (GitHub creates the label on
first use). The body gives the pair, the change, the target date (Rate Date + 7 calendar days) and
a checklist: write the Event (or a `causeUnclear: true` Event with sources), fact-check,
language-review, then a PR with `Closes #<issue>` merged by the target date.

- **Dedup** is by exact title against every issue (open and closed) with the label, so a closed
  issue is never reopened or duplicated. At most `MAX_MARKER_ISSUES_PER_RUN` (20) new issues per run;
  the rest are logged and opened on the next run. The first failed create (401, 403, 429…) stops the
run and defers every remaining title. Each GitHub call times out after 15 s and the issue list reads
at most 10 pages, so a hanging GitHub cannot outlast the refresh job.
- **Not for the Lira Basket:** BASKET/TRY Large Moves stay in `large-moves.json` but never open an
  issue (`NO_MARKER_PAIRS` in `marker-alerts.ts`, user decision 2026-12-07): no Event can name
  BASKET/TRY, and the same day already owes USD/TRY and EUR/TRY markers.
- **Off** while `MARKER_ALERTS_FROM` is `null` (as shipped): one log line per run. Set it to the
  launch date once the launch Events are in; only moves strictly after it alert.
- **Skipped** (one log line) without `GITHUB_TOKEN` and `GITHUB_REPOSITORY`. In `data-refresh.yml`
  the refresh job has `issues: write` and passes `GITHUB_TOKEN` to the pipeline step; Actions sets
  `GITHUB_REPOSITORY`. The token goes only in the `Authorization` header and is never logged.
- **A GitHub failure never fails the refresh:** it is logged and the exit code is unchanged.

**Passed calendar events (Story 4.7).** On the same paths (after a write or an unchanged run), after
the Large Move step and in its own try/catch, the pipeline reads `data/calendar/events.json` (never
writes it) and opens one `marker-owed` issue per TCMB rate decision or TÜİK CPI release dated before
today (Istanbul) and at most 30 days old (`CALENDAR_WINDOW_DAYS`; exactly 30 days old still counts,
today's date does not yet) that has no published Event whose id equals the calendar id
(`openCalendarMarkerIssues`). A published Event with the calendar id only stops the pipeline from
opening the issue; an issue already open is closed by the Event PR's `Closes #<n>` as usual. The title is `Marker owed: {id}` (e.g.
`Marker owed: tcmb-decision-2026-12-10`), so its last date is the event date and the overdue check
below reads it unchanged. The body gives the type, the date, the official URL, the target date
(event date + 7 calendar days), the folder to use (`src/content/events/{id}/`, the calendar id) and
the same checklist. Same dedup, cap and stop-on-first-failure rules as above. It is **independent of
`MARKER_ALERTS_FROM`** (its own 30-day window keeps it from filing old dates). A missing or invalid
calendar means the step does nothing (one log line); no client means one skip line; a GitHub failure
is logged and never changes the exit code. The published Events are read once for both steps.

The checklist is `MARKER_CHECKLIST` (`marker-alerts.ts`), the same list as the **Marker owed** issue
template (`.github/ISSUE_TEMPLATE/marker-owed.md`); the routine around it is in
[`docs/marker-routine.md`](../docs/marker-routine.md).

### Overdue marker-owed issues

On every run that takes the lock (written, unchanged, nothing new, rejected or failed), the pipeline
also checks the **open** `marker-owed` issues (`marker-overdue.ts`), whether opened by the pipeline or
by hand from the template. The Rate Date of an issue is the last `YYYY-MM-DD` in its title, or the
UTC date it was created when the title has none. An issue is overdue when today (Istanbul) is after
its target date (Rate Date + 7 calendar days; the target day itself is still on time). Each overdue
issue gets the label `overdue` first, then one comment with its target date and a link to the
routine. The label is the dedup key: a labelled issue is skipped, and a failed comment is logged and
never retried. At most `MAX_MARKER_ISSUES_PER_RUN` (20) issues per run; the first failure stops the
run and the rest are handled on the next one. The check ignores `MARKER_ALERTS_FROM` (it only touches
issues that already exist), is skipped with one log line without a GitHub client, and never changes
the exit code.

### Interrupted write

Writes go through `data/.staging-*` (new files plus backups of the replaced ones in `old/`). If a run
dies mid-swap or an undo fails, that directory stays and the next run refuses to start. Inspect it,
restore any missing file from its `old/` folder, delete the staging directory and re-run. A leftover
`data/.pipeline.lock` with no run active means a run crashed: delete it.

Tests run against synthetic fixtures in `tests/fixtures/evds/` and `tests/fixtures/ecb/` and never
call the network.

## First backfill (done 2026-12-08, agent-run)

`npm run pipeline` with the live key wrote 23 files (14 pairs, latest EVDS date 2026-12-08, 2,926
Large Moves, `cpi-yoy.json` and `policy-rate.json`) in about 15 s. The only moves the 20% check
rejected were on **2021-12-22** (−25% for every pair quoted then: the lira's rally after the
FX-protected deposit announcement of the evening of 20 Dec 2021); they are in
`reviewed-moves.json` with sources. No move was rejected for KZT (EVDS has KZT only from
2025-11-03), RUB in 2022, or USD/TRY in 2018.

| Pair | First Rate Date | Last | Records | Why it starts there |
| --- | --- | --- | --- | --- |
| USD, EUR, GBP, SAR, KWD | 2005-01-03 | 2026-12-08 | 5,518 | first trading day of the new lira |
| JOD, BHD, OMR (pegs), BASKET | 2005-01-03 | 2026-12-08 | 5,518 | derived from USD (and EUR) |
| RUB | 2010-04-12 | 2026-12-08 | 4,188 | EVDS series start |
| QAR | 2018-07-02 | 2026-12-08 | 2,115 | EVDS has one stray `0` on 2013-08-19, then nothing until 2018-07-02; the registry's `since` drops it |
| AED | 2021-12-21 | 2026-12-08 | 1,249 | EVDS series start |
| AZN | 2021-12-22 | 2026-12-08 | 1,248 | EVDS series start |
| KZT | 2025-11-03 | 2026-12-08 | 277 | EVDS series start (the real start, not the cap: the series metadata says `START_DATE` 03-11-2025) |

The EVDS fixtures in `tests/fixtures/evds/` are now short recorded answers (see its README); the
three `TP_TEST_*` edge-case fixtures stay synthetic and say so.

### How EVDS dates a Rate (checked live 2026-12-08: read before trusting a Rate Date)

EVDS dates each indicative rate by the **working day it applies to**, which is the working day
**after** TCMB announces it at 15:30. TCMB's `today.xml` bulletin dated 07.12.2026 (No. 2026/230)
has USD buying 50.9287; EVDS stores 50.9287 under **08-12-2026**, and it was already there at 15:01
Istanbul time on 8 December, before that day's announcement. The same shift shows in history: the
crash day Fri 10 Aug 2018 is EVDS 13-08-2018 (+10.0%), and the 20 Dec 2021 evening announcement shows
on EVDS 22-12-2021. A rate announced on a half-day eve does not exist (the half day ends before
15:30), which is why EVDS has a Rate on every eve but a third-party list of bulletins does not.
Consequences are listed in the overnight log ("Needs the user's attention"); the code is unchanged.

## EVDS3 live probe

> **Status: done 2026-12-08 (agent-run, results below).** Every `evdsSeries` entry in
> `src/lib/currencies.ts` keeps the pattern `TP.DK.{CODE}.A`, unit 1, now `verified: true`; the base
> URL in `config.ts` is confirmed.

What it checks, for every Launch Currency with a direct EVDS series (USD, EUR, GBP, AZN, RUB, KZT,
SAR, AED, QAR, KWD):

- the series code answers at the EVDS3 base URL;
- the series name (read the unit from it, e.g. "1 unit" vs "100 units");
- the earliest date with a value (walking the history oldest first in ranges under the 1000-row
  cap, stopping at the first value);
- that USD, EUR and GBP daily history reaches back to at least 2005-01-03 (NFR-C7).

### How to run

1. Get a free key from your EVDS account (`evds3.tcmb.gov.tr`, profile → API key).
2. Create `lira-lens/.env` (gitignored, never committed):

   ```sh
   EVDS_KEY=your-key-here
   ```

   or export `EVDS_KEY` in the shell instead.
3. Run:

   ```sh
   npm run probe:evds
   ```

The key is sent only in the HTTP header `key` and is never printed. Each request times out after
30 s. A row marked `CHECK UNIT` has no name or a name with a multiplier other than 1 (EVDS writes it
before the currency name, e.g. "(JPY) 100 Japanese Yen"): confirm the unit by hand. EVDS names
never say "1 unit"; a name without a multiplier is per 1 unit. Exit codes: `0` all checks pass, `1` no key, nothing probed or a series failed,
`2` the 2005 history check failed.

### After the run

1. Copy the printed table below and fill in the query date.
2. In `src/lib/currencies.ts`, correct any series code or unit that differs and set
   `verified: true` on each confirmed entry. Confirm or correct `EVDS_BASE_URL` in `config.ts`.
3. If any check fails, write down what was found here and decide how to proceed before closing
   Story 1.2.

### Results

Query date: **2026-12-08** (agent-run with the user's key; agent-observed, not independently reviewed).
`npm run probe:evds` exit code 0.

| Currency | Series | Name | Unit check | Earliest date | Earliest value | Problem |
| -------- | ------ | ---- | ---------- | ------------- | -------------- | ------- |
| USD | TP.DK.USD.A | (USD) US Dollar (Buying) (Archive) | ok (per 1) | 1990-01-02 | 2311.37 | |
| EUR | TP.DK.EUR.A | (EUR) Euro (Buying) (Archive) | ok (per 1) | 1999-01-04 | 366190 | |
| GBP | TP.DK.GBP.A | (GBP) Pound Sterling (Buying) (Archive) | ok (per 1) | 1990-01-02 | 3730.54 | |
| AZN | TP.DK.AZN.A | (AZN) Azerbaijan New Manat (Buying) (Archive) | ok (per 1) | 2021-12-22 | 7.5704 | |
| RUB | TP.DK.RUB.A | (RUB) Russia Rouble (Buying) (Archive) | ok (per 1) | 2010-04-12 | 0.05022 | |
| KZT | TP.DK.KZT.A | (KZT) Kazakhstan Tenge (Buying) (Archive) | ok (per 1) | 2025-11-03 | 0.07861 | |
| SAR | TP.DK.SAR.A | (SAR) S.Arabian Riyal (Buying) (Archive) | ok (per 1) | 1990-01-02 | 616.43 | |
| AED | TP.DK.AED.A | (AED) UAE Dirham (Buying) (Archive) | ok (per 1) | 2021-12-21 | 4.7304 | |
| QAR | TP.DK.QAR.A | (QAR) Qatar Rial (Buying) (Archive) | ok (per 1) | 2013-08-19 | 0 | a lone 0, then no value until 2018-07-02 (1.2456): registry `since: "2018-07-02"` |
| KWD | TP.DK.KWD.A | (KWD) Kuwait Dinar (Buying) (Archive) | ok (per 1) | 1990-01-02 | 7924.6 | |

Values before 2005 are in old lira (e.g. USD 2311.37 in 1990); the pipeline stores from 2005-01-01.

History check (USD, EUR, GBP from 2005-01-03): **pass**. USD/TRY on 2005-01-03 is 1.3363.

Notes from the same session:

- **Units.** Per 1 unit for all ten: the names carry no multiplier, while the same data group writes
  one where it applies ("(JPY) 100 Japanese Yen", "(IRR) 100 Iranian Riyal"); recent values are
  plausible per 1 unit (RUB 0.61, KZT 0.110, KWD 163.6 on 2026-12-08). The earlier "CHECK UNIT" flags
  came from the probe expecting the words "1 unit", which EVDS never uses.
- **"(Archive)".** These codes are in data group `bie_dkdovizgn`, named "(Archive)", but every one
  runs to today (`END_DATE` 08-12-2026). The current group `bie_dkdovytl` ("Exchange Rates") has
  `TP.DK.{CODE}.A.YTL` with the same values on every date from 2005, except that it repeats the
  31 Aug 2017 rate on three days TCMB did not publish (30 Aug, 1 and 4 Sep 2017; the archive codes
  leave them empty). The archive codes are kept; if TCMB stops them, switch to `.A.YTL` and drop
  those three dates.
- **Earlier "earliest 2024-03-14".** That was the 1000-row cap (one request for 1990..today), not
  the series start; fixed in every query (see "The EVDS3 row cap").
- **KZT.** 2025-11-03 is the real start: the series metadata says so, and the chunked query finds no
  earlier value.
- **`EVDS_BASE_URL`** `https://evds3.tcmb.gov.tr/igmevdsms-dis/` answers for data, `serieList`,
  `datagroups` and `categories`; confirmed.
- **Half-day eves.** EVDS has a Rate on every weekday eve from 2021 to 2026 (13 checked), so the eves
  were removed from `data/calendar/tcmb.json` (details in `data/calendar/README.md`).
