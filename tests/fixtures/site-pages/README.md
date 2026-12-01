# Trust-page fixtures (e2e fixture build, Story 3.1)

**Not real content.** `LL_PAGES_DIR=tests/fixtures/site-pages` (playwright.config.ts `FIXTURE_ENV`)
points the `pages` and `pageMeta` collections here, so the fixture build publishes the About &
İletişim page in TR and EN and tests/e2e/about.spec.ts can test it, and the Privacy page (Story 3.2)
in TR only: `privacy/en.md` is not language-reviewed, so `/en/privacy/` is the translation-fallback
case (tests/e2e/privacy.spec.ts). Its `meta.yaml` is marked legal-reviewed and its `[PLACEHOLDER]`
marks are replaced with "(fixture)". The Terms of use page (Story 3.3) is set up the same way:
legal-reviewed, TR published, `terms/en.md` not language-reviewed, so `/en/terms/` is the fallback
case (tests/e2e/terms.spec.ts). The Sources & Method page (Story 3.4) is published in TR and EN
natively (tests/e2e/sources.spec.ts), so the fixture footer starts with Sources & Method and the Rate
captions link to it. The text is a copy of the drafts in
`src/content/pages/`; the review flags are `true` only so the gate lets it through in that
build. `src/content.config.ts` refuses `LL_PAGES_DIR` unless `LL_OUT_DIR` names another output than
`dist/`, so these files never build into the deployable site.
