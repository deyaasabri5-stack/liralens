/**
 * Build-side view logic for the Stale banner (Story 1.16, FR-3, AD-10). The browser re-judges with
 * src/lib/stale-controller.ts; both call `staleBannerDate()` from the finance core, so there is one
 * freshness rule.
 */
import type { Locale } from "../../site.config";
import { formatRateDate } from "../i18n/format";
import { t } from "../i18n/t";
import { sourceInUse, staleBannerDate } from "./analytics/freshness";
import type { InlineSlice } from "./data/slice";

/** Each displayed pair's meta entry, or `undefined` when the slice has none (that pair is ignored). */
export function pairMetasFor(slice: InlineSlice, pairs: readonly string[]) {
  const metaPairs = slice.meta?.pairs ?? {};
  return pairs.map((p) => (Object.hasOwn(metaPairs, p) ? metaPairs[p] : undefined));
}

/**
 * The build-time default: the date the banner names for `pairs` at `now`, or `null` (no banner).
 * With no meta or no calendars there is nothing to judge. A judge error (e.g. a year with no holiday
 * calendar entry) gives the fresh default and a build warning; the browser keeps that state too.
 */
export function buildStaleDate(slice: InlineSlice, pairs: readonly string[], now: Date): string | null {
  if (slice.meta === null || slice.calendars === null) return null;
  try {
    return staleBannerDate(pairMetasFor(slice, pairs), slice.calendars, now);
  } catch (err) {
    console.warn(`StaleBanner: freshness not judged at build (${(err as Error).message})`);
    return null;
  }
}

/** `Stale.banner` with the date in `lang`: "Rates may be out of date. Latest official rate: 27 Nov 2026." */
export function staleBannerText(lang: Locale, date: string): string {
  return t(lang, "Stale.banner", { date: formatRateDate(date, lang) });
}

/**
 * The banner text for every date the browser could name: the source-in-use date of each pair in
 * the slice. The client looks its text up here, so it needs no formatter or label code.
 */
export function staleBannerTexts(lang: Locale, slice: InlineSlice): Record<string, string> {
  const texts: Record<string, string> = {};
  for (const pairMeta of Object.values(slice.meta?.pairs ?? {})) {
    const date = sourceInUse(pairMeta)?.date;
    if (date !== undefined && !Object.hasOwn(texts, date)) texts[date] = staleBannerText(lang, date);
  }
  return texts;
}
