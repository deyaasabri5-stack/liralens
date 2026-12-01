# Synthetic Events (e2e fixture, Story 2.6)

**Fake Events, never real content.** These Events exist only so the e2e fixture build
(`LL_EVENTS_DIR=tests/fixtures/site-events/events`, see playwright.config.ts `FIXTURE_ENV`) can build and
test the standalone Event Summary page (`/{lang}/events/{id}/`). Every title is marked as a fixture ("Fixture:" / "Test verisi:"),
every source points at `example.org`, and the review flags are `true` only so the publication gate
lets them through in that build. They are never copied into `src/content/events/` and never read by
the default build. The Events live in `events/` (this README would fail the check). The fixture webServer runs `scripts/check-events.ts` on that directory (with
`LL_DATA_DIR=tests/fixtures/site-data`) before building, so each `rateDate` is a weekday that the
synthetic USD/TRY history publishes.

| Id                              | Case                                                                                   |
|---------------------------------|----------------------------------------------------------------------------------------|
| `2023-06-fixture-rate-decision` | normal, `scope: lira-wide`, TR + EN; sources listed official, data, news, official (shown official, official, news, data); inline citations |
| `2024-08-fixture-unclear-move`  | `causeUnclear: true`, `scope: lira-wide`, TR + EN: the body is not shown                |
| `2022-03-fixture-euro-move`     | `scope: pairs` with `EUR/TRY`, TR only: `/en/` is a fallback page                        |
