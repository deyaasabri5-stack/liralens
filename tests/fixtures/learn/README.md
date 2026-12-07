# Learn check fixtures (Story 6.1, Story 6.6, Story 6.7, Story 6.8, Story 7.11)

Synthetic, for tests/unit/learn-script.test.ts only. Nothing here is a real Learn Article.

- `invalid/`: each Article breaks one rule, named by its id (`LEARN_DIR=invalid`: exit 1).
  Story 6.8: `official-vs-street-rates` is that id without `requiresLegal: true` (the legal gate's id
  rule); `street-figure` (body, a sentence over two lines; its other sentence names the Syrian pound
  with no figure and passes) and `street-figure-title` (a suffixed TR name in the title) give
  synthetic street-rate figures; `premium-syp`, `premium-not-news`, `premium-stale` and
  `premium-no-checked-on` break the `streetPremiums` rules (each sets `requiresLegal: true`, which a
  premium needs). `street-figure-description`, `street-source-title` (a meta.yaml source title) and
  `street-correction-note` (a frontmatter correction note) cover the other linted strings. Every premium value is synthetic.
  Story 7.11: `legal-own-flag-missing` sets `requiresLegal: true`; its ar.md lacks its own
  `requiresLegal: true` (error), its ru.md declares it (ok). `lint-body`, `lint-title-ar`,
  `lint-description-ru` and `lint-correction-note` each break the editorial lint (a prediction, a
  hype word, "!") in the body, title, description and a correction note.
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
