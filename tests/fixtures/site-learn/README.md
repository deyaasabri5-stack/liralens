# Learn Article e2e fixtures (Story 6.1)

Synthetic, for the Playwright fixture build only (`LL_LEARN_DIR=tests/fixtures/site-learn/learn` in
playwright.config.ts). Nothing here is a real Learn Article; the review flags are set only so the
templates can be tested. Never copy these into src/content/learn.

- `fixture-both-languages`: published in TR and EN, with one dated correction.
- `fixture-english-only`: EN published, TR unreviewed, so `/tr/learn/fixture-english-only/` shows the
  EN text with the Translation notice.
- `fixture-unpublished`: no reviewed language, so no page (Not found).
- `fixture-legal-pending`: both languages reviewed but `requiresLegal: true` without `legalReviewed`,
  so no page (Not found).
