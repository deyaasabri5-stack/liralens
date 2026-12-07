# Learn Article e2e fixtures (Story 6.1, Story 6.3, Story 6.6, Story 6.7, Story 6.8, Story 7.11)

For the Playwright fixture build only (`LL_LEARN_DIR=tests/fixtures/site-learn/learn` in
playwright.config.ts). The review flags are set only so the templates can be tested. Never copy
anything here into src/content/learn.

Reviewed copies of the real Articles (Story 6.3, Story 6.6, Story 6.7, Story 6.8), for the fixture build only. Each has the same
`meta.yaml` and the same title, description and body as src/content/learn/{id}/, with
`factChecked: true` and `languageReviewed: true` so the fixture build publishes them;
tests/unit/learn-articles.test.ts keeps them identical (Story 7.11: including the source `lang` of
every meta.yaml source). They have no ar.md or ru.md. The real Articles stay unreviewed and
unpublished until the human review steps.

- `what-moves-a-currency` (order 1).
- `why-cant-anyone-predict-the-dollar` (order 2): links to the USD/TRY Outlook and Sources & Method
  through `[text](#page-{key})`, which the fixture build has (LL_FIXED_DIR, LL_PAGES_DIR).
- `what-is-inflation` (order 3, Story 6.6): one chart, `cpi-yoy` (range `all`), drawn from
  tests/fixtures/site-data/series.
- `how-tcmb-rates-affect-the-lira` (order 4, Story 6.6): two charts, `policy-rate` and `cpi-yoy`
  (range `all`); links to the TCMB-decision Events list and What's Ahead through
  `[text](#page-{key})` (the fixture build has an Ahead page through LL_UPCOMING_DIR).
- `lira-in-2018-and-2021` (order 5, Story 6.7): no charts; links to the USD/TRY Currency page
  (`#page-currency-usd`) and four Event Summaries (`#page-event-{id}`). The real Events it links to
  are unreviewed, so the copy differs from the real text only in those four Event ids, swapped by a
  fixed map (tested in tests/unit/learn-articles.test.ts) for fixture Events of
  tests/fixtures/site-events/events: `2018-08-currency-crisis` → `2022-03-fixture-euro-move`
  (published in TR only, so the EN page links it through the Event fallback),
  `2018-09-tcmb-rate-decision` → `2023-06-fixture-rate-decision`, `2021-11-tcmb-rate-cut` →
  `2025-03-fixture-rate-decision`, `2021-12-fx-protected-deposits` → `2025-03-fixture-other`.

- `official-vs-street-rates` (order 6, Story 6.8): no charts; `requiresLegal: true`. The copy's
  meta.yaml is the real one plus `legalReviewed: true` (a synthetic flag, so the legal-reviewed path
  is tested); the texts are identical apart from the review flags. Like the real Article it declares no
  `streetPremiums` and gives no street figure: `streetPremiums` is exercised only in unit tests and
  tests/fixtures/learn/.

Synthetic Articles (Story 6.1; renumbered after the real ones in Story 6.6, Story 6.7 and Story 6.8), not real ones:

- `fixture-both-languages` (order 7): published in TR and EN, with one dated correction, and (Story 6.5)
  two charts, `cpi-yoy` and `policy-rate` (range `all`), drawn from tests/fixtures/site-data/series.
  Story 7.11 (D5): also a reviewed fixture `ar.md` and `ru.md` (agent-written, marked reviewed only
  so the fixture build renders native Arabic and Russian; `reviewedAgainst` names this en.md), with
  the correction note translated (tests/e2e/learn-ar-ru.spec.ts). No other fixture Article has an
  ar.md or ru.md: their /ar/ and /ru/ pages are the fallback cases.
- `fixture-english-only` (order 8): EN published, TR unreviewed, so `/tr/learn/fixture-english-only/`
  shows the EN text with the Translation notice.
- `fixture-unpublished` (order 9): no reviewed language, so no page (Not found).
- `fixture-legal-pending` (order 10): both languages reviewed but `requiresLegal: true` without
  `legalReviewed`, so no page (Not found).
