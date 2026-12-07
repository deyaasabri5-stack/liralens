# Event check fixtures (Story 2.4)

Synthetic, for tests/unit/event-*.test.ts only. Nothing here is a real Event or a real Rate:
`data/rates/USD.json` holds made-up values (all 1) on a few 2019 dates, one of them ECB so the
TCMB_EVDS filter is exercised. `data/calendar/tcmb.json` is a copy of the 2026–2027 TCMB calendar.

- `valid/`: every Event passes (`EVENTS_DIR=valid`, `LL_DATA_DIR=data`: exit 0).
- `invalid/`: each Event breaks one rule, named by its id. `street-figure-en`, `street-figure-tr` and `street-figure-title` (Story 6.8) give
  synthetic street-rate figures for a restricted currency, which the street-rate lint rejects.
- `data-no-usd/`: no rates/USD.json, so the 2019 Events in `valid/` are skipped with a warning.
