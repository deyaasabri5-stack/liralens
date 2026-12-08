/**
 * View logic for the Turkish lira page (follow-up of 2026-12-08): the lira strength index built from
 * the Lira Basket's published data at build time. Pure: Rate records in, display text out. The index
 * math is src/lib/analytics/liraIndex.ts; numbers and dates come from src/i18n/format.ts only.
 */
import type { Locale } from "../../site.config";
import { formatAmount, formatLevelPercent, formatLongMonth, formatRateDate } from "../i18n/format";
import { t } from "../i18n/t";
import { LIRA_INDEX_BASE, LIRA_INDEX_BASE_DATE, liraIndexBaseRecord, liraIndexValue } from "./analytics/liraIndex";
import type { Rate } from "./data/schemas";
import { basketParts } from "./rate-view";

/** The index on the latest Basket Rate Date, with the two Basket Rates it is calculated from. */
export interface LiraIndexNow {
  /** The index value, not rounded (≈ 2.96 on 8 Dec 2026). */
  readonly value: number;
  /** The latest Basket Rate (its Rate Date and Data Source are the index's). */
  readonly latest: Rate;
  /** The Basket Rate on the base day. */
  readonly base: Rate;
}

/**
 * The index now, from the Basket's history (`rates/BASKET.json`, for the base day) and its latest
 * Rate (`latest.json`). `null` when either is missing, the history has no base-day record, or the
 * index cannot be calculated: the page then shows its no-data state.
 */
export function liraIndexNow(history: readonly Rate[] | null, latest: Rate | null): LiraIndexNow | null {
  if (history === null || latest === null) return null;
  const base = liraIndexBaseRecord(history);
  if (base === undefined) return null;
  const value = liraIndexValue(base.value, latest.value);
  return value === null ? null : { value, latest, base };
}

/** The page's texts for the index now. */
export interface LiraTexts {
  /** "Lira strength index (3 Jan 2005 = 100)". */
  readonly valueLabel: string;
  /** "2.96". */
  readonly value: string;
  /** "1 lira buys about 3.0% of what it bought in January 2005, measured against a dollar–euro basket." */
  readonly summary: string;
}

/** The base day as shown ("3 Jan 2005") and the base value as text ("100"). */
export function liraBaseVars(lang: Locale): { readonly date: string; readonly base: string } {
  return { date: formatRateDate(LIRA_INDEX_BASE_DATE, lang), base: String(LIRA_INDEX_BASE) };
}

/** The texts of the value block for `now`. */
export function liraTexts(lang: Locale, now: LiraIndexNow): LiraTexts {
  return {
    valueLabel: t(lang, "Lira.valueLabel", liraBaseVars(lang)),
    value: formatAmount(now.value, lang),
    // The index is "percent of the base day's value", so 2.96 reads "about 3.0%".
    summary: t(lang, "Lira.summary", { pct: formatLevelPercent(now.value, lang), month: formatLongMonth(LIRA_INDEX_BASE_DATE, lang) }),
  };
}

/** The explanation paragraphs: what the index means, then how it is calculated. */
export function liraExplanation(lang: Locale): readonly [string, string] {
  const vars = liraBaseVars(lang);
  return [t(lang, "Lira.intro", { ...vars, basket: basketParts(lang) }), t(lang, "Lira.method", vars)];
}
