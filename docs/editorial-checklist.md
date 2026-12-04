# Editorial checklist for Events

Every Event in `src/content/events/{id}/` (a `meta.yaml` plus one `{lang}.md` per language) follows
these rules. `npm run lint` checks the parts a machine can check (schemas, citations, sources order,
rateDate, hype words, predictions, `!`, images, long quotes). The rest is the builder's job, and this
list is how it is done.

## Writing

- **Original wording.** Every sentence is written in Lira Lens's own words. AI may draft a text, but
  no sentence is copied from a news article or any other source. No images, excerpts or long quotes.
- **Plain language.** Write for a reader who is not an economist. Define jargon on first use, in
  brackets: "the policy rate (the main interest rate the central bank sets)".
- **Calm, neutral tone.** No hype words, no exclamation marks, no predictions. Use neutral verbs
  ("rose", "fell", "weakened", "strengthened"), never "good news" or "bad news".
- **What happened and why it moved the lira.** Each summary gives the date, what happened, and a
  "Why it moved the lira" line.
- **Surprise vs expectations.** Where there was an expectation (a scheduled rate decision, a data
  release), say how the outcome compared with it and cite the survey or poll it comes from.

## Sources

- **Official source first.** The main source is the official one (TCMB, TÜİK, the Official Gazette,
  a government document). It is the first entry in `sources` (`kind: official`).
- **At least one news source.** News sources are used only for factual reporting, never opinion
  columns or commentary.
- **Every fact is cited.** Each fact carries an inline citation `[text](#src-{id})` to a listed source.
- **`accessed` date.** Every source records the date it was opened (`accessed: "YYYY-MM-DD"`).
- **No invented links.** Every URL was opened and read. A source that could not be opened is not listed.

## Review gate

A language file is published only when both flags are true. They are set by people, never by an
agent that wrote the text.

- **Fact review.** The builder checks every fact against its source. Claude reviews the facts as a
  separate pass. `factChecked: true` is set only after that fact review.
- **Language review.** `languageReviewed: true` is set only after a separate Claude review pass of
  that language file (each language is reviewed on its own).
- An agent-written Event ships with `factChecked: false` and `languageReviewed: false`.

## Dates and scope

- **`date`** is the day the Event happened (Istanbul). Add `time` ("HH:MM", Istanbul) when a source
  states it.
- **`rateDate` rule.** `rateDate` is the first TCMB publishing day on or after `date`. When the Event
  happened after 15:30 Istanbul (after the daily rate fixing), it is the next publishing day, and
  `time` must say so. The lint checks it against `data/calendar/tcmb.json` or the Rate Dates in
  `data/rates/USD.json`, but only when one of them covers the year: until then it skips the check
  with a warning ("rateDate not verified"), and the builder checks the rateDate by hand.
- **Scope.** An Event about the whole lira (a TCMB decision, a TÜİK release, a Turkish crisis) uses
  `scope: lira-wide`. Use `scope: pairs` with a `pairs` list only when the Event concerns specific
  currencies.

## When the cause is unclear

- When a cause cannot be established from the sources, set `causeUnclear: true`, list the sources
  that report the move, and say plainly that no cause could be established. Never guess a cause.

## Languages

- TR and EN are required for every Event. AR and RU files are not required until Epic 7; until
  then those pages use the language fallback.

## Coverage

- `npm run markers:check` lists every Large Move with the Event that explains it, or "no Event", and
  per period (2005–2017, 2018–2021, 2022–today) the published Events, Large Moves and explained moves.
  Only published Events count.

## Adding a correction

When a published Event is corrected, it keeps its address (never rename its directory or change its
`id`), and a dated note under its title says what changed (Story 3.8, `src/components/CorrectionNote.astro`).

1. Fix the text, then add an entry to `corrections` in `meta.yaml` with a new kebab-case `id` and the
   date of the correction (Istanbul, quoted): `- id: fix-decision-date` / `date: "2026-12-03"`.
2. In **every** language file add a note with the same `id` under `corrections` in its frontmatter:
   `- id: fix-decision-date` / `note: "…"`. The note says plainly what changed, in that language.
3. Make the correction on a branch (pull request), with `factChecked` and `languageReviewed` reset to
   `false` in every changed language file while it is reviewed. Merge only once both flags are `true`
   again: meanwhile the live page keeps showing the previous text at the same address.

A correction entry is never deleted once published. To fix a note's wording, edit it under the same
`id` and review it again.

The build fails on a date that is not a real calendar date or is after today (Istanbul), on a note
whose `id` is not in `meta.yaml`, and on a published language file that lacks a note for a
correction. Notes are shown newest first; dates are formatted by `src/i18n/format.ts`.

## After launch

New Events for TCMB rate decisions, TÜİK CPI releases and Large Moves follow the seven-day routine in
[`docs/marker-routine.md`](marker-routine.md): one `marker-owed` issue per owed marker, published
within 7 days of its Rate Date.

## Per-Event checklist

Copy this list for each Event and tick it before setting any flag to true.

- [ ] Official source listed first; at least one news source; no opinion columns.
- [ ] Every URL opened and read; `accessed` date recorded on each source.
- [ ] Every fact has an inline citation, and the builder checked each one against its source.
- [ ] Claude reviewed the facts as a separate pass.
- [ ] Wording is original; nothing copied; no images or long quotes.
- [ ] Plain language; jargon defined on first use.
- [ ] Calm, neutral tone: no hype, no `!`, no predictions.
- [ ] Surprise vs expectations given and cited, where relevant.
- [ ] Ends with a "Why it moved the lira" paragraph.
- [ ] Both `tr.md` and `en.md` are present and say the same thing.
- [ ] `date`, `time` (if known) and `rateDate` follow the rateDate rule (checked by hand while the lint skips it).
- [ ] `rateDate` is the Rate Date of the move the Event explains (check `npm run markers:check` once published).
- [ ] `scope: lira-wide` for a whole-lira Event; `pairs` only when it concerns specific currencies.
- [ ] `causeUnclear: true` with sources if no cause could be established.
- [ ] `npm run lint` passes.
- [ ] `factChecked: true` set only after the fact review.
- [ ] `languageReviewed: true` set per language only after a separate Claude review of that file.

## Unexplained on purpose

Large Moves deliberately left without an Event, with the reason. Filled after the EVDS backfill (Story 2.15 left it pending).

_Not yet decidable._ `data/rates` and `data/derived/large-moves.json` do not exist yet, so no unexplained Large Move can be identified. After the EVDS backfill, run `npm run markers:check`, then list here each unexplained pre-launch Large Move left without an Event on purpose, with its reason (FR-12).

## Upcoming notes (Story 4.2)

The "why it matters" notes for the What's Ahead calendar live in `src/content/upcoming/{id}/`: a
`meta.yaml` (`sources` only) plus one `{lang}.md` per language (`title`, `factChecked`,
`languageReviewed` and a 1–3 sentence body). `{id}` is the calendar id from
`data/calendar/events.json` (e.g. `tcmb-decision-2026-12-10`). `npm run lint` and `npm run build`
run `scripts/check-upcoming.ts`.

- **No dates.** A note never carries a date; a `date` key fails. Dates live only in the calendar file.
- **Sources.** The official TCMB or TÜİK page is listed first (`kind: official`); news sources are
  optional. Every `(#src-{id})` citation names a listed source.
- **Length.** 1 to 3 sentences (sentences end with `.` or `?`; link targets are not counted, so
  write abbreviations without dots).
- **No predictions, ever.** Every file, draft or not, passes the no-prediction lint
  (`lintUpcomingText`): no future-tense forecasts or expectation phrases ("will weaken", "expected
  to", "likely to", "forecast"; "yükselecek", "değer kaybedecek", "bekleniyor", "tahmin ediliyor"),
  no rate-style decimals ("34.82", "34,82"), no hype words, no `!`. Saying how past outcomes compared
  with expectations is allowed: "Rate decisions that surprised markets have moved the lira sharply
  before." The `Calendar.*`, `Ahead.*` and `Home.comingUp*` UI strings pass the same lint.
- **AR and RU.** There are no word lists for AR and RU yet (Story 7.8), so an AR or RU note may exist
  only as a draft (checked for images, quotes, `!` and numbers only): once both flags are true,
  the build fails.
- **Review gate.** Same as Events: both flags true publishes the file; an agent-written note ships
  with both false.
- **Calendar join.** A calendar entry dated today or later with no TR or EN note file fails the
  build. One whose TR/EN notes are all drafts only warns in the build, but `npm run check:launch`
  fails until one is published. A note whose id is not in the calendar only warns.
- **New calendar entry.** Add a note folder named exactly its calendar id
  (`src/content/upcoming/{type}-{date}/`), or the build fails.
- **Past dates.** A note folder for a passed date may stay (an orphan only warns) or be deleted.
- **Passed event → Event Summary with the same id.** Once a calendar date has passed, its Event
  Summary uses the calendar id as its folder name, e.g. `src/content/events/tcmb-decision-2026-12-10/`.
  A published Event with that exact id stops the pipeline from opening a `marker-owed` issue for that
  date (`Marker owed: tcmb-decision-2026-12-10`); an issue already open is closed by the Event PR's
  `Closes #<n>` as usual (`docs/marker-routine.md`).
- **Numbers.** Avoid thousands separators ("1,000") and dotted times ("14.00"): the rate-level
  number rule flags any digit-dot-digit or digit-comma-digit.
