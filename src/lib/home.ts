/**
 * Home page content (Story 1.17, FR-36): the teaser cards under the Converter. Epic 2 supplies the
 * "Latest event" teaser and Epic 4 the "Coming up" one; until then there is nothing to show, and
 * Home renders no card, wrapper or heading (no placeholders, UX-DR47).
 */
import type { Locale } from "../../site.config";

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
}

/** The teasers Home shows for `lang`, latest first. Empty until Epics 2 and 4 supply event data. */
export function homeTeasers(_lang: Locale): HomeTeaserData[] {
  return [];
}
