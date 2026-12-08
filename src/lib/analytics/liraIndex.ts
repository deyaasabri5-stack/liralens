/**
 * The Turkish lira strength index (the Turkish lira page, follow-up of 2026-12-08). Pure functions, no I/O.
 *
 * The index is derived from the Lira Basket Rate (BASKET/TRY, TRY per one Basket unit) already
 * published in `rates/BASKET.json`; it adds no data of its own:
 *
 *   index_t = 100 × BASKET(2005-01-03) / BASKET_t
 *
 * so the first TCMB publishing day of the new lira is 100, and a lower value means a weaker lira
 * (more lira per Basket unit). It keeps each Basket record's Rate Date and Data Source.
 *
 * May import only `../currencies.ts` and types from `../data/schemas.ts` (enforced by scripts/lint.mjs).
 */
import type { Rate } from "../data/schemas.ts";

/** The base day of the index: the first TCMB publishing day of 2005 (the new lira). */
export const LIRA_INDEX_BASE_DATE = "2005-01-03";

/** The index value on the base day. */
export const LIRA_INDEX_BASE = 100;

/**
 * The index for a Basket Rate `basket`, given the Basket Rate on the base day `baseBasket`:
 * `100 × baseBasket / basket`. Not rounded. `null` when either value is not a finite number above 0.
 */
export function liraIndexValue(baseBasket: number, basket: number): number | null {
  if (!Number.isFinite(baseBasket) || !Number.isFinite(basket) || baseBasket <= 0 || basket <= 0) return null;
  return (LIRA_INDEX_BASE * baseBasket) / basket;
}

/** The Basket record dated `LIRA_INDEX_BASE_DATE`, or `undefined` when the history has none. */
export function liraIndexBaseRecord<T extends Pick<Rate, "date" | "value">>(basket: readonly T[]): T | undefined {
  return basket.find((r) => r.date === LIRA_INDEX_BASE_DATE);
}

/**
 * The index series from the Basket history `basket` (any order kept): each record with its `value`
 * replaced by the index, every other field (date, source, pair) unchanged. `null` when the history
 * has no record on the base day, or any value cannot be turned into an index (never a partial series).
 */
export function liraIndexSeries<T extends Pick<Rate, "date" | "value">>(basket: readonly T[]): T[] | null {
  const base = liraIndexBaseRecord(basket);
  if (base === undefined) return null;
  const out: T[] = [];
  for (const r of basket) {
    const value = liraIndexValue(base.value, r.value);
    if (value === null) return null;
    out.push({ ...r, value });
  }
  return out;
}
