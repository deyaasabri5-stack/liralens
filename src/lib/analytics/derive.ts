/**
 * Derived Rates (FR-1, FR-2): pegged currencies and cross quotes. Pure functions, no I/O.
 *
 * May import only `../currencies.ts` and types from `../data/schemas.ts` (enforced by scripts/lint.mjs).
 * Values are kept at full precision; rounding happens only in the formatters.
 */
import { BASKET_CODE, basketComponents, byCode } from "../currencies.ts";
import type { Rate, SourceId } from "../data/schemas.ts";

/**
 * A conversion between two currencies, computed through TRY. Not a `Rate`: the pair is not
 * `CODE/TRY`, and the two sides may come from different sources and dates, so both are carried.
 */
export interface CrossQuote {
  /** Code of the currency converted from (the base of `a.pair`). */
  readonly from: string;
  /** Code of the currency converted to (the base of `b.pair`). */
  readonly to: string;
  /** Units of `to` per 1 unit of `from`. */
  readonly value: number;
  /** The two input pairs, `[from/TRY, to/TRY]`. */
  readonly inputs: readonly [string, string];
  /** The Rate Dates of the two inputs, in the same order. */
  readonly dates: readonly [string, string];
  /** The Data Sources of the two inputs, in the same order. */
  readonly sources: readonly [SourceId, SourceId];
}

/** The base code of a `CODE/TRY` pair; throws for a pair not quoted in TRY. */
function pairBase(pair: string): string {
  const [base, quote, ...rest] = pair.split("/");
  if (!base || quote !== "TRY" || rest.length > 0) throw new Error(`Expected a CODE/TRY pair, got ${JSON.stringify(pair)}`);
  return base;
}

const isPositive = (n: number): boolean => Number.isFinite(n) && n > 0;

/**
 * The TRY Rate of a pegged currency: USD/TRY ÷ `peg.per`, with the same source and date as the
 * USD/TRY input. Returns `null` when the USD/TRY Rate is missing or its value is not a positive
 * finite number. When USD/TRY is itself derived (ECB backup), its inputs are kept in the chain.
 *
 * Throws for a code that has no peg: USD/TRY, EUR/TRY and GBP/TRY (and every other EVDS currency)
 * are never derived here.
 */
export function derivePeg(usdTry: Rate | null | undefined, code: string): Rate | null {
  const currency = byCode(code);
  if (!currency) throw new Error(`Unknown currency code: ${JSON.stringify(code)}`);
  const peg = currency.peg;
  if (!peg) throw new Error(`${currency.code} has no peg and is never derived from another Rate`);
  if (!isPositive(peg.per)) throw new Error(`${currency.code}: peg.per must be a positive number, got ${peg.per}`);
  if (!usdTry) return null;
  const inputPair = `${peg.base}/TRY`;
  if (usdTry.pair !== inputPair) {
    throw new Error(`derivePeg(${currency.code}) needs a ${inputPair} Rate, got ${usdTry.pair}`);
  }
  if (!isPositive(usdTry.value)) return null;
  return {
    pair: `${currency.code}/TRY`,
    date: usdTry.date,
    value: usdTry.value / peg.per,
    source: usdTry.source,
    method: "derived",
    inputs: [inputPair, ...(usdTry.inputs ?? []), `peg:${currency.code}`],
  };
}

/** One Lira Basket component: a registry code and its weight (a fraction). */
export interface BasketWeight {
  readonly code: string;
  readonly basketWeight: number;
}

/**
 * The Lira Basket series (FR-20): `BASKET/TRY` = Σ weight · `CODE/TRY`, at full precision (no
 * rounding here). `seriesByCode` holds each component's Rates keyed by component code (USD, EUR).
 *
 * A Basket Rate exists only on a date where every component has a Rate and all of them share one
 * Data Source: a missing input or a mixed-source date gives no Rate (dates are never filled in).
 * Each Rate carries that source, `method: "derived"` and `inputs` naming every component series as
 * `SOURCE:CODE/TRY`, in weight order. Output is ascending by date.
 *
 * Throws when the weights do not sum to 1 (within 1e-9) or a weighted code has no series.
 */
export function deriveBasket(
  seriesByCode: Readonly<Record<string, readonly Rate[]>>,
  weights: readonly BasketWeight[] = basketComponents(),
): Rate[] {
  if (weights.length === 0) throw new Error("deriveBasket: no Basket weights");
  const sum = weights.reduce((s, w) => s + w.basketWeight, 0);
  if (!(Math.abs(sum - 1) <= 1e-9)) throw new Error(`deriveBasket: Basket weights must sum to 1, got ${sum}`);
  const byDate = weights.map((w) => {
    const series = Object.hasOwn(seriesByCode, w.code) ? seriesByCode[w.code] : undefined;
    if (!series) throw new Error(`deriveBasket: no ${w.code}/TRY series for the Basket component ${w.code}`);
    const pair = `${w.code}/TRY`;
    return new Map(series.filter((r) => r.pair === pair).map((r) => [r.date, r] as const));
  });
  const [first, ...rest] = byDate;
  const out: Rate[] = [];
  for (const [date, head] of first!) {
    const parts = [head, ...rest.map((m) => m.get(date))];
    if (parts.some((r) => r === undefined || !isPositive(r.value) || r.source !== head.source)) continue;
    const rates = parts as Rate[];
    out.push({
      pair: `${BASKET_CODE}/TRY`,
      date,
      value: rates.reduce((v, r, i) => v + weights[i]!.basketWeight * r.value, 0),
      source: head.source,
      method: "derived",
      inputs: rates.map((r) => `${head.source}:${r.pair}`),
    });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * Converts 1 unit of `a`'s currency into `b`'s currency through TRY: `a.value ÷ b.value`.
 * Returns `null` when either input is missing or has a value that is not a positive finite number.
 * Throws for a pair not quoted in TRY. Never refuses because the sources or dates differ; both are
 * carried so the converter can show them.
 */
export function crossQuote(a: Rate | null | undefined, b: Rate | null | undefined): CrossQuote | null {
  const from = a ? pairBase(a.pair) : null;
  const to = b ? pairBase(b.pair) : null;
  if (!a || !b || from === null || to === null || !isPositive(a.value) || !isPositive(b.value)) return null;
  return {
    from,
    to,
    value: a.value / b.value,
    inputs: [a.pair, b.pair],
    dates: [a.date, b.date],
    sources: [a.source, b.source],
  };
}

/**
 * A converter quote (Story 1.14, AD-5): what 1 unit of `from` is worth in `to`, computed through
 * TRY, with the Rate records it used. Not a `Rate`: either side may be TRY or both may be the same.
 */
export interface ConverterQuote {
  readonly from: string;
  readonly to: string;
  /** Units of `to` per 1 unit of `from`, at full precision. */
  readonly value: number;
  /**
   * The Rate legs used, `from`'s leg first: none for the same currency, one when either side is
   * TRY (TRY is 1 and needs no Rate), two for a cross through TRY.
   */
  readonly legs: readonly Rate[];
}

/** A convertible code (TRY or a Launch Currency, never the Lira Basket) in canonical form; throws for anything else. */
function convertible(code: string): string {
  const currency = byCode(code);
  if (!currency || currency.kind === "phase2" || currency.code === BASKET_CODE) throw new Error(`Not a Supported Currency: ${JSON.stringify(code)}`);
  return currency.code;
}

/**
 * The latest usable Rate for `code`/TRY in `latest`: `"TRY"` for TRY itself (1, no Rate needed),
 * `null` when the Rate is missing or its value is not a positive finite number.
 */
export function converterLeg(code: string, latest: Readonly<Record<string, Rate | undefined>>): Rate | "TRY" | null {
  const c = convertible(code);
  if (byCode(c)?.kind === "base") return "TRY";
  const pair = `${c}/TRY`;
  const rate = Object.hasOwn(latest, pair) ? latest[pair] : undefined;
  return rate && rate.pair === pair && isPositive(rate.value) ? rate : null;
}

/**
 * Quotes `from` in `to` with the latest Rates in `latest` (keyed by pair, e.g. "USD/TRY"):
 * the same currency is 1 with no Rate; TRY is 1 per TRY with no Rate; X→TRY is the X/TRY Rate
 * (direct); TRY→X is its inverse; X→Y is X/TRY ÷ Y/TRY (cross). Pegged currencies use their own
 * (derived) JOD/TRY, BHD/TRY or OMR/TRY Rate like any other leg. Returns `null` when a needed Rate
 * is missing or not a positive finite number; no value is invented. Throws for a code that is not
 * TRY or a Launch Currency.
 */
export function converterQuote(
  from: string,
  to: string,
  latest: Readonly<Record<string, Rate | undefined>>,
): ConverterQuote | null {
  const a = convertible(from);
  const b = convertible(to);
  if (a === b) return { from: a, to: b, value: 1, legs: [] };
  const legA = converterLeg(a, latest);
  const legB = converterLeg(b, latest);
  if (legA === null || legB === null) return null;
  const valueA = legA === "TRY" ? 1 : legA.value;
  const valueB = legB === "TRY" ? 1 : legB.value;
  const legs = [legA, legB].filter((l): l is Rate => l !== "TRY");
  return { from: a, to: b, value: valueA / valueB, legs };
}

/** `amount` of `quote.from` in `quote.to` (top → bottom). */
export function convertAmount(quote: ConverterQuote, amount: number): number {
  return amount * quote.value;
}

/** `amount` of `quote.to` in `quote.from` (bottom → top), the inverse of `convertAmount`. */
export function convertAmountBack(quote: ConverterQuote, amount: number): number {
  return amount / quote.value;
}
