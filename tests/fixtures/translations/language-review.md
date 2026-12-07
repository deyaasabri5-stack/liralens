# Fixture review log (Story 7.8, tests/unit/translation-checks.test.ts)

Synthetic: only the Reviews table matters.

## Reviews

| item id | collection | language | date | reviewer | source (lang + sha256 first 12) | native spot-check |
|---|---|---|---|---|---|---|
| `reviewed-ok` | events | ar | 2026-12-08 | Claude | en 123fa0ccd287 | |
| reviewed-ok | events | ru | 2026-12-08 | Claude | en 0123456789ab | |
| rehashed | events | ar | 2026-12-08 | Claude | en 0123456789ab | |
| stale | upcoming | ar | 2026-12-08 | Claude | en 0123456789ab | |

## Pending review

- not a row
