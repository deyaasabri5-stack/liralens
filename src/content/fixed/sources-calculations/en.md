---
# Review record: fact-checked by Claude agents against cited sources, reports in
# _bmad-output/implementation-artifacts/factcheck/; publication approved by Deyaa Sabri (site owner) on 2026-12-08.
# The "Lira strength index" subsection (added after the fact-check report) was checked by Claude
# against src/lib/analytics/liraIndex.ts and src/lib/calculations-view.ts on 2026-12-08.
factChecked: true
languageReviewed: true
---

### Rates and Rate Dates

Every Rate on Lira Lens comes from the TCMB indicative forex buying rate for its Rate Date, except on the days filled from the ECB backup described below. Derived Rates are calculated from these Rates. The Rate Date is the date of the TCMB bulletin that published the rate, which TCMB announces in the afternoon of that day. It is never the time you opened the page.

The history covers the new Turkish lira from {firstDate}. A currency that TCMB began to publish later starts with its first TCMB bulletin. Weekends and holidays have no Rate: they stay gaps and are never filled. The day-over-day change compares a Rate with the Rate of the previous published Rate Date. No change is shown when the two Rates come from different sources.

Values are stored rounded to {storedDecimals} decimal places. Rates are shown with {rateDecimals} decimal places and amounts with {amountDecimals}: they are rounded further only when they are shown.

### Derived Rates

Every currency that TCMB publishes, including USD/TRY, EUR/TRY and GBP/TRY, comes directly from TCMB EVDS. These are not Derived Rates, even when the currency is pegged to the US dollar.

A Derived Rate is calculated from other Rates. A few currencies that TCMB does not publish are pegged: their central bank holds them at a fixed number of units per US dollar, so their Rate is USD/TRY divided by that number. Under such a Rate the site says: {pegCaption}

A pegged Rate takes the Rate Date and the source of the USD/TRY Rate it is calculated from. It is TCMB EVDS data when that USD/TRY Rate is, and ECB-based on the days filled from the ECB backup. A peg marked as not confirmed yet in the table is still used.

{pegTable}

A conversion between two currencies other than the Turkish lira is calculated through the lira: X/TRY ÷ Y/TRY. The two sides may have different Rate Dates and different sources.

### When rates count as out of date

A missed publishing day is a weekday after the latest Rate Date that is not a holiday in that source's own calendar. Today counts only after {publishCutoff} Istanbul time.

When TCMB has missed publishing days, some Rates are filled from the euro reference rates of the European Central Bank (ECB). Only days that TCMB missed and that are also ECB working days (the TARGET calendar) are filled. Once TCMB EVDS publishes a day, its data replaces the ECB data for that day. The table shows the backup for each currency.

{ecbTable}

Rates show a "may be out of date" notice once {staleAfterMissedDays} or more publishing days of the source in use have been missed. The source in use is the one with the latest Rate Date.

### Large Moves

A Large Move is a daily change larger than {largeMovePercentile} of that pair's counted daily changes since {firstDate}. Only the size of a change matters, not its direction.

A daily change is counted only when both days are TCMB EVDS data. Days filled from the ECB are left out. A pair has no Large Moves until it has {minChanges} counted changes. The threshold is recomputed as new data arrive.

An Event Marker explains a Large Move when it has the same Rate Date and is either lira-wide or names that pair. When no Event matches, the site says: {noExplanation} It never guesses a reason.

### Lira strength index

The Turkish lira page shows a lira strength index, calculated from the Lira Basket Rate (the price in lira of the Lira Basket of US dollars and euros): the index on a day is {liraIndexBase} × the Basket Rate on {liraIndexBaseDate} ÷ the Basket Rate on that day. It is {liraIndexBase} on {liraIndexBaseDate}, the first TCMB publishing day of the new lira, and it is lower when the lira has weakened against the basket. Each value takes the Rate Date and the source of its Basket Rate, and the index has a gap wherever the Basket has one. It describes the past only.
