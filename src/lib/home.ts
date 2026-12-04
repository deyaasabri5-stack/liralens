/**
 * Home page content (Story 1.17, FR-36): the teaser cards under the Converter, in this order:
 * - "Latest event" (Story 2.11): only when an Event is published.
 * - "Coming up" (Story 4.6): exactly when the What's Ahead page is built (D1, the same gate as the
 *   nav tab), so it never links to a missing page. Then it is always shown: the next What's Ahead row
 *   (linking to its `#upcoming-{id}` anchor), or the empty-state text (linking to the page) when no
 *   row is left. This replaces Story 1.17's "no Upcoming Event → no card" rule. The browser re-picks
 *   the next row from the inlined rows (src/lib/home-upcoming-controller.ts).
 * With no card to show, Home renders no card, wrapper or heading (no placeholders, UX-DR47).
 *
 * Pure: the page passes `getPublishedEvents(lang)` (src/lib/content/events.ts) and the rows of
 * `getAheadPage(lang)` (src/lib/content/upcoming-load.ts), or `null` when that page is not built.
 */
import type { Locale } from "../../site.config";
import { t } from "../i18n/t";
import { calendarFor, type UpcomingEventType } from "./calendars";
import type { ResolvedEvent } from "./content/events";
import { aheadPath, currencyPath } from "./routes";
import { upcomingRowId } from "./upcoming-filter";
import type { UpcomingRow } from "./upcoming-view";

export type HomeTeaserVariant = "latest" | "upcoming";

/** One teaser card: a link to an existing page about one dated event. */
export interface HomeTeaserData {
  readonly variant: HomeTeaserVariant;
  /** The event's title, already in the page language. */
  readonly title: string;
  /** A generated route (src/lib/routes.ts); never a placeholder. */
  readonly href: string;
  /** The event's date, ISO `YYYY-MM-DD`; absent only for the "Coming up" empty state (no caption). */
  readonly date?: string;
  /** The event's source as shown in captions, e.g. "TCMB"; absent with `date`. */
  readonly sourceLabel?: string;
  /** The language of `title` when it differs from the page language (a fallback title); else absent. */
  readonly titleLang?: string;
  /** `upcoming` only: the calendar id of the row shown, absent for the empty state. */
  readonly upcomingId?: string;
}

/**
 * One What's Ahead row as Home inlines it for the browser re-pick: `{id, type, date, title}`, plus
 * `titleLang` only for a fallback title.
 */
export interface HomeUpcomingItem {
  readonly id: string;
  readonly type: UpcomingEventType;
  /** `YYYY-MM-DD`. */
  readonly date: string;
  readonly title: string;
  readonly titleLang?: string;
}

/** The What's Ahead rows reduced to the inline slice, in the rows' (calendar) order. */
export function homeUpcomingItems(rows: readonly Pick<UpcomingRow, "id" | "type" | "date" | "title" | "shownLang" | "fallback">[]): HomeUpcomingItem[] {
  return rows.map((r) => ({ id: r.id, type: r.type, date: r.date, title: r.title, ...(r.fallback ? { titleLang: r.shownLang } : {}) }));
}

/** `aheadPath(lang)#upcoming-{id}`: the What's Ahead row of the calendar id `id`. */
export function aheadRowHref(lang: Locale, id: string): string {
  return `${aheadPath(lang)}#${upcomingRowId(id)}`;
}

/**
 * The "Coming up" card at build time: the first of `items` (the rows are already the build's future
 * rows in calendar order), or the empty state ("The next dates haven't been announced yet", linking
 * to What's Ahead without a fragment) when there is none.
 */
export function upcomingTeaser(lang: Locale, items: readonly HomeUpcomingItem[]): HomeTeaserData {
  const next = items[0];
  if (next === undefined) return { variant: "upcoming", title: t(lang, "Ahead.empty"), href: aheadPath(lang) };
  return {
    variant: "upcoming",
    title: next.title,
    href: aheadRowHref(lang, next.id),
    date: next.date,
    sourceLabel: t(lang, calendarFor(next.type).sourceNameKey),
    upcomingId: next.id,
    ...(next.titleLang !== undefined && next.titleLang !== lang ? { titleLang: next.titleLang } : {}),
  };
}

/** The fields of a published Event the "Latest event" teaser reads. */
export type TeaserEvent = Pick<ResolvedEvent, "id" | "meta" | "resolved">;

/**
 * The teasers Home shows for `lang`, latest first:
 * - one `latest` card for the Event with the greatest Rate Date (ties: the greater id), linking to
 *   the USD/TRY page with that Event open (`?event=`), when an Event is published;
 * - one `upcoming` card (`upcomingTeaser`) when `upcoming` is not `null` (the What's Ahead page is built).
 * Empty when there is neither.
 */
export function homeTeasers(lang: Locale, events: readonly TeaserEvent[], upcoming: readonly HomeUpcomingItem[] | null = null): HomeTeaserData[] {
  const teasers: HomeTeaserData[] = [];
  const latest = latestTeaser(lang, events);
  if (latest !== null) teasers.push(latest);
  if (upcoming !== null) teasers.push(upcomingTeaser(lang, upcoming));
  return teasers;
}

/** The "Latest event" card, or `null` with no published Event. */
function latestTeaser(lang: Locale, events: readonly TeaserEvent[]): HomeTeaserData | null {
  let latest: TeaserEvent | undefined;
  for (const e of events) {
    if (
      latest === undefined ||
      e.meta.rateDate > latest.meta.rateDate ||
      (e.meta.rateDate === latest.meta.rateDate && e.id > latest.id)
    ) {
      latest = e;
    }
  }
  if (latest === undefined) return null;
  const source = latest.meta.sources[0];
  return {
    variant: "latest",
    title: latest.resolved.value.title,
    href: currencyPath(lang, "USD", { event: latest.id }),
    date: latest.meta.date,
    sourceLabel: source === undefined ? "" : (source.outlet ?? source.title),
    ...(latest.resolved.shownLang !== lang ? { titleLang: latest.resolved.shownLang } : {}),
  };
}
