---
# Agent-written draft: a human must fact-check and language-review it before it publishes.
factChecked: false
languageReviewed: false
---

Before a band is shown, we check how it would have done in the past. The test periods are {testPeriods}. For every trading day in a period, we build the band from the data up to that day only, never from anything that came after it. Then we look at the Rate the horizon's number of trading days later. If it fell inside the band, edges included, that day counts as a hit. The hit rate is the share of tested days that were hits.

### The rules

A test period passes when its hit rate is between {passMin} and {passMax}, both included. The target is {target}. A hit rate above {passMax} also fails: it means the band is so wide that it tells you little. The target is a check of how past bands would have done, not a promise or a probability about the future.

- When every test period passes, the band is shown: "{passed}".
- When a period fails, the test is run once more with only the most recent {recentWindow} trading days. If every period then passes, the band is shown with that shorter window: "{passed}".
- When a period still fails and, in the standard test, any period is below {heldBelow} or could not be tested, the band for that length is not shown at all: "{held}". The same happens when there are too few past moves or separate periods for a current band (see the Outlook bands section).
- In every other case where a period still fails, the band is shown with a caution, and the failed periods and their hit rates are disclosed: "{caution}".

The tables below show every test, including the ones that failed and the retry.

### How much evidence a hit rate rests on

Neighbouring test days share most of their future, so their outcomes are not independent. A hit rate rests on about as many separate outcomes as the "{separateColumn}" column shows, not on the number of tested days. For {longestHorizon} trading days that count can be small, so a single unusual stretch can move the hit rate a lot.
