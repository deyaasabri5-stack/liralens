# Upcoming note check fixtures (Story 4.2)

Synthetic, for tests/unit/upcoming-*.test.ts only. Nothing here is a real note or a real Rate. The
tests pin the clock to 2026-12-01 (Istanbul).

- `data/calendar/events.json`: one past entry (no note), `cpi-release-2026-12-03` and
  `tcmb-decision-2026-12-10` (future).
- `data-extra/`: the same plus `tcmb-decision-2027-01-21`, a future entry with no note folder.
- `valid/`: passes with `data/`: CPI drafts only (warning "unpublished"), the rate decision published
  in EN only (TR and AR drafts; the AR draft gets only the language-independent rules), and an orphan note (warning).
- `invalid/`: each folder breaks one rule, named by its id. `street-figure-en` and `street-figure-tr` (Story 6.8) give
  synthetic street-rate figures for a restricted currency, which the street-rate lint rejects.
- `i18n-bad/`: locale JSON whose `Ahead.*` strings break the no-prediction lint (`LL_I18N_DIR`).
