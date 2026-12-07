/**
 * View logic for the Converter (Story 1.14). Pure: Rate records and amounts in, display text out.
 * Runs at build (the default state) and in the browser (every change), so both give the same text.
 * Numbers and dates come from src/i18n/format.ts; labels from src/i18n/{lang}.json; reviewed
 * captions from the `derived-peg` and `derived-through-try` fixed texts, passed in as plain text.
 */
import type { Locale } from "../../site.config";
import { currencyName } from "../i18n/currency-name";
import { formatAmount, formatRate, formatRateDate, parseAmount } from "../i18n/format";
import { isolateFor, listSeparator } from "../i18n/bidi";
import { dirOf } from "../i18n/locales";
import { t } from "../i18n/t";
import { convertAmount, convertAmountBack, converterLeg, converterQuote, type ConverterQuote } from "./analytics/derive";
import { byCode } from "./currencies";
import type { Rate } from "./data/schemas";
import { derivedCaption, rateCaption } from "./rate-view";
import { sourceLabel } from "./sources";

/** The latest Rate per `CODE/TRY` pair, as in the inline slice. */
export type LatestRates = Readonly<Record<string, Rate | undefined>>;

/** The reviewed fixed texts the Converter shows, as plain text in the Interface Language. */
export interface ConverterFixedTexts {
  /** `derived-peg`. */
  readonly peg: string;
  /** `derived-through-try`, with its `{inputA}`, `{inputB}` and `{caption}` placeholders. */
  readonly throughTry: string;
  /** The language `peg` is shown in when it fell back to another one (Story 7.7, D3); absent = the Interface Language. */
  readonly pegLang?: Locale;
  /** The language `throughTry` is shown in when it fell back (Story 7.7, D3); absent = the Interface Language. */
  readonly throughTryLang?: Locale;
}

/** A note's `lang`/`dir` attributes (Story 7.7, D3). */
export interface NoteAttrs {
  readonly lang?: Locale;
  readonly dir?: "ltr" | "rtl";
}

/**
 * The attributes of a note shown in `noteLang` on a `pageLang` page: none when it is the page's own
 * language, else its `lang`, plus its `dir` when that differs from the page's (e.g. English on Arabic).
 */
export function noteAttrs(pageLang: Locale, noteLang: Locale | undefined): NoteAttrs {
  if (noteLang === undefined || noteLang === pageLang) return {};
  const dir = dirOf(noteLang);
  return dir === dirOf(pageLang) ? { lang: noteLang } : { lang: noteLang, dir };
}

/** Which field: top is the currency converted from, bottom the one converted to. */
export type Side = "top" | "bottom";

export interface ConverterState {
  readonly from: string;
  readonly to: string;
  /** The amount in the top field, `null` when it is empty or no Rate exists. */
  readonly top: number | null;
  /** The amount in the bottom field, `null` when it is empty or no Rate exists. */
  readonly bottom: number | null;
}

export interface ConverterView {
  /** "2,500.50 USD = 86,802.36 TRY", or "—" when a field is empty or a Rate is missing. */
  readonly result: string;
  /** "1 USD = 34.7140 TRY", or `null` when a Rate is missing. */
  readonly rateLine: string | null;
  /** "TCMB EVDS · 27 Nov 2026" per Rate leg; one when both legs share source and date; none for the same currency. */
  readonly sourceCaptions: readonly string[];
  /** The caption under the result: the rate line and the source caption(s); `null` when a Rate is missing. */
  readonly caption: string | null;
  /** Derived-rate notes: through TRY, the USD peg, an ECB "calculated" caption. */
  readonly notes: readonly string[];
  /**
   * Per note (same order as `notes`), the language it is shown in when a reviewed fixed text fell back
   * to another language (Story 7.7, D3); `undefined` = the Interface Language.
   */
  readonly noteLangs: readonly (Locale | undefined)[];
  /** `Converter.noRate` naming the first missing pair, or `null`. */
  readonly noRate: string | null;
  /** What the live region says: "{result}, {source}, {date}" (joined with "، " in Arabic), the no-rate text, or `null` (nothing to say). */
  readonly announcement: string | null;
}

/** The "no value" mark shown instead of a number. */
export const NO_VALUE = "—";

const pairOf = (code: string): string => `${code}/TRY`;

/** The quote for `from` → `to`, or `null` when a needed Rate is missing. */
export function quoteFor(from: string, to: string, latest: LatestRates): ConverterQuote | null {
  return converterQuote(from, to, latest);
}

/** The amount for the other field after `side` changed to `value`; `null` without a quote. */
export function otherAmount(quote: ConverterQuote | null, side: Side, value: number): number | null {
  if (quote === null) return null;
  return side === "top" ? convertAmount(quote, value) : convertAmountBack(quote, value);
}

/** What a visitor typed in a field. */
export type AmountInput =
  | { readonly kind: "empty" }
  | { readonly kind: "invalid"; readonly message: string }
  | { readonly kind: "valid"; readonly value: number };

/** `Converter.invalid` with the example amount in the Interface Language ("Enter a number like 2,500.50"). */
export function invalidMessage(lang: Locale): string {
  return t(lang, "Converter.invalid", { example: formatAmount(2500.5, lang) });
}

/** Reads a field's text with `parseAmount`: empty, invalid (with its message) or a valid amount. */
export function readAmount(lang: Locale, raw: string): AmountInput {
  const parsed = parseAmount(raw, lang);
  if (parsed.ok) return { kind: "valid", value: parsed.value };
  return parsed.reason === "empty" ? { kind: "empty" } : { kind: "invalid", message: invalidMessage(lang) };
}

/** A field's text for `amount`: formatted with `formatAmount`, or "" for `null`. */
export function amountText(lang: Locale, amount: number | null): string {
  return amount === null ? "" : formatAmount(amount, lang);
}

/** `Converter.amountIn`: "Amount in USD". */
export function amountLabel(lang: Locale, code: string): string {
  return t(lang, "Converter.amountIn", { code });
}

/** `Converter.chip`, the chip's accessible name: "Currency: US dollar, change". */
export function chipLabel(lang: Locale, code: string): string {
  return t(lang, "Converter.chip", { name: currencyName(code, lang) });
}

/** The state after swapping: the currencies change places, the top amount stays and the bottom is recomputed. */
export function swapState(state: ConverterState, latest: LatestRates): ConverterState {
  return withPair(state, state.to, state.from, latest);
}

/**
 * The state with a new pair: the top amount stays and the bottom is recomputed. When only the
 * bottom has an amount (typed while the pair had no Rate), it stays and the top is recomputed.
 */
export function withPair(state: ConverterState, from: string, to: string, latest: LatestRates): ConverterState {
  const quote = quoteFor(from, to, latest);
  const { top, bottom } = state;
  if (top === null && bottom !== null) return { from, to, top: otherAmount(quote, "bottom", bottom), bottom };
  return { from, to, top, bottom: top === null ? null : otherAmount(quote, "top", top) };
}

/** Fills `{name}` placeholders in a fixed text; throws for a placeholder `vars` does not fill. */
export function fillPlaceholders(text: string, vars: Readonly<Record<string, string>>): string {
  return text.replace(/\{([A-Za-z][A-Za-z0-9]*)\}/g, (_m, name: string) => {
    if (!Object.hasOwn(vars, name)) throw new Error(`fillPlaceholders: no value for {${name}}`);
    return vars[name] as string;
  });
}

const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

/** A fixed text's rendered HTML as plain text: tags removed, entities decoded, whitespace collapsed. */
export function plainText(html: string): string {
  return html
    // Story 7.7: a <bdi> isolate (Arabic drafts around pair codes) survives as U+2068…U+2069.
    .replace(/<bdi(?:\s[^>]*)?>/gi, "\u2068")
    .replace(/<\/bdi\s*>/gi, "\u2069")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
      if (e[0] === "#") {
        const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : Number(e.slice(1));
        return Number.isFinite(n) ? String.fromCodePoint(n) : m;
      }
      return ENTITIES[e.toLowerCase()] ?? m;
    })
    .replace(/\s+/g, " ")
    .trim();
}

/** The unique (source, date) legs, in order. */
function uniqueLegs(legs: readonly Rate[]): Rate[] {
  const seen = new Set<string>();
  return legs.filter((l) => {
    const key = `${l.source}|${l.date}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** The first `CODE/TRY` pair the quote needs and does not have. */
function missingPair(from: string, to: string, latest: LatestRates): string {
  for (const code of [from, to]) if (converterLeg(code, latest) === null) return pairOf(code);
  return pairOf(from);
}

/** Everything the Converter shows for `state`, in `lang`. */
export function converterView(lang: Locale, state: ConverterState, latest: LatestRates, texts: ConverterFixedTexts): ConverterView {
  const { from, to } = state;
  const quote = quoteFor(from, to, latest);
  if (quote === null) {
    const noRate = t(lang, "Converter.noRate", { pair: missingPair(from, to, latest) });
    return { result: NO_VALUE, rateLine: null, sourceCaptions: [], caption: null, notes: [], noteLangs: [], noRate, announcement: noRate };
  }

  const hasAmounts = state.top !== null && state.bottom !== null;
  // In Arabic each "amount code" unit is bidi-isolated (Story 7.6, D8), so "2,500 TRY = 287.40 SAR"
  // keeps its order inside right-to-left text.
  const unit = (amount: string, code: string) => isolateFor(lang, `${amount} ${code}`);
  const result = hasAmounts
    ? `${unit(formatAmount(state.top as number, lang), from)} = ${unit(formatAmount(state.bottom as number, lang), to)}`
    : NO_VALUE;
  const rateLine = `${unit("1", from)} = ${unit(formatRate(quote.value, lang), to)}`;
  const legs = uniqueLegs(quote.legs);
  const sourceCaptions = legs.map((l) => rateCaption(lang, l));
  const caption = [rateLine, ...(sourceCaptions.length > 0 ? [sourceCaptions.join("; ")] : [])].join(" · ");

  const notes: string[] = [];
  const noteLangs: (Locale | undefined)[] = [];
  const note = (text: string, textLang: Locale | undefined) => {
    notes.push(text);
    noteLangs.push(textLang === lang ? undefined : textLang);
  };
  const isTry = (code: string) => byCode(code)?.kind === "base";
  if (from !== to && !isTry(from) && !isTry(to)) {
    note(
      fillPlaceholders(texts.throughTry, {
        inputA: isolateFor(lang, pairOf(from)),
        inputB: isolateFor(lang, pairOf(to)),
        caption: sourceCaptions.join("; "),
      }),
      texts.throughTryLang,
    );
  }
  if (from !== to && (byCode(from)?.peg || byCode(to)?.peg)) note(texts.peg, texts.pegLang);
  for (const leg of quote.legs) {
    const derived = derivedCaption(lang, leg);
    if (derived?.kind === "calculated" && !notes.includes(derived.text)) note(derived.text, undefined);
  }

  const announcement = hasAmounts
    ? [
        result,
        ...legs.flatMap((l) => [isolateFor(lang, sourceLabel(l.source, lang)), isolateFor(lang, formatRateDate(l.date, lang))]),
      ].join(listSeparator(lang))
    : null;
  return { result, rateLine, sourceCaptions, caption, notes, noteLangs, noRate: null, announcement };
}

/** The state for `from` → `to` with `top` in the top field and the bottom computed. */
export function initialState(from: string, to: string, top: number, latest: LatestRates): ConverterState {
  return withPair({ from, to, top, bottom: null }, from, to, latest);
}
