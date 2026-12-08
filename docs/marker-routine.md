# Seven-day marker routine

After launch, every TCMB rate decision, TÜİK CPI release and Large Move becomes a published,
Fact-Checked Event within 7 calendar days of its Rate Date (FR-11, FR-12a). This is how.

## When a marker is owed

- **Large Move:** the data pipeline opens a `marker-owed` issue by itself for each Large Move after
  `MARKER_ALERTS_FROM` that no published Event explains (`pipeline/README.md`, "Large Moves and
  marker-owed issues"). Lira Basket (BASKET/TRY) Large Moves are the exception: they never open an
  issue (decided 2026-12-07), because the same day already owes USD/TRY and EUR/TRY markers.
- **TCMB rate decision or TÜİK CPI release:** the data pipeline also opens these by itself (Story
  4.7). Each entry of `data/calendar/events.json` dated before today (Istanbul) and at most 30 days
  old with no published Event whose id equals the calendar id gets one issue titled
  `Marker owed: {id}`, e.g. `Marker owed: tcmb-decision-2026-12-10`. This does not wait for
  `MARKER_ALERTS_FROM`.
- **Same-id convention:** the Event Summary of a passed calendar event uses the calendar id as its
  folder name (`src/content/events/tcmb-decision-2026-12-10/`). A published Event with that id stops the
  pipeline from opening the issue (a draft does not); an issue already open is closed by the Event
  PR's `Closes #<n>` as usual.
- **Exceptions:** the **Marker owed** issue template (`.github/ISSUE_TEMPLATE/marker-owed.md`, which
  adds the `marker-owed` label) remains for anything the pipeline does not cover, such as an event
  missing from the calendar or older than 30 days. For an event that is in the calendar, title it
  exactly `Marker owed: {calendar id}` (e.g. `Marker owed: tcmb-decision-2026-12-10`) so the
  pipeline sees it as filed.

Every issue is titled `Marker owed: {what} {YYYY-MM-DD}`, ending with the Rate Date (for a calendar
issue, the event date), so manual and pipeline issues look the same: `Marker owed: USD/TRY
2026-11-27`, `Marker owed: tcmb-decision-2026-12-10`, `Marker owed: TCMB rate decision
2027-01-22`. The Rate Date is the first TCMB publishing day on or after the Event, or the next one
for an Event at or after 14:00 Istanbul, such as a scheduled TCMB rate decision
(`docs/editorial-checklist.md`, "Dates and scope").

## The 7-day target

The target date is the Rate Date plus 7 calendar days. The Event is on time if it is merged on or
before that day.

## The checklist

The same four steps are in every issue, from the pipeline and from the template
(`MARKER_CHECKLIST` in `pipeline/marker-alerts.ts`):

1. Draft the Event with Claude in TR and EN in `src/content/events/{id}/` with `rateDate` set to the
   issue's Rate Date and the right `scope`. If the cause is unclear, set `causeUnclear: true` and list
   the sources; never guess a cause.
2. Fact-check every fact against its source, then set `factChecked: true`.
3. Do a separate language review of each language file, then set `languageReviewed: true` in it.
4. Open a PR whose description says `Closes #<issue>`, let CI run, check the marker on the PR
   preview, and merge by the target date.

The writing and source rules are in `docs/editorial-checklist.md`.

## CI

Every PR runs `npm run lint`, which includes the Event checks of Story 2.4 (schemas, citations,
source order, `rateDate`, tone), then the tests and the build. A PR from a branch of this repository
also gets a preview deployment (AD-12) with its URL in a PR comment; check the marker there. PRs
from forks get no preview.

## Overdue

On each data refresh the pipeline checks the open `marker-owed` issues. One whose Rate Date plus 7
days is before today (Istanbul) gets the `overdue` label and one comment with its target date. The
label marks it as done: it is never commented on again. Merging the Event still closes it as usual.

- **End every title with the Rate Date.** Without a date in the title, the issue's creation date
  (UTC) is used; an impossible date (such as `2026-02-30`) makes the check skip the issue.
- **Both labels must exist** in the repository (create `marker-owed` and `overdue` once). Otherwise
  the template cannot apply `marker-owed`, and manual issues are never checked.
- **Removing the `overdue` label re-arms the check:** a second comment follows on the next run.
- **A PR merged without `Closes #<n>`** leaves the issue open, and it can still be flagged overdue.
- **At most 20 issues** are labelled per run; the rest are handled on the next runs.

## One PR, several issues

One Event can explain several owed markers, for example a lira-wide rate decision that also caused a
Large Move on several pairs. Its PR closes them all: write one `Closes #<n>` line per issue.
