---
name: Marker owed
about: An Event owed for a TCMB rate decision, a TÜİK CPI release or a Large Move (published within 7 days)
title: "Marker owed: "
labels: marker-owed
---

<!--
Title: `Marker owed: {what} {YYYY-MM-DD}`, ending with the Rate Date, e.g.
`Marker owed: TCMB rate decision 2027-01-22` or `Marker owed: TÜİK CPI release 2027-02-03`.
The pipeline reads the last date in the title to flag the issue `overdue` after the target date.
The pipeline already opens `Marker owed: {calendar id}` issues for passed calendar events
(data/calendar/events.json, last 30 days); use this template only for exceptions.
For an event that is in the calendar, title it exactly `Marker owed: {calendar id}` (e.g.
`Marker owed: tcmb-decision-2026-12-10`) so the pipeline sees it as filed.
Routine: docs/marker-routine.md
-->

- **Event:** <!-- TCMB rate decision / TÜİK CPI release (or a Large Move: pair) -->
- **Rate Date:** <!-- YYYY-MM-DD: the first TCMB publishing day on or after the Event (the next one after 15:30 Istanbul) -->
- **Target date:** <!-- Rate Date + 7 calendar days -->

## Checklist

- [ ] Draft the Event with Claude in TR and EN in `src/content/events/{id}/` (`meta.yaml`, `tr.md`, `en.md`) with `rateDate` set to this issue's Rate Date and the right `scope` (`lira-wide`, or `pairs` listing the pairs concerned). If the cause is unclear, set `causeUnclear: true` and list the sources; never guess a cause.
- [ ] Fact-check every fact against its source, then set `factChecked: true`.
- [ ] Do a separate language review of each language file, then set `languageReviewed: true` in that file.
- [ ] Open a PR whose description says `Closes #<this issue>`, let CI run, check the marker on the PR preview, and merge by the target date.
