# Synthetic Upcoming Event notes (e2e fixture, Story 4.3)

**Synthetic, never real notes.** The fixture build points the `upcoming` collections at `upcoming/` here
(`LL_UPCOMING_DIR`, see playwright.config.ts) and joins them to
`tests/fixtures/site-data/calendar/events.json`, with the build clock pinned to Mon 30 Nov 2026
(Istanbul). They exist only so tests/e2e/ahead.spec.ts can check the What's Ahead page; they are never
built into dist/ (src/content.config.ts refuses `LL_UPCOMING_DIR` without another `LL_OUT_DIR`).

| Calendar id                | Notes                          | On the page                                   |
|----------------------------|--------------------------------|-----------------------------------------------|
| `tcmb-decision-2026-11-19` | TR + EN published              | absent: the date has passed                   |
| `cpi-release-2026-12-03`   | TR + EN published              | first row                                     |
| `tcmb-decision-2026-12-10` | TR + EN published              | second row (same day: rate decision first)    |
| `cpi-release-2026-12-10`   | TR + EN published              | third row                                     |
| `tcmb-decision-2027-01-21` | TR published, EN draft         | EN page shows the TR text with a notice       |
| `cpi-release-2027-02-03`   | EN published, TR draft         | TR page shows the EN text with a notice       |
| `tcmb-decision-2027-03-18` | TR + EN drafts                 | absent: no publishable note (D1)              |
