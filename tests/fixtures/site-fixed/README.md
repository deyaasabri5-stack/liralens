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

The text is a copy of the drafts in `src/content/fixed/`; the review flags are `true` only so the gate
lets it through in that build. `src/content.config.ts` refuses `LL_FIXED_DIR` unless `LL_OUT_DIR`
names another output than `dist/`, so these files never build into the deployable site.
