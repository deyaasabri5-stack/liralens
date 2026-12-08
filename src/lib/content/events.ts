/**
 * Events (Story 2.4), the Astro side: loads the `events` and `eventMeta` collections, applies the
 * review gate (factChecked && languageReviewed) and the translation fallback. Later stories only
 * ever see published Events: an Event with no publishable language is absent from every list here.
 * The join and the filter are pure (`buildEventItems`, `publishedEvents`) and unit-tested.
 */
import { getCollection } from "astro:content";
import { LOCALES } from "../../i18n/locales";
import { todayIstanbul } from "../analytics/freshness";
import { buildNow } from "../data/load";
import { correctionErrors, sortedCorrections, type Correction } from "./corrections";
import type { EventMeta, EventText } from "./event-schemas";
import { isPublishable } from "./gate";
import { hasPublishableBase, resolveTranslation, type ContentLang, type ResolvedTranslation, type TranslationItem } from "./translation";

/** One language of an Event. */
export interface EventTextPayload {
  readonly lang: ContentLang;
  readonly title: string;
  /** The Markdown body rendered to HTML at build time (trusted repository content). */
  readonly html: string;
  /** This language's dated corrections, newest first (Story 3.8); `[]` when there are none. */
  readonly corrections: readonly Correction[];
}

export interface EventItem {
  readonly id: string;
  readonly meta: EventMeta;
  readonly item: TranslationItem<EventTextPayload>;
}

/** An Event resolved for one requested language. `resolved.fallback` drives the Language notice. */
export interface ResolvedEvent {
  readonly id: string;
  readonly meta: EventMeta;
  readonly resolved: ResolvedTranslation<EventTextPayload>;
}

export interface RawEventMeta {
  readonly id: string;
  readonly data: EventMeta;
}

export interface RawEventText {
  /** `{id}/{lang}`. */
  readonly id: string;
  readonly data: EventText;
  readonly body?: string;
  readonly rendered?: { readonly html: string };
}

const isContentLang = (code: string): code is ContentLang => LOCALES.some((l) => l.code === code);

/** The review gate for an Event language: no legal review applies to Events. */
const NO_LEGAL = { requiresLegal: false, legalReviewed: false } as const;

/**
 * Joins texts to their meta, gating each language. Throws, naming the id, for a text with no meta.yaml,
 * and for any correction problem (`correctionErrors`, Story 3.8) so the build fails. `today` is the
 * Istanbul date of the build's clock.
 */
export function buildEventItems(
  metas: readonly RawEventMeta[],
  texts: readonly RawEventText[],
  today: string = todayIstanbul(buildNow()),
): EventItem[] {
  const items = new Map<string, { id: string; meta: EventMeta; item: Record<string, unknown> }>();
  for (const m of metas) items.set(m.id, { id: m.id, meta: m.data, item: {} });
  for (const text of texts) {
    const [id = "", lang = ""] = text.id.split("/");
    const owner = items.get(id);
    if (!owner) throw new Error(`Event text "${text.id}" has no src/content/events/${id}/meta.yaml`);
    if (!isContentLang(lang)) throw new Error(`Event text "${text.id}": "${lang}" is not a content language`);
    if (text.body !== undefined && text.body.trim() === "") throw new Error(`Event text "${text.id}" has an empty body`);
    const html = text.rendered?.html;
    if (html === undefined) throw new Error(`Event text "${text.id}" has no rendered body`);
    const publishable = isPublishable(text.data, NO_LEGAL);
    const meta = owner.meta.corrections;
    const notes = text.data.corrections;
    const problems = correctionErrors({ meta, text: notes, publishable, today });
    if (problems.length > 0) throw new Error(`Event text "${text.id}": ${problems.join("; ")}`);
    const corrections = sortedCorrections(meta, notes);
    owner.item[lang] = { publishable, lang, title: text.data.title, html, corrections };
  }
  return [...items.values()] as EventItem[];
}

/** True when `item` may be shown: its English or Turkish passed review (Story 7.4). */
const hasPublishedLanguage = (item: TranslationItem): boolean => hasPublishableBase(item);

/** Only the Events with a publishable English or Turkish text, by date then id. */
export function publishedEvents(items: readonly EventItem[]): EventItem[] {
  return items
    .filter((e) => hasPublishedLanguage(e.item))
    .sort((a, b) => (a.meta.date === b.meta.date ? (a.id < b.id ? -1 : 1) : a.meta.date < b.meta.date ? -1 : 1));
}

/** Every published Event (pure). Not cached: the dev server must see edited files. */
export async function loadEvents(): Promise<EventItem[]> {
  const [texts, metas] = await Promise.all([getCollection("events"), getCollection("eventMeta")]);
  return publishedEvents(buildEventItems(metas, texts));
}

/** `item` for `lang` through the fallback, or `null` when nothing along `lang`'s chain is publishable. */
function resolveEvent(e: EventItem, lang: ContentLang): ResolvedEvent | null {
  const resolved = resolveTranslation(e.item, lang);
  return resolved === null ? null : { id: e.id, meta: e.meta, resolved };
}

/** Every published Event that resolves for `lang`, oldest first. */
export async function getPublishedEvents(lang: ContentLang): Promise<ResolvedEvent[]> {
  return (await loadEvents()).flatMap((e) => resolveEvent(e, lang) ?? []);
}

/**
 * True when the Events list for `lang` shows at least one Event: the gate of the nav's Events item,
 * so the bar never points at the empty (thin, noindex) list.
 */
export async function eventsListHasEvents(lang: ContentLang): Promise<boolean> {
  return (await getPublishedEvents(lang)).length > 0;
}

/** The published Event `id` for `lang`, or `null` when it does not exist or nothing resolves. */
export async function getEvent(id: string, lang: ContentLang): Promise<ResolvedEvent | null> {
  const found = (await loadEvents()).find((e) => e.id === id);
  return found ? resolveEvent(found, lang) : null;
}
