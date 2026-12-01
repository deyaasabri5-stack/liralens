/**
 * Upcoming Event notes (Story 4.3), the Astro side: loads the `upcoming` and `upcomingMeta`
 * collections, applies the review gate per language file and joins them to the calendar
 * (data/calendar/events.json, `loadUpcomingCalendar`) with today = `todayIstanbul(buildNow())`.
 * The rows and the D1 page gate are pure (src/lib/upcoming-view.ts); the join here
 * (`buildUpcomingNotes`) is unit-tested with astro:content mocked.
 */
import { getCollection } from "astro:content";
import type { Locale } from "../../../site.config";
import { LOCALES } from "../../i18n/locales";
import { todayIstanbul } from "../analytics/freshness";
import { buildNow, loadUpcomingCalendar } from "../data/load";
import type { UpcomingCalendarFile } from "../data/schemas";
import { aheadPageExistsFor, futureEntries, upcomingRows, type UpcomingNoteData, type UpcomingRow } from "../upcoming-view";
import { isPublishable } from "./gate";
import type { ContentLang } from "./translation";
import type { UpcomingMeta, UpcomingText } from "./upcoming-schemas";

export interface RawUpcomingMeta {
  readonly id: string;
  readonly data: UpcomingMeta;
}

export interface RawUpcomingText {
  /** `{id}/{lang}`. */
  readonly id: string;
  readonly data: UpcomingText;
  readonly body?: string;
  readonly rendered?: { readonly html: string };
}

const isContentLang = (code: string): code is ContentLang => LOCALES.some((l) => l.code === code);

/** No legal review applies to notes. */
const NO_LEGAL = { requiresLegal: false, legalReviewed: false } as const;

/**
 * Joins the note texts to their meta.yaml, gating each language; a text's `body` in the result is
 * its rendered HTML. Throws, naming the file, for a text with no meta.yaml or no rendered body.
 */
export function buildUpcomingNotes(metas: readonly RawUpcomingMeta[], texts: readonly RawUpcomingText[]): Map<string, UpcomingNoteData> {
  const notes = new Map<string, { sources: UpcomingMeta["sources"]; item: Record<string, unknown> }>();
  for (const m of metas) notes.set(m.id, { sources: m.data.sources, item: {} });
  for (const text of texts) {
    const [id = "", lang = ""] = text.id.split("/");
    const owner = notes.get(id);
    if (!owner) throw new Error(`Upcoming note "${text.id}" has no src/content/upcoming/${id}/meta.yaml`);
    if (!isContentLang(lang)) throw new Error(`Upcoming note "${text.id}": "${lang}" is not a content language`);
    const html = text.rendered?.html;
    if (html === undefined) throw new Error(`Upcoming note "${text.id}" has no rendered body`);
    owner.item[lang] = { publishable: isPublishable(text.data, NO_LEGAL), title: text.data.title, body: html };
  }
  return notes as Map<string, UpcomingNoteData>;
}

export interface UpcomingData {
  readonly entries: UpcomingCalendarFile;
  readonly notes: Map<string, UpcomingNoteData>;
  /** Istanbul today of the build's clock, `YYYY-MM-DD`. */
  readonly today: string;
}

async function readUpcoming(): Promise<UpcomingData> {
  const [texts, metas] = await Promise.all([getCollection("upcoming"), getCollection("upcomingMeta")]);
  return { entries: loadUpcomingCalendar(), notes: buildUpcomingNotes(metas, texts), today: todayIstanbul(buildNow()) };
}

/** The build's one load (and one clock reading), so every page and the nav tab agree. */
let cached: Promise<UpcomingData> | null = null;

/** Clears the build cache (unit tests that change the mocked collections, calendar or clock). */
export function resetUpcomingCache(): void {
  cached = null;
}

/**
 * The calendar, the gated notes and the build's today. Memoised for a build (one clock reading, so
 * a build crossing Istanbul midnight never shows the tab without the page); uncached in dev so the
 * dev server sees edits.
 */
export function loadUpcoming(): Promise<UpcomingData> {
  if (import.meta.env.DEV) return readUpcoming();
  cached ??= readUpcoming().catch((e: unknown) => {
    cached = null;
    throw e;
  });
  return cached;
}

/** D1: whether the What's Ahead page is built (and the "Ahead" nav tab shown); the same for every language. */
export async function aheadPageExists(): Promise<boolean> {
  const { entries, notes, today } = await loadUpcoming();
  return aheadPageExistsFor(entries, notes, today);
}

export interface AheadPageData {
  readonly rows: UpcomingRow[];
  /** True when no calendar entry is dated today or later: the page shows its empty state. */
  readonly noFutureEntries: boolean;
}

/** The What's Ahead rows for `lang`, or `null` when the page is not built (D1). */
export async function getAheadPage(lang: Locale): Promise<AheadPageData | null> {
  const { entries, notes, today } = await loadUpcoming();
  if (!aheadPageExistsFor(entries, notes, today)) return null;
  return { rows: upcomingRows(entries, notes, today, lang), noFutureEntries: futureEntries(entries, today).length === 0 };
}
