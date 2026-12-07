# Synthetic Events (e2e fixture, Stories 2.6–2.8)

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
| `2023-06-fixture-rate-decision` | normal, `scope: lira-wide`, TR + EN; sources listed official, data, news, official (shown official, official, news, data); inline citations; two dated corrections (2026-10-12, 2026-11-20, Story 3.8) |
| `2024-08-fixture-unclear-move`  | `causeUnclear: true`, `scope: lira-wide`, TR + EN + reviewed fixture AR and RU (Stories 7.9, 7.10): the body is not shown |
| `2022-03-fixture-euro-move`     | `scope: pairs` with `EUR/TRY`, TR only: `/en/` is a fallback page                        |
| `2025-03-fixture-rate-decision` | `type: tcmb-decision`, `scope: pairs` with `USD/TRY`, TR + EN + reviewed fixture AR and RU (Stories 7.9, 7.10), 2025-03-10: with the next two, a marker cluster on USD/TRY 5Y (Story 2.8) |
| `2025-03-fixture-cpi-release`   | `type: cpi-release`, `scope: pairs` with `USD/TRY`, TR + EN, 2025-03-17 (cluster member)  |
| `2025-03-fixture-other`         | `type: other`, `scope: pairs` with `USD/TRY`, TR + EN, 2025-03-24 (cluster member)        |

Story 7.9: the two fixture `ar.md` files are agent-written fixture translations, marked reviewed (with
`reviewedAgainst`) only so the fixture build renders native Arabic; their sources carry `lang: en`.
Story 7.10 adds reviewed fixture `ru.md` files to the same two Events, on the same terms (native Russian).
`2023-06-fixture-rate-decision` stays without `ar.md` and `ru.md`: it is the Arabic and Russian fallback case.
