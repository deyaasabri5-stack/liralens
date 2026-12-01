/**
 * Home page content (Story 1.17, FR-36): the teaser cards under the Converter. Story 2.11 supplies
 * the "Latest event" teaser and Epic 4 will add the "Coming up" one; with nothing to show, Home
 * renders no card, wrapper or heading (no placeholders, UX-DR47).
 *
 * Pure: the page passes `getPublishedEvents(lang)` (src/lib/content/events.ts).
 */
import type { Locale } from "../../site.config";
import type { ResolvedEvent } from "./content/events";
import { currencyPath } from "./routes";

export type HomeTeaserVariant = "latest" | "upcoming";

/** One teaser card: a link to an existing page about one dated event. */
export interface HomeTeaserData {
  readonly variant: HomeTeaserVariant;
  /** The event's title, already in the page language. */
  readonly title: string;
  /** A generated route (src/lib/routes.ts); never a placeholder. */
  readonly href: string;
  /** The event's date, ISO `YYYY-MM-DD`. */
  readonly date: string;
  /** The event's source as shown in captions, e.g. "TCMB". */
  readonly sourceLabel: string;
  /** The language of `title` when it differs from the page language (a fallback title); else absent. */
  readonly titleLang?: string;
}

/** The fields of a published Event the "Latest event" teaser reads. */
export type TeaserEvent = Pick<ResolvedEvent, "id" | "meta" | "resolved">;

/**
 * The teasers Home shows for `lang`, latest first: one `latest` card for the Event with the greatest
 * Rate Date (ties: the greater id), linking to the USD/TRY page with that Event open (`?event=`).
 * Empty when there is no published Event.
 */
export function homeTeasers(lang: Locale, events: readonly TeaserEvent[]): HomeTeaserData[] {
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
  if (latest === undefined) return [];
  const source = latest.meta.sources[0];
  return [
    {
      variant: "latest",
      title: latest.resolved.value.title,
      href: currencyPath(lang, "USD", { event: latest.id }),
      date: latest.meta.date,
      sourceLabel: source === undefined ? "" : (source.outlet ?? source.title),
      ...(latest.resolved.shownLang !== lang ? { titleLang: latest.resolved.shownLang } : {}),
    },
  ];
}
