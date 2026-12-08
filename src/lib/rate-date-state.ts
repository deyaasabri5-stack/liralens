/**
 * The Rate Date line's state (Story 1.16, follow-up approved 2026-12-08): one line in the Stale
 * banner's slot, always there when a displayed pair has a Rate, so the warning never pushes the
 * content down. Fresh, it names the displayed Rate Date quietly; stale, it is the Stale banner.
 * The build and the browser re-judge both call `rateDateState()`, so there is one rule.
 *
 * Imports only the finance core (the browser bundle stays small): never i18n, Plot or fetch.
 */
import { sourceInUse, staleBannerDate, type Calendars, type PairMeta } from "./analytics/freshness";

/** What the line shows: nothing (no displayed pair has a Rate), the fresh line, or the warning. */
export type RateDateState = { readonly kind: "fresh" | "stale"; readonly date: string } | null;

/**
 * The Rate Date the fresh line names: the oldest source-in-use Rate Date of the displayed pairs
 * (the same "oldest" rule as the warning), or `null` when no displayed pair has a Rate.
 */
export function displayedRateDate(pairMetas: readonly (PairMeta | null | undefined)[]): string | null {
  let oldest: string | null = null;
  for (const pairMeta of pairMetas) {
    if (!pairMeta) continue;
    const date = sourceInUse(pairMeta)?.date;
    if (date !== undefined && (oldest === null || date < oldest)) oldest = date;
  }
  return oldest;
}

/**
 * The line's state for the displayed pairs at `now`: the warning naming the oldest stale Rate Date
 * (`staleBannerDate`), else the fresh line naming the oldest Rate Date, else `null` (a pair with no
 * Rate never shows the line). Throws like `staleBannerDate` (a missing calendar, a year with no entry).
 */
export function rateDateState(
  pairMetas: readonly (PairMeta | null | undefined)[],
  calendars: Calendars,
  now: Date,
): RateDateState {
  const stale = staleBannerDate(pairMetas, calendars, now);
  if (stale !== null) return { kind: "stale", date: stale };
  const date = displayedRateDate(pairMetas);
  return date === null ? null : { kind: "fresh", date };
}
