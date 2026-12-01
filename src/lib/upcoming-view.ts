/**
 * The What's Ahead rows (Story 4.3), pure so they are unit-tested directly (no `astro:` import):
 * joins the calendar entries (data/calendar/events.json) to their "why it matters" notes, keeps the
 * entries dated today (Istanbul) or later that have a publishable TR or EN note, resolves each note
 * for the page language (en → tr, tr → en) and orders the rows by date, a rate decision before a CPI
 * release on the same day. Type-level facts (source label, past-effects target) come only from
 * src/lib/calendars.ts; addresses only from src/lib/routes.ts.
 *
 * D1: an entry whose notes are all unreviewed drafts gets no row, and the page (and its nav tab)
 * exists only while `aheadPageExistsFor` holds: at least one row, or no future entry at all (then
 * the page shows its empty state). That answer does not depend on the language.
 */
import type { Locale } from "../../site.config";
import type { MessageKey } from "../i18n/t";
import { calendarFor } from "./calendars";
import type { EventSource } from "./content/event-schemas";
import { orderedSources } from "./content/event-view";
import type { ContentLang, TranslationItem } from "./content/translation";
import { resolveUpcomingNote, type UpcomingNoteText } from "./content/upcoming";
import type { UpcomingEventEntry } from "./data/schemas";
import { currencyPath } from "./routes";

/** The pair every past-effects link goes to (UX: always USD/TRY at range All). */
export const PAST_EFFECTS_CODE = "USD";

/** The languages a future entry needs a publishable note in (one of them), as check-upcoming requires. */
const NOTE_LANGS: readonly ContentLang[] = ["tr", "en"];

/** One note: its sources (meta.yaml) and its language files, `body` being the rendered HTML. */
export interface UpcomingNoteData {
  readonly sources: readonly EventSource[];
  readonly item: TranslationItem<UpcomingNoteText>;
}

/** A source of a row, with its page-unique anchor id (`upcoming-{id}-src-{srcId}`, D3). */
export interface UpcomingRowSource extends EventSource {
  readonly anchorId: string;
}

export interface UpcomingRow {
  /** The calendar id (`tcmb-decision-2026-12-10`). */
  readonly id: string;
  readonly type: UpcomingEventEntry["type"];
  /** `YYYY-MM-DD`, from the calendar only. */
  readonly date: string;
  readonly title: string;
  /** The note body HTML, its `#src-{srcId}` citations rewritten to the row's source anchors. */
  readonly html: string;
  /** The language of `title` and `html`; differs from the page language when `fallback` is true. */
  readonly shownLang: ContentLang;
  readonly fallback: boolean;
  /** The note's sources, official first (`orderedSources`). */
  readonly sources: readonly UpcomingRowSource[];
  readonly officialUrl: string;
  readonly sourceLabelKey: MessageKey;
  readonly pastEffectsHref: string;
  readonly pastEffectsLabelKey: MessageKey;
}

/** `upcoming-{id}`: the row's element id (the Home teaser links to it in Story 4.6). */
export function upcomingRowId(id: string): string {
  return `upcoming-${id}`;
}

/** `upcoming-{id}-src-{srcId}`: a row's source item id, unique on the page (D3). */
export function upcomingSourceId(id: string, srcId: string): string {
  return `${upcomingRowId(id)}-src-${srcId}`;
}

/** `html` with every `href="#src-{srcId}"` citation pointed at the row's own source item. */
export function rewriteCitations(html: string, id: string): string {
  return html.replace(/href=(["'])#src-([^"']*)\1/g, (_m, q: string, srcId: string) => `href=${q}#${upcomingSourceId(id, srcId)}${q}`);
}

/** Same-day order: a rate decision before a CPI release. */
const SAME_DAY_RANK: Readonly<Record<UpcomingEventEntry["type"], number>> = { "tcmb-decision": 0, "cpi-release": 1 };

/** Calendar order: date ascending, then `tcmb-decision` before `cpi-release`, then id. */
export function compareUpcoming(a: Pick<UpcomingEventEntry, "id" | "type" | "date">, b: Pick<UpcomingEventEntry, "id" | "type" | "date">): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const rank = SAME_DAY_RANK[a.type] - SAME_DAY_RANK[b.type];
  if (rank !== 0) return rank;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The entries dated `today` or later (string comparison of `YYYY-MM-DD`, never a local `Date`). */
export function futureEntries(entries: readonly UpcomingEventEntry[], today: string): UpcomingEventEntry[] {
  return entries.filter((e) => e.date >= today);
}

/** True when `note` has a publishable TR or EN text. */
function hasPublishableNote(note: UpcomingNoteData | undefined): note is UpcomingNoteData {
  return note !== undefined && NOTE_LANGS.some((l) => Object.hasOwn(note.item, l) && note.item[l]?.publishable === true);
}

/**
 * The What's Ahead rows for `lang`: entries dated `today` or later with a publishable TR or EN note,
 * in calendar order. `notes` maps a calendar id to its note.
 */
export function upcomingRows(
  entries: readonly UpcomingEventEntry[],
  notes: ReadonlyMap<string, UpcomingNoteData>,
  today: string,
  lang: Locale,
): UpcomingRow[] {
  return futureEntries(entries, today)
    .slice()
    .sort(compareUpcoming)
    .flatMap((entry) => {
      const note = notes.get(entry.id);
      if (!hasPublishableNote(note)) return [];
      const resolved = resolveUpcomingNote(note.item, lang);
      if (resolved === null) return [];
      const facts = calendarFor(entry.type);
      return [
        {
          id: entry.id,
          type: entry.type,
          date: entry.date,
          title: resolved.title,
          html: rewriteCitations(resolved.body, entry.id),
          shownLang: resolved.shownLang,
          fallback: resolved.fallback,
          sources: orderedSources(note.sources).map((s) => ({ ...s, anchorId: upcomingSourceId(entry.id, s.id) })),
          officialUrl: entry.officialUrl,
          sourceLabelKey: facts.sourceLabelKey,
          pastEffectsHref: currencyPath(lang, PAST_EFFECTS_CODE, { range: "all", type: facts.pastEffectsType }),
          pastEffectsLabelKey: facts.pastEffectsLabelKey,
        },
      ];
    });
}

/**
 * D1: the What's Ahead page (and the "Ahead" nav tab) exists when at least one future entry has a
 * publishable TR or EN note, or when there is no future entry at all (the empty state). The same
 * answer for every language.
 */
export function aheadPageExistsFor(
  entries: readonly UpcomingEventEntry[],
  notes: ReadonlyMap<string, UpcomingNoteData>,
  today: string,
): boolean {
  const future = futureEntries(entries, today);
  return future.length === 0 || future.some((e) => hasPublishableNote(notes.get(e.id)));
}
