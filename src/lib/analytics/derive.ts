/**
 * Derived Rates (FR-1, FR-2): pegged currencies and cross quotes. Pure functions, no I/O.
 *
 * May import only `../currencies.ts` and types from `../data/schemas.ts` (enforced by scripts/lint.mjs).
 * Values are kept at full precision; rounding happens only in the formatters.
 */
import { byCode } from "../currencies.ts";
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
