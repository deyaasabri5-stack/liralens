/**
 * Number and date formatting, and amount parsing, for every language in the locale table (AD-7).
 *
 * This is the only module that calls `Intl` (enforced by scripts/lint.mjs, check 7). Values are
 * stored at full precision and rounded only here.
 *
 * Output separators (normalised from `Intl.formatToParts`, so every engine gives the same text):
 *
 * | Language | Locale                    | Decimal | Grouping                                       |
 * |----------|---------------------------|---------|------------------------------------------------|
 * | tr       | `tr-TR`                   | `,`     | `.`                                            |
 * | en       | `en-GB`                   | `.`     | `,`                                            |
 * | ar       | `ar-u-ca-gregory-nu-latn` | `.`     | `,` (Western digits, Gregorian calendar; invisible direction marks removed) |
 * | ru       | `ru-RU`                   | `,`     | U+00A0 NBSP                                    |
 *
 * Engines differ on the Russian space (Node 26's ICU emits U+00A0, some browsers U+202F), so every
 * space-type character in a formatted number (grouping, or the space before a Russian `%`) is
 * normalised to U+00A0. Minus is always U+2212, and zero never shows a minus. Percent-sign
 * placement follows each locale (`−%1,2` in Turkish, `−1.2%` in English and Arabic, `−1,2 %` in
 * Russian).
 *
 * Rate Dates are ISO `YYYY-MM-DD` strings. They are parsed as calendar dates and formatted with
 * `timeZone: "UTC"`, so the same text comes out in every visitor time zone. Years before 1900 are
 * rejected (no Rate Date is that old, and engines print two-digit years ambiguously).
 */
import { isolate } from "./bidi.ts";
import type { LocaleCode } from "./locales.ts";

/** The `Intl` locale for each language. Arabic is pinned to Western digits and the Gregorian calendar. */
const INTL_LOCALE: Readonly<Record<LocaleCode, string>> = {
  tr: "tr-TR",
  en: "en-GB",
  ar: "ar-u-ca-gregory-nu-latn",
  ru: "ru-RU",
};

const NBSP = "\u00A0";

/** The documented decimal and grouping separators per language (see the table above). */
const SEPARATORS: Readonly<Record<LocaleCode, { readonly decimal: string; readonly group: string }>> = {
  tr: { decimal: ",", group: "." },
  en: { decimal: ".", group: "," },
  ar: { decimal: ".", group: "," },
  ru: { decimal: ",", group: NBSP },
};

/**
 * Month style per language: Turkish spells the month out ("29 Kasım 2026"); English, Arabic and
 * Russian use the short form ("29 Nov 2026", "29 نوفمبر 2026", "29 нояб. 2026 г.").
 */
const MONTH_STYLE: Readonly<Record<LocaleCode, "long" | "short">> = {
  tr: "long",
  en: "short",
  ar: "short",
  ru: "short",
};

const MINUS = "\u2212";
/** Space-type characters `Intl` may put inside a formatted number. */
const SPACES = /[ \u00A0\u2007\u2009\u202F]/g;
/** Invisible bidi controls `Intl` may add (LRM, RLM, ALM, embeddings/overrides, isolates). */
const BIDI_MARKS = /[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/g;
/** Eastern Arabic (U+0660–0669) and Persian (U+06F0–06F9) digits. */
const NON_LATIN_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;

function latinDigits(s: string): string {
  return s.replace(NON_LATIN_DIGITS, (d) => String((d.codePointAt(0) ?? 0) & 0xf));
}

function assertLang(lang: string): asserts lang is LocaleCode {
  if (!Object.hasOwn(INTL_LOCALE, lang)) throw new RangeError(`Unknown language ${JSON.stringify(lang)}`);
}

/** Decimal places a Rate is shown with (`formatRate`). */
export const RATE_DECIMALS = 4;
/** Decimal places an amount is shown with (`formatAmount`). */
export const AMOUNT_DECIMALS = 2;
/** Decimal places a percentage change is shown with (`formatPercent`). */
const PERCENT_DECIMALS = 1;

const numberFormats = new Map<string, Intl.NumberFormat>();

type NumberKind = "rate" | "amount" | "percent" | "percentUnsigned" | "wholePercent" | "whole" | "level" | "levelPlain";

function numberFormat(lang: LocaleCode, kind: NumberKind): Intl.NumberFormat {
  const key = `${lang}:${kind}`;
  let nf = numberFormats.get(key);
  if (!nf) {
    const digits =
      kind === "rate"
        ? RATE_DECIMALS
        : kind === "amount"
          ? AMOUNT_DECIMALS
          : kind === "percent" || kind === "percentUnsigned" || kind === "level" || kind === "levelPlain"
            ? PERCENT_DECIMALS
            : 0;
    const percent = kind === "percent" || kind === "percentUnsigned" || kind === "wholePercent" || kind === "level";
    nf = new Intl.NumberFormat(INTL_LOCALE[lang], {
      style: percent ? "percent" : "decimal",
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      useGrouping: true,
      // "negative": a minus only when the rounded value is below zero, so -0 and -0.001 show "0.00".
      signDisplay: kind === "percent" ? "exceptZero" : kind === "percentUnsigned" || kind === "wholePercent" ? "never" : "negative",
    });
    numberFormats.set(key, nf);
  }
  return nf;
}

/** Formats `value` with `nf`, rewriting each part to the documented separators for `lang`. */
function formatNumber(value: number, lang: LocaleCode, nf: Intl.NumberFormat): string {
  if (!Number.isFinite(value)) throw new RangeError(`Cannot format a non-finite number: ${value}`);
  const sep = SEPARATORS[lang];
  let out = "";
  for (const part of nf.formatToParts(value)) {
    switch (part.type) {
      case "decimal":
        out += sep.decimal;
        break;
      case "group":
        out += sep.group;
        break;
      case "minusSign":
        out += MINUS;
        break;
      case "plusSign":
        out += "+";
        break;
      case "integer":
      case "fraction":
        out += latinDigits(part.value);
        break;
      default:
        out += part.value.replace(SPACES, NBSP);
    }
  }
  return out.replace(BIDI_MARKS, "");
}

/** A Rate (TRY per unit) with 4 decimals, e.g. `34,8200` (tr) or `34.8200` (en). */
export function formatRate(value: number, lang: LocaleCode): string {
  assertLang(lang);
  return formatNumber(value, lang, numberFormat(lang, "rate"));
}

/** An amount with 2 decimals, e.g. `3.482,00` (tr), `3,482.00` (en/ar), `3 482,00` (ru, U+00A0). */
export function formatAmount(value: number, lang: LocaleCode): string {
  assertLang(lang);
  return formatNumber(value, lang, numberFormat(lang, "amount"));
}

export interface PercentOptions {
  /**
   * `true` (default): an explicit sign, `+2.1%` / `−1.2%`. `false`: the magnitude only, `2.1%` for
   * both +2.1 and −2.1 (for sentences that already say "rose" or "fell").
   */
  readonly signed?: boolean;
}

/**
 * A percentage change given in percent points (−1.234 means −1.234 %), with 1 decimal and an
 * explicit sign: `+2.1%`, `−1.2%` (U+2212). A value that rounds to zero has no sign. With
 * `{ signed: false }` the sign is never shown.
 */
export function formatPercent(value: number, lang: LocaleCode, options: PercentOptions = {}): string {
  assertLang(lang);
  if (!Number.isFinite(value)) throw new RangeError(`Cannot format a non-finite number: ${value}`);
  const kind = options.signed === false ? "percentUnsigned" : "percent";
  return formatNumber(value / 100, lang, numberFormat(lang, kind));
}

export interface LevelPercentOptions {
  /**
   * `true` (default): with the language's percent sign, `47.1%` (en), `%47,1` (tr). `false`: the
   * number only, `47.1` / `47,1`, for sentences that say "percent" / "yüzde" in words.
   */
  readonly symbol?: boolean;
}

/**
 * A level given in percent (Story 6.5: an inflation rate or a policy rate, 47.1 means 47.1 %), with
 * 1 decimal and no forced sign: `47.1%` (en), `%47,1` (tr), `47,1 %` (ru, U+00A0). A negative value
 * keeps its minus (U+2212); a value that rounds to zero has none. With `{ symbol: false }` only the
 * number is shown.
 */
export function formatLevelPercent(value: number, lang: LocaleCode, options: LevelPercentOptions = {}): string {
  assertLang(lang);
  if (!Number.isFinite(value)) throw new RangeError(`Cannot format a non-finite number: ${value}`);
  return options.symbol === false
    ? formatNumber(value, lang, numberFormat(lang, "levelPlain"))
    : formatNumber(value / 100, lang, numberFormat(lang, "level"));
}

/**
 * A fraction as a whole percent with no sign (Story 3.5): 0.95 → `95%` (en), `%95` (tr). For
 * thresholds and shares in sentences, not for changes (see `formatPercent`). Throws when the
 * percent is not a whole number (0.975), so a threshold is never misstated by rounding.
 */
export function formatWholePercent(fraction: number, lang: LocaleCode): string {
  assertLang(lang);
  if (!Number.isFinite(fraction)) throw new RangeError(`Cannot format a non-finite number: ${fraction}`);
  const percent = fraction * 100;
  if (Math.abs(percent - Math.round(percent)) > 1e-9) throw new RangeError(`Not a whole percent: ${fraction}`);
  return formatNumber(fraction, lang, numberFormat(lang, "wholePercent"));
}

/** A whole number (a count) with the language's grouping, e.g. `20`, `1.000` (tr), `1,000` (en). */
export function formatWholeNumber(value: number, lang: LocaleCode): string {
  assertLang(lang);
  if (!Number.isInteger(value)) throw new RangeError(`Not a whole number: ${value}`);
  return formatNumber(value, lang, numberFormat(lang, "whole"));
}

const exactFormats = new Map<string, Intl.NumberFormat>();

/**
 * A registry constant (a peg) with exactly the decimals it is written with, never rounded:
 * 0.3845 → `0.3845` (en), `0,3845` (tr); 0.709 → `0,709` (tr).
 */
export function formatExactNumber(value: number, lang: LocaleCode): string {
  assertLang(lang);
  if (!Number.isFinite(value)) throw new RangeError(`Cannot format a non-finite number: ${value}`);
  const text = String(value);
  if (/e/i.test(text)) throw new RangeError(`Cannot format ${text} exactly: exponent notation`);
  const digits = (text.split(".")[1] ?? "").length;
  const key = `${lang}:${digits}`;
  let nf = exactFormats.get(key);
  if (!nf) {
    nf = new Intl.NumberFormat(INTL_LOCALE[lang], {
      style: "decimal",
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
      useGrouping: true,
      signDisplay: "negative",
    });
    exactFormats.set(key, nf);
  }
  return formatNumber(value, lang, nf);
}

/** A time of day as `HH:MM` on the 24-hour clock (Story 3.5), e.g. `16:30`; the same in every language. */
export function formatTimeOfDay(time: { readonly hour: number; readonly minute: number }, lang: LocaleCode): string {
  assertLang(lang);
  const { hour, minute } = time;
  if (!Number.isInteger(hour) || hour < 0 || hour > 23 || !Number.isInteger(minute) || minute < 0 || minute > 59) {
    throw new RangeError(`Not a time of day: ${JSON.stringify(time)}`);
  }
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

const listFormats = new Map<LocaleCode, Intl.ListFormat>();

/** Items joined with the language's "and": "A and B", "A, B and C" (en), "A ve B" (tr). */
export function formatList(items: readonly string[], lang: LocaleCode): string {
  return listFormat(lang).format(items).replace(BIDI_MARKS, "");
}

function listFormat(lang: LocaleCode): Intl.ListFormat {
  assertLang(lang);
  let lf = listFormats.get(lang);
  if (!lf) {
    lf = new Intl.ListFormat(INTL_LOCALE[lang], { style: "long", type: "conjunction" });
    listFormats.set(lang, lf);
  }
  return lf;
}

/** One piece of a joined list: one of the items (`index` into them) or the joining text between them. */
export type ListPart = { readonly type: "item"; readonly index: number } | { readonly type: "text"; readonly value: string };

/**
 * `formatList` in pieces, so each item can be rendered on its own (as a link): the items in order,
 * with the language's separators and "and" as text pieces between them.
 */
export function formatListParts(items: readonly string[], lang: LocaleCode): ListPart[] {
  let index = 0;
  const parts: ListPart[] = [];
  for (const part of listFormat(lang).formatToParts(items)) {
    if (part.type === "element") parts.push({ type: "item", index: index++ });
    else {
      const value = part.value.replace(BIDI_MARKS, "");
      if (value !== "") parts.push({ type: "text", value });
    }
  }
  return parts;
}

/**
 * `formatList(items, lang)`, with each item bidi-isolated in Arabic (Story 7.6), so "ECB EUR/GBP" and
 * "ECB EUR/TRY" stay whole and the Arabic "and" sits between them in reading order. Other languages
 * get plain `formatList`.
 */
export function formatIsolatedList(items: readonly string[], lang: LocaleCode): string {
  if (lang !== "ar") return formatList(items, lang);
  return formatListParts(items, lang)
    .map((part) => (part.type === "item" ? isolate(items[part.index] ?? "") : part.value))
    .join("");
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MIN_YEAR = 1900;
const dateFormats = new Map<string, Intl.DateTimeFormat>();

/**
 * The UTC milliseconds of a Rate Date (`YYYY-MM-DD`), read as a calendar date with `Date.UTC` from
 * its ISO parts (never local-time parsing). Throws for anything that is not a real calendar date,
 * and for years before 1900.
 */
function isoDateMs(iso: string): number {
  const m = ISO_DATE.exec(iso);
  if (!m) throw new RangeError(`Not a YYYY-MM-DD date: ${JSON.stringify(iso)}`);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < MIN_YEAR) throw new RangeError(`Unsupported year in ${JSON.stringify(iso)}: Rate Dates start at ${MIN_YEAR}`);
  const ms = Date.UTC(y, mo - 1, d);
  const check = new Date(ms);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    throw new RangeError(`Not a calendar date: ${JSON.stringify(iso)}`);
  }
  return ms;
}

function dateFormat(lang: LocaleCode, kind: "date" | "day" | "month" | "longMonth" | "year"): Intl.DateTimeFormat {
  const key = `${lang}:${kind}`;
  let df = dateFormats.get(key);
  if (!df) {
    const options: Intl.DateTimeFormatOptions =
      kind === "date"
        ? { day: "numeric", month: MONTH_STYLE[lang], year: "numeric" }
        : kind === "day"
          ? { day: "numeric", month: "short" }
          : kind === "month"
          ? { month: "short", year: "numeric" }
          : kind === "longMonth"
            ? { month: "long", year: "numeric" }
            : { year: "numeric" };
    df = new Intl.DateTimeFormat(INTL_LOCALE[lang], { timeZone: "UTC", ...options });
    dateFormats.set(key, df);
  }
  return df;
}

/**
 * A Rate Date (`YYYY-MM-DD`) as text in `lang`, e.g. "29 Kasım 2026" (tr) or "29 Nov 2026" (en).
 * The ISO parts are read as a calendar date and formatted in UTC, so no time zone shifts the day.
 * Throws for anything that is not a real calendar date, and for years before 1900.
 */
export function formatRateDate(iso: string, lang: LocaleCode): string {
  assertLang(lang);
  const ms = isoDateMs(iso);
  return latinDigits(dateFormat(lang, "date").format(ms)).replace(BIDI_MARKS, "");
}

/** A date range's two sides around its en dash, without the (engine-dependent) spaces around it. */
const RANGE_PARTS = /^(.*?)\s*–\s*(.*)$/s;

/**
 * A range of Rate Dates (`YYYY-MM-DD`, start ≤ end) as text in `lang` (Story 2.8, marker clusters),
 * with `formatRateDate`'s options and cleanup and the shared parts written once: "10–24 Mar 2025",
 * "10 Mar – 2 Apr 2025", "30 Dec 2024 – 2 Jan 2025" (en). Equal dates give one date. The dash is
 * an en dash, tight after a bare day number ("10–24") and spaced otherwise, whatever spaces the
 * engine emits.
 * Throws for invalid dates (as `formatRateDate`) and for a start after the end.
 */
export function formatRateDateRange(startIso: string, endIso: string, lang: LocaleCode): string {
  assertLang(lang);
  const start = isoDateMs(startIso);
  const end = isoDateMs(endIso);
  if (start > end) throw new RangeError(`Range starts after it ends: ${startIso} > ${endIso}`);
  if (start === end) return formatRateDate(startIso, lang);
  const text = latinDigits(dateFormat(lang, "date").formatRange(start, end)).replace(BIDI_MARKS, "");
  const parts = RANGE_PARTS.exec(text);
  if (!parts) return text;
  const [, from = "", to = ""] = parts;
  return /^\d+$/.test(from) ? `${from}–${to}` : `${from} – ${to}`;
}

/**
 * A History Chart axis tick (Story 2.1) for the date `iso` (`YYYY-MM-DD`): `"day"` gives the day and
 * short month ("2 Nov" en, "2 Kas" tr), `"month"` the short month and year ("Nov 2026", "Kas 2026"),
 * `"year"` the year only ("2026"). Read and formatted in UTC like `formatRateDate`, with the same
 * input checks.
 */
export function formatChartTick(iso: string, lang: LocaleCode, unit: "day" | "month" | "year"): string {
  assertLang(lang);
  if (unit !== "day" && unit !== "month" && unit !== "year") throw new RangeError(`Unknown tick unit ${JSON.stringify(unit)}`);
  const ms = isoDateMs(iso);
  return latinDigits(dateFormat(lang, unit).format(ms)).replace(BIDI_MARKS, "");
}

/**
 * The month of `iso` (`YYYY-MM-DD`) as short month and year (Story 6.5, the Learn charts): "Nov 2026"
 * (en), "Kas 2026" (tr). Read and formatted in UTC like `formatRateDate`, with the same input checks.
 */
export function formatMonth(iso: string, lang: LocaleCode): string {
  assertLang(lang);
  const ms = isoDateMs(iso);
  return latinDigits(dateFormat(lang, "month").format(ms)).replace(BIDI_MARKS, "");
}

/**
 * The month of `iso` (`YYYY-MM-DD`) with the full month name and year, for a sentence (the Survey
 * Marker's survey month, user decision 2026-12-08): "November 2026" (en), "Kasım 2026" (tr),
 * "نوفمبر 2026" (ar), "ноябрь 2026 г." (ru). Read and formatted in UTC like `formatRateDate`, with
 * the same input checks.
 */
export function formatLongMonth(iso: string, lang: LocaleCode): string {
  assertLang(lang);
  const ms = isoDateMs(iso);
  return latinDigits(dateFormat(lang, "longMonth").format(ms)).replace(BIDI_MARKS, "");
}

/** Why an input could not be read as an amount. */
export type ParseFailure =
  | "empty"
  | "invalid-character"
  | "negative"
  | "multiple-decimal-separators"
  | "misplaced-grouping"
  | "too-many-digits";

export type ParseResult = { readonly ok: true; readonly value: number } | { readonly ok: false; readonly reason: ParseFailure };

/** The most significant digits an amount may have, integer and fraction together (leading zeros don't count). */
export const MAX_AMOUNT_DIGITS = 12;

/** A leading minus or dash (hyphen-minus, U+2212, U+2010–2015, small and full-width hyphen-minus). */
const LEADING_MINUS = /^[-\u2212\u2010-\u2015\uFE63\uFF0D]/;
/** Whitespace (incl. NBSP, thin and narrow no-break spaces) and currency symbols at either end. */
const EDGES = /^[\s\p{Sc}]+|[\s\p{Sc}]+$/gu;

/**
 * Reads a typed or pasted amount the way a visitor of `lang` means it.
 *
 * - tr: `,` decimal, `.` grouping ("2.500" is 2500).
 * - en: `.` decimal, `,` grouping ("2.500" is 2.5).
 * - ru: spaces (incl. NBSP, thin and narrow no-break space) group; `,` decimal, or `.` when there is no comma.
 * - ar: `.` or `٫` decimal; `,` or `٬` grouping.
 *
 * Eastern Arabic and Persian digits are normalised and invisible direction marks removed.
 * Whitespace and currency symbols are stripped only at the start and end; inside the number they
 * are invalid (except Russian space grouping). Grouping separators must sit between groups of three
 * digits in the integer part, so a visitor using the other convention ("2.5" on a Turkish page)
 * gets an invalid result rather than a number ten or a thousand times off. Never throws for any
 * input string (only for an unknown `lang`).
 */
export function parseAmount(input: string, lang: LocaleCode): ParseResult {
  assertLang(lang);
  if (typeof input !== "string") return { ok: false, reason: "invalid-character" };
  let s = latinDigits(input).replace(BIDI_MARKS, "").replace(EDGES, "");
  if (s === "") return { ok: false, reason: "empty" };
  if (LEADING_MINUS.test(s)) return { ok: false, reason: "negative" };
  if (lang === "ar") s = s.replace(/\u066B/g, ".").replace(/\u066C/g, ",");

  let decimal: string;
  let group: string;
  if (lang === "ru") {
    // Every space-type character is a grouping space.
    s = s.replace(/\s/g, " ");
    if (!/^[0-9., ]+$/.test(s)) return { ok: false, reason: "invalid-character" };
    [decimal, group] = [s.includes(",") ? "," : ".", " "];
  } else {
    if (!/^[0-9.,]+$/.test(s)) return { ok: false, reason: "invalid-character" };
    [decimal, group] = lang === "tr" ? [",", "."] : [".", ","];
  }

  const pieces = s.split(decimal);
  if (pieces.length > 2) return { ok: false, reason: "multiple-decimal-separators" };
  const [intPart = "", fracPart = ""] = pieces;
  // The fraction holds digits only: grouping there is misplaced; any other separator is a second
  // decimal separator (ru: "." after a ",").
  if (!/^\d*$/.test(fracPart)) {
    return { ok: false, reason: fracPart.includes(group) ? "misplaced-grouping" : "multiple-decimal-separators" };
  }
  let intDigits = intPart;
  if (intPart.includes(group)) {
    const groups = intPart.split(group);
    const [first = "", ...rest] = groups;
    if (!/^\d{1,3}$/.test(first) || !rest.every((g) => /^\d{3}$/.test(g))) {
      return { ok: false, reason: /[.,]/.test(intPart.replaceAll(group, "")) ? "multiple-decimal-separators" : "misplaced-grouping" };
    }
    intDigits = groups.join("");
  }
  if (!/^\d*$/.test(intDigits)) return { ok: false, reason: "multiple-decimal-separators" };

  if (intDigits.length + fracPart.length === 0) return { ok: false, reason: "empty" };
  if (intDigits.replace(/^0+/, "").length + fracPart.length > MAX_AMOUNT_DIGITS) {
    return { ok: false, reason: "too-many-digits" };
  }
  return { ok: true, value: Number(`${intDigits || "0"}.${fracPart || "0"}`) };
}
