# Fixed-text fixtures (e2e fixture build, Story 5.5)

**Not real content.** `LL_FIXED_DIR=tests/fixtures/site-fixed` (playwright.config.ts `FIXTURE_ENV`)
points the `fixedOverlay` and `fixedOverlayMeta` collections here. Each fixed text in this directory
replaces the fixed text with the same id from `src/content/fixed/` (all its languages and its
`meta.yaml`); every other fixed text still comes from `src/content/fixed/`.

| Id                    | Why                                                                                   |
|-----------------------|---------------------------------------------------------------------------------------|
| `outlook-explanation` | The Outlook pages are built only while it is publishable, so the fixture build has them (tests/e2e/outlook.spec.ts). |
| `outlook-explanation-all-held` | Shown instead of `outlook-explanation` on an all-held Outlook page (the fixture BASKET/TRY), so e2e can test it (tests/e2e/outlook.spec.ts). |
| `translation-notice`  | The not-an-official-translation line (Story 7.4) on every /ar/ and /ru/ page of the fixture build, which shows the English text (tests/e2e/translation-fallback.spec.ts). Only `tr.md` and `en.md` are marked reviewed; `ar.md` and `ru.md` stay unreviewed drafts. |
| `outlook-explanation` `ar.md`, `ru.md` (Story 7.7) | Fixture copies of the agent drafts: `ar.md` is marked reviewed, so `/ar/outlook/…` shows the Arabic explanation natively; `ru.md` stays unreviewed, so `/ru/outlook/…` falls back to English with the notice and `lang="en"` (tests/e2e/trust-pages-ar-ru.spec.ts). |
| `disclaimer` (Story 7.7) | Overlay of the real Disclaimer: `tr.md`, `en.md` and `meta.yaml` are the real files; `ar.md` and `ru.md` are fixture copies of the agent drafts, marked reviewed and with their own `legalReviewed: true`, so every /ar/ and /ru/ page shows the Turkish text, then the native translation (tests/e2e/trust-pages-ar-ru.spec.ts). The English fallback (D2) is tested by tests/unit/disclaimer-fallback-render.test.ts. |
| `sources-outlook-method` (Story 7.7) | Fixture copies of the TR, EN and AR drafts marked reviewed, so the fixture Sources & Method page shows the Outlook bands prose with every BAND_CONFIG value filled in, Arabic included; there is no `ru.md`, so Russian falls back to English. |

Story 7.8: each reviewed `ar.md`/`ru.md` copy records `reviewedAgainst` (the sha256 of this fixture's own
`en.md`, from `node scripts/check-translations.ts --hash`), which check-translations verifies in the fixture
build. Editing a fixture `en.md` needs a new hash in its reviewed translations.

The text is a copy of the drafts in `src/content/fixed/` (tests/unit/translations-ar-ru.test.ts and
outlook-view.test.ts keep the bodies equal); the review flags are `true` only so the gate lets it through
in that build. The real AR/RU drafts in `src/content/fixed/` always stay unreviewed. `src/content.config.ts` refuses `LL_FIXED_DIR` unless `LL_OUT_DIR`
names another output than `dist/`, so these files never build into the deployable site.
