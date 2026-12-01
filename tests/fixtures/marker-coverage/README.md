Synthetic fixtures for `scripts/markers-check.ts` tests (Story 2.12). Not real Events or data; never published.

- `events/`: two published Events (a lira-wide one on 2018-08-10, a EUR/TRY-only one on 2019-03-08).
- `data/derived/large-moves.json`: one explained move (lira-wide), and two moves on the EUR-only Event's date (EUR explained, USD not).
- `bad-data/derived/large-moves.json`: fails its schema.
- `events-invalid/`: one Event whose meta.yaml fails its schema (`bad-meta`) and one valid published Event (`good`).
