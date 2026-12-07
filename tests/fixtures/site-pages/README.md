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

Story 7.7 adds fixture copies of the agent-drafted Arabic and Russian texts (D4), with the bodies kept
equal to `src/content/pages/` by tests/unit/translations-ar-ru.test.ts (placeholder marks replaced with
"(fixture)"), and used by tests/e2e/trust-pages-ar-ru.spec.ts:

| File | Fixture flags | Result in the fixture build |
|------|---------------|-----------------------------|
| `about/ar.md`, `about/ru.md` | reviewed | native `/ar/about/`, `/ru/about/` |
| `sources/ar.md`, `sources/ru.md` | reviewed | native `/ar/sources/`, `/ru/sources/` |
| `privacy/ar.md` | reviewed, own `requiresLegal: true`, `legalReviewed: true` | native `/ar/privacy/` |
| `privacy/ru.md` | reviewed, own `requiresLegal: true`, `legalReviewed: false` | `/ru/privacy/` falls back: the file's own legal gate (D1) holds it back although `meta.yaml` is legal-reviewed |
| `terms/ru.md` | reviewed, own `requiresLegal: true`, `legalReviewed: true` | native `/ru/terms/` |
| `terms/ar.md` | unreviewed, own `requiresLegal: true`, `legalReviewed: false` | `/ar/terms/` falls back |

The review flags are `true` only so the gate lets them through in that build; the real drafts in
`src/content/pages/` stay unreviewed.

Story 7.8: each publishable `ar.md`/`ru.md` copy above also records `reviewedAgainst` (the sha256 of the
fixture's own `en.md`, from `node scripts/check-translations.ts --hash`), which check-translations
verifies in the fixture build. Editing a fixture `en.md` needs a new hash in its reviewed translations.
