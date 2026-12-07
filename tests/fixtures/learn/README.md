# Learn check fixtures (Story 6.1, Story 6.6, Story 6.7)

Synthetic, for tests/unit/learn-script.test.ts only. Nothing here is a real Learn Article.

- `invalid/`: each Article breaks one rule, named by its id (`LEARN_DIR=invalid`: exit 1).
- The valid tree is the e2e fixture tree, tests/fixtures/site-learn/learn (exit 0).
- `series/` (Story 6.6): the chart series-file check, run with `LL_DATA_DIR=series-data` (which
  holds only `series/policy-rate.json`, a copy of the fixture build's file).
  `series-missing-published` charts `cpi-yoy` and is published (error);
  `series-missing-unpublished` charts `cpi-yoy` but is unpublished (not checked);
  `series-present` charts `policy-rate`, whose file exists (ok).
- `linked-events/` (Story 6.7): the linked-Event check, run with `EVENTS_DIR=linked-events-events`
  (a tiny events tree, only `{lang}.md` review flags: `fixture-unreviewed` has no reviewed language,
  `fixture-tr-only` only TR reviewed, `fixture-both` both). `event-unknown` (a draft) links
  `#page-event-nope`, which has no directory (error); `event-unpublished-published` is published and
  links `fixture-unreviewed` (error); `event-fallback` is EN-published and links `fixture-tr-only`
  (resolves for EN through the fallback) and `fixture-both` (ok); `event-unpublished-draft` is a draft
  linking `fixture-unreviewed` (ok: only existence is checked).
