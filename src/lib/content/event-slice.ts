/**
 * The Event slice of a chart page (Story 2.7, FR-8, UX-DR25): the few fields of each published Event
 * that applies to the chart's pair, inlined as its own `<script type="application/json"
 * data-event-slice>` inside the chart section. The browser draws the Event Markers from it and the
 * server renders the "Events in this range" list from the same entries.
 *
 * Pure: the caller passes `getPublishedEvents(lang)` (src/lib/content/events.ts), so fallback Events
 * come with the title of the language they are shown in. No `astro:` import, unit-tested directly.
 */
import type { Locale } from "../../../site.config";
import { formatRateDate } from "../../i18n/format";
import { t, type MessageKey } from "../../i18n/t";
import { appliesToPair } from "../analytics/largeMoves";
import { eventPath } from "../routes";
import type { EventMeta } from "./event-schemas";
import type { ResolvedEvent } from "./events";

export type EventType = EventMeta["type"];

/** One Event of the slice. */
export interface EventSliceEntry {
  readonly id: string;
  readonly rateDate: string;
  readonly type: EventType;
  readonly causeUnclear: boolean;
  /** The title in the language shown (the page language, or its fallback). */
  readonly title: string;
  /** The language of `title` when it differs from the page language (a fallback Event); else absent. */
  readonly titleLang?: string;
  /** The Event page, from `eventPath`. */
  readonly href: string;
  /** The marker's accessible name: "Event: TCMB rate decision, 22 Jun 2023". */
  readonly name: string;
}

/** The label of each Event type ("TCMB rate decision"). */
export const EVENT_TYPE_KEY: Readonly<Record<EventType, MessageKey>> = {
  "tcmb-decision": "Event.typeTcmbDecision",
  "cpi-release": "Event.typeCpiRelease",
  crisis: "Event.typeCrisis",
  "large-move": "Event.typeLargeMove",
  other: "Event.typeOther",
};

/** The marker's name: "Event: {type label}, {date}" / "Olay: {type label}, {date}". */
export function eventMarkerName(type: EventType, rateDate: string, lang: Locale): string {
  return t(lang, "Event.markerName", { type: t(lang, EVENT_TYPE_KEY[type]), date: formatRateDate(rateDate, lang) });
}

/** The slice for `pair` on a `lang` page: every Event that applies to the pair, by rateDate then id. */
export function eventSlice(
  events: readonly Pick<ResolvedEvent, "id" | "meta" | "resolved">[],
  pair: string,
  lang: Locale,
): EventSliceEntry[] {
  return events
    .filter((e) => appliesToPair(e.meta, pair))
    .map((e) => ({
      id: e.id,
      rateDate: e.meta.rateDate,
      type: e.meta.type,
      causeUnclear: e.meta.causeUnclear,
      title: e.resolved.value.title,
      ...(e.resolved.shownLang !== lang ? { titleLang: e.resolved.shownLang } : {}),
      href: eventPath(lang, e.id),
      name: eventMarkerName(e.meta.type, e.meta.rateDate, lang),
    }))
    .sort((a, b) => (a.rateDate === b.rateDate ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.rateDate < b.rateDate ? -1 : 1));
}

/** `entries` as the text of a `<script type="application/json">`: every `<` escaped (as `sliceJson`). */
export function eventSliceJson(entries: readonly EventSliceEntry[]): string {
  return JSON.stringify(entries).replace(/</g, "\\u003c");
}
