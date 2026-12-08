/**
 * Build-side view logic for the Rate Date line and Stale banner (Story 1.16, FR-3, AD-10; the
 * always-present line was approved on 2026-12-08). The browser re-judges with
 * src/lib/stale-controller.ts; both call `rateDateState()` (src/lib/rate-date-state.ts, built on the
 * finance core's `staleBannerDate()`), so there is one freshness rule.
 */
import type { Locale } from "../../site.config";
import { formatRateDate } from "../i18n/format";
import { t } from "../i18n/t";
import { sourceInUse } from "./analytics/freshness";
import type { InlineSlice } from "./data/slice";
import { displayedRateDate, rateDateState, type RateDateState } from "./rate-date-state";

/** Each displayed pair's meta entry, or `undefined` when the slice has none (that pair is ignored). */
export function pairMetasFor(slice: InlineSlice, pairs: readonly string[]) {
  const metaPairs = slice.meta?.pairs ?? {};
  return pairs.map((p) => (Object.hasOwn(metaPairs, p) ? metaPairs[p] : undefined));
}

/**
 * The build-time default for `pairs` at `now`: the warning, the fresh Rate Date line, or `null`
 * (no displayed pair has a Rate: no line at all). With no meta there is nothing to show. With no
 * calendars, or when the judge throws (e.g. a year with no holiday calendar entry), the line is the
 * fresh default and the build warns; the browser keeps that state too.
 */
export function buildRateDateState(slice: InlineSlice, pairs: readonly string[], now: Date): RateDateState {
  if (slice.meta === null) return null;
  const metas = pairMetasFor(slice, pairs);
  const freshDefault = (): RateDateState => {
    const date = displayedRateDate(metas);
    return date === null ? null : { kind: "fresh", date };
  };
  if (slice.calendars === null) return freshDefault();
  try {
    return rateDateState(metas, slice.calendars, now);
  } catch (err) {
    console.warn(`StaleBanner: freshness not judged at build (${(err as Error).message})`);
    return freshDefault();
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

/** `Stale.rateDate` with the date in `lang`, the fresh line: "Latest official rate: 27 Nov 2026." */
export function rateDateText(lang: Locale, date: string): string {
  return t(lang, "Stale.rateDate", { date: formatRateDate(date, lang) });
}

/** The fresh line's text for every date the browser could name (as `staleBannerTexts`). */
export function rateDateTexts(lang: Locale, slice: InlineSlice): Record<string, string> {
  const texts: Record<string, string> = {};
  for (const date of Object.keys(staleBannerTexts(lang, slice))) texts[date] = rateDateText(lang, date);
  return texts;
}
