---
# Fixture copy (Story 7.7) of the agent draft src/content/fixed/sources-outlook-method/en.md: marked
# reviewed only so the e2e fixture build shows it.
factChecked: true
languageReviewed: true
---

Nobody can reliably predict exchange rates. An Outlook does not try to. It shows how far a pair has moved in the past over a few set lengths of time, placed around its latest Rate. It is a description of past variability, not a forecast and not a probability.

### The No-Change Line

The No-Change Line is the latest Rate, drawn flat into the future. It is not a prediction that the Rate will stay the same: it is the starting point the bands are placed around.

### Historical Range Bands

A trading day is a day on which TCMB publishes a Rate. Weekends and TCMB holidays do not count. Bands are shown for {horizons} trading days ahead.

For each of these lengths, we take every move of that length within the last {window} trading days of TCMB EVDS data. A move is the percentage change of the Rate over that many trading days. Days filled from the ECB backup are left out, and no missing day is filled in. We sort the moves from smallest to largest. The lower edge of the band is the move that {lowerPercentile} of past moves were smaller than; the upper edge is the move that {upperPercentile} of past moves were smaller than. Both edges are then applied to the latest Rate as percentage changes.

The moves overlap, so they are not all separate pieces of evidence. A band is shown only when there are at least {minSample} past moves and the window holds at least {minSeparate} separate, non-overlapping periods of that length. Otherwise there is no band for that length.

### The Lira Basket

{basket}. It shows the lira against a mix of the US dollar and the euro rather than against one currency.

The Basket Rate is the weighted sum of the two Rates: {basketFormula}. It is calculated only on dates where both Rates come from the same source. A date where one of them is missing is never filled in, so the Basket has a gap there too.
