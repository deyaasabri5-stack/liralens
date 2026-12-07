# Learn check fixtures (Story 6.1)

Synthetic, for tests/unit/learn-script.test.ts only. Nothing here is a real Learn Article.

- `invalid/`: each Article breaks one rule, named by its id (`LEARN_DIR=invalid`: exit 1).
- The valid tree is the e2e fixture tree, tests/fixtures/site-learn/learn (exit 0).
- `series/` (Story 6.6): the chart series-file check, run with `LL_DATA_DIR=series-data` (which
  holds only `series/policy-rate.json`, a copy of the fixture build's file).
  `series-missing-published` charts `cpi-yoy` and is published (error);
  `series-missing-unpublished` charts `cpi-yoy` but is unpublished (not checked);
  `series-present` charts `policy-rate`, whose file exists (ok).
