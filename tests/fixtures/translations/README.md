# Translation-check fixtures (Story 7.8)

**Not real content.** Synthetic Events for `tests/unit/translation-checks.test.ts`, which runs
`checkTranslations` (scripts/check-translations.ts) on `events/` with `language-review.md` as the log.
Every item has the same meta.yaml and en.md (citing `tcmb-press` and `news-report`, linking
`https://example.org/data`); the `ar.md` shows one case each:

| Id | Case |
|----|------|
| `dropped` | cites only one of the two English sources |
| `extra` | also cites `other-report` (listed in meta.yaml, not cited in English) |
| `unresolved` | cites `#src-nope` |
| `raw-link` | links `https://example.org/new`, which English does not |
| `stale` | publishable, `reviewedAgainst` hash of the English text before its edit |
| `missing-hash` | publishable without `reviewedAgainst` |
| `draft-ok` | draft, same sources, no hash: passes |
| `reviewed-ok` | publishable, correct hash, logged: passes |
| `unlogged` | publishable, correct hash, no row in the log |
| `rehashed` | publishable, correct hash, but its log row records another source hash (a re-hash without a new review) |

`pages/`, `fixed/` and `fixed-overlay/` hold the staleness cases for trust pages and fixed texts:
a stale hash and a missing hash in each, and an overlay item without its own `en.md`, whose source is
the base `fixed/` item's `en.md` (`overlay-no-en`: correct hash; `overlay-stale`: stale).
