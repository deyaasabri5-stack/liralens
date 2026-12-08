/**
 * What a History Chart draws (follow-up of 2026-12-08). Pure, no Plot and no DOM.
 *
 * - `"rate"`: a pair's Rates, TRY per one unit (every Currency and Event page): 4 decimals.
 * - `"liraIndex"`: the Turkish lira strength index (src/lib/analytics/liraIndex.ts), derived in the
 *   browser from the Lira Basket's history: 2 decimals, and its own words where "rate" or "lira per
 *   {code}" would be wrong (summary, table, crosshair).
 */
import type { Locale } from "../../../site.config";
import { formatAmount, formatRate } from "../../i18n/format";

export type ChartKind = "rate" | "liraIndex";

/** The `data-index` value of a History Chart that draws the lira strength index. */
export const LIRA_INDEX_ATTR = "lira";

/** A value of the chart as text: a Rate with 4 decimals, an index value with 2. */
export function formatChartValue(value: number, lang: Locale, kind: ChartKind = "rate"): string {
  return kind === "liraIndex" ? formatAmount(value, lang) : formatRate(value, lang);
}
