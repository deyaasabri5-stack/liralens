# Learn Article e2e fixtures (Story 6.1, Story 6.3, Story 6.6)

For the Playwright fixture build only (`LL_LEARN_DIR=tests/fixtures/site-learn/learn` in
playwright.config.ts). The review flags are set only so the templates can be tested. Never copy
anything here into src/content/learn.

Reviewed copies of the real Articles (Story 6.3, Story 6.6), for the fixture build only. Each has the same
`meta.yaml` and the same title, description and body as src/content/learn/{id}/, with
`factChecked: true` and `languageReviewed: true` so the fixture build publishes them;
tests/unit/learn-articles.test.ts keeps them identical. The real Articles stay unreviewed and
unpublished until the human review steps.

- `what-moves-a-currency` (order 1).
- `why-cant-anyone-predict-the-dollar` (order 2): links to the USD/TRY Outlook and Sources & Method
  through `[text](#page-{key})`, which the fixture build has (LL_FIXED_DIR, LL_PAGES_DIR).
- `what-is-inflation` (order 3, Story 6.6): one chart, `cpi-yoy` (range `all`), drawn from
  tests/fixtures/site-data/series.
- `how-tcmb-rates-affect-the-lira` (order 4, Story 6.6): two charts, `policy-rate` and `cpi-yoy`
  (range `all`); links to the TCMB-decision Events list and What's Ahead through
  `[text](#page-{key})` (the fixture build has an Ahead page through LL_UPCOMING_DIR).

Synthetic Articles (Story 6.1; renumbered after the real ones in Story 6.6), not real ones:

- `fixture-both-languages` (order 5): published in TR and EN, with one dated correction, and (Story 6.5)
  two charts, `cpi-yoy` and `policy-rate` (range `all`), drawn from tests/fixtures/site-data/series.
- `fixture-english-only` (order 6): EN published, TR unreviewed, so `/tr/learn/fixture-english-only/`
  shows the EN text with the Translation notice.
- `fixture-unpublished` (order 7): no reviewed language, so no page (Not found).
- `fixture-legal-pending` (order 8): both languages reviewed but `requiresLegal: true` without
  `legalReviewed`, so no page (Not found).
