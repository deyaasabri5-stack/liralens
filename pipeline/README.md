# Pipeline

The pipeline is the only code that calls TCMB EVDS or the ECB, and (from Story 1.4) the only code
that writes `data/`. Constants live in `config.ts`; the currency list comes from
`src/lib/currencies.ts`.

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
