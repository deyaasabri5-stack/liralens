# Trust-page fixtures (e2e fixture build, Story 3.1)

**Not real content.** `LL_PAGES_DIR=tests/fixtures/site-pages` (playwright.config.ts `FIXTURE_ENV`)
points the `pages` and `pageMeta` collections here, so the fixture build publishes the About &
İletişim page in TR and EN and tests/e2e/about.spec.ts can test it. The text is a copy of the draft in
`src/content/pages/about/`; the review flags are `true` only so the gate lets it through in that
build. `src/content.config.ts` refuses `LL_PAGES_DIR` unless `LL_OUT_DIR` names another output than
`dist/`, so these files never build into the deployable site.
