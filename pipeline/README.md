# Pipeline

The pipeline is the only code that calls TCMB EVDS or the ECB, and the only code that writes
`data/`. Constants live in `config.ts`; the currency list comes from `src/lib/currencies.ts`.

| File | Role |
| ---- | ---- |
| `evds.ts` | Shared EVDS helpers: URLs, `DD-MM-YYYY` dates, fetch with a 30 s timeout, response parsing. Used by the probe and the fetcher. |
| `fetch-evds.ts` | `fetchEvdsSeries(code, deps)`: returns `{status:"ok",records}` or `{status:"unavailable",reason}`. Divides by the unit, rounds to 6 decimals, drops records before `FIRST_DATE` (2005-01-01, in `config.ts`), never writes files. Calls `assertVerifiedSeries()` first. |
| `validate.ts` | Pure validation: schema, value ≤ 0, duplicate or out-of-order dates, day-over-day change above 20% (unless reviewed). |
| `reviewed-moves.ts` / `reviewed-moves.json` | Schema-checked list of real historic moves above 20% allowed past the 20% rule. |
| `write.ts` | Deterministic JSON, the run lock and the all-or-nothing write (staging directory inside `data/`, then rename per file). The only file that writes into `data/`. |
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
2. Fetches the full daily history (`FIRST_DATE` 2005-01-01 to today in Europe/Istanbul) of every
   Launch Currency with a direct EVDS series. The registry `unit` is a **divisor**: stored value =
   raw ÷ unit (unit 100, raw 1234 → 12.34). Values are rounded to 6 decimal places.
   **If EVDS is unavailable** for any series (network error, timeout, HTTP 5xx, truncated response,
   unexpected body or no values) it logs the reason, writes nothing and exits 0. An HTTP **4xx**
   (bad key, wrong code) is a failure: exit 1, the status is printed (never the key).
3. Validates everything in memory. **Any rejection** prints `PAIR DATE: reason`, writes nothing and
   exits 1. A move above 20% in one day stops the pipeline unless it is a reviewed move (below).
   A series that would start later or end earlier than the stored `data/rates/{CODE}.json` is also
   refused, so a short EVDS reply can never drop committed history.
4. Derives the pegged currencies (those with a `peg` in the registry) from USD/TRY with `derivePeg()`.
5. Writes `data/rates/{CODE}.json` (one per Launch Currency), `data/latest.json` and `data/meta.json`
   all-or-nothing. Output is deterministic (fixed key order, 2-space indent, trailing newline). When
   nothing changed, nothing is written, so `meta.json` `generatedAt` changes only with the content.
   Files are replaced one by one; in `data/rates/` only stale files of registry currencies are
   removed. `data/calendar/` and any other file are never touched.

Exit codes: `0` written, unchanged or EVDS unavailable; `1` refused, rejected or failed.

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

### Interrupted write

Writes go through `data/.staging-*` (new files plus backups of the replaced ones in `old/`). If a run
dies mid-swap or an undo fails, that directory stays and the next run refuses to start. Inspect it,
restore any missing file from its `old/` folder, delete the staging directory and re-run. A leftover
`data/.pipeline.lock` with no run active means a run crashed: delete it.

Tests run against synthetic fixtures in `tests/fixtures/evds/` and never call the network.

## First backfill (pending)

> **Status: pending, blocked on the live probe.** No `data/rates` files are committed yet. Once the
> probe below has run and every series is `verified: true`:
>
> 1. `npm run pipeline` locally with the key in `.env`.
> 2. Check the output: every pair starts at or after 2005-01-03 and `latest.json` shows the last
>    EVDS publishing day. If the 20% check rejects a real historical move, record the date and
>    decide how to proceed before committing anything.
> 3. Replace the synthetic fixtures in `tests/fixtures/evds/` with short recorded responses (with
>    the key removed) and re-run `npm test`.
> 4. Commit `data/rates/`, `data/latest.json` and `data/meta.json` exactly as written by the pipeline
>    (never hand-edit them).

## EVDS3 live probe

> **Status: pending.** No EVDS key was available when Story 1.2 was built (2026-11-30). Every
> `evdsSeries` entry in `src/lib/currencies.ts` uses the researched pattern `TP.DK.{CODE}.A` with
> unit 1 and carries `verified: false`. The base URL in `config.ts` is likewise unconfirmed.
> Run the probe and fill in the table below **before Story 1.4 fetches real data**.

What it checks, for every Launch Currency with a direct EVDS series (USD, EUR, GBP, AZN, RUB, KZT,
SAR, AED, QAR, KWD):

- the series code answers at the EVDS3 base URL;
- the series name (read the unit from it, e.g. "1 unit" vs "100 units");
- the earliest date with a value;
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
30 s. A row marked `CHECK UNIT` has a series name that does not clearly say "1 unit": confirm the
multiplier by hand. Exit codes: `0` all checks pass, `1` no key, nothing probed or a series failed,
`2` the 2005 history check failed.

### After the run

1. Copy the printed table below and fill in the query date.
2. In `src/lib/currencies.ts`, correct any series code or unit that differs and set
   `verified: true` on each confirmed entry. Confirm or correct `EVDS_BASE_URL` in `config.ts`.
3. If any check fails, write down what was found here and decide how to proceed before closing
   Story 1.2.

### Results

Query date: _not yet run_

| Currency | Series | Name | Unit check | Earliest date | Earliest value | Problem |
| -------- | ------ | ---- | ---------- | ------------- | -------------- | ------- |
|          |        |      |            |               |                |         |

History check (USD, EUR, GBP from 2005-01-03): _not yet run_
