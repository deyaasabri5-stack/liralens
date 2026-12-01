/**
 * View logic for the Sources & Method "How the numbers are calculated" section (Story 3.5, FR-28).
 * Pure: constants and registry entries in, display text out.
 *
 * The reviewed prose (src/content/fixed/sources-calculations/{lang}.md) holds no numbers: every
 * number is a `{name}` placeholder filled here from the code constants, through src/i18n/format.ts,
 * so a changed constant changes the page without editing any text. Two marker paragraphs,
 * `{pegTable}` and `{ecbTable}`, mark where the peg and ECB-backup tables go; the tables themselves
 * are built from src/lib/currencies.ts. Anything else in braces fails the build.
 */
import type { Locale } from "../../site.config";
import {
  AMOUNT_DECIMALS,
  RATE_DECIMALS,
  formatExactNumber,
  formatRateDate,
  formatTimeOfDay,
  formatWholeNumber,
  formatWholePercent,
} from "../i18n/format";
import { t } from "../i18n/t";
import { PUBLISH_CUTOFF, STALE_AFTER_MISSED_DAYS } from "./analytics/freshness";
import { LARGE_MOVE_PERCENTILE, MIN_CHANGES } from "./analytics/largeMoves";
import { CURRENCIES, launchCurrencies, type Currency } from "./currencies";
import { FIRST_DATE, VALUE_DECIMALS } from "./data/constants";

/** The two table markers, each a paragraph of its own in the prose. */
export const TABLE_MARKERS = ["pegTable", "ecbTable"] as const;
export type TableMarker = (typeof TABLE_MARKERS)[number];

/** Every placeholder the prose may use (besides the table markers). */
export const CALCULATION_PLACEHOLDERS = [
  "firstDate",
  "storedDecimals",
  "rateDecimals",
  "amountDecimals",
  "publishCutoff",
  "staleAfterMissedDays",
  "largeMovePercentile",
  "minChanges",
  "pegCaption",
  "noExplanation",
] as const;
export type CalculationPlaceholder = (typeof CALCULATION_PLACEHOLDERS)[number];

/** The texts that come from other reviewed sources, as plain text in the prose's language. */
export interface CalculationTexts {
  /** The `derived-peg` fixed text (the caption under a pegged Rate), as plain text. */
  readonly pegCaption: string;
}

/** The value of every placeholder in `lang` (the language the prose is shown in). */
export function calculationVars(lang: Locale, texts: CalculationTexts): Record<CalculationPlaceholder, string> {
  return {
    firstDate: formatRateDate(FIRST_DATE, lang),
    storedDecimals: formatWholeNumber(VALUE_DECIMALS, lang),
    rateDecimals: formatWholeNumber(RATE_DECIMALS, lang),
    amountDecimals: formatWholeNumber(AMOUNT_DECIMALS, lang),
    publishCutoff: formatTimeOfDay(PUBLISH_CUTOFF, lang),
    staleAfterMissedDays: formatWholeNumber(STALE_AFTER_MISSED_DAYS, lang),
    largeMovePercentile: formatWholePercent(LARGE_MOVE_PERCENTILE, lang),
    minChanges: formatWholeNumber(MIN_CHANGES, lang),
    pegCaption: texts.pegCaption,
    noExplanation: t(lang, "Chart.noExplanation"),
  };
}

const ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** `text` safe to put into HTML text or a quoted attribute. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c] as string);
}

/** One `{name}` placeholder. */
const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9]*)\}/g;

/** A piece of the section: prose HTML, or the place of one table. */
export type CalculationSegment = { readonly kind: "html"; readonly html: string } | { readonly kind: "table"; readonly table: TableMarker };

/**
 * The prose's rendered HTML with every placeholder filled (values HTML-escaped), split at the two
 * table marker paragraphs (`<p>{pegTable}</p>`, `<p>{ecbTable}</p>`). Empty prose pieces are
 * dropped. Throws, naming `name` (the text, e.g. "sources-calculations/en"), on an unknown
 * placeholder, a marker that is missing, repeated or not a paragraph of its own, or any `{` or `}`
 * left over.
 */
export function calculationSegments(html: string, vars: Readonly<Record<string, string>>, name: string): CalculationSegment[] {
  const filled = html.replace(PLACEHOLDER, (m, key: string) => {
    if ((TABLE_MARKERS as readonly string[]).includes(key)) return m;
    if (!Object.hasOwn(vars, key)) throw new Error(`${name}: unknown placeholder {${key}}`);
    return escapeHtml(vars[key] as string);
  });
  for (const marker of TABLE_MARKERS) {
    const own = filled.split(`<p>{${marker}}</p>`).length - 1;
    if (own === 0) throw new Error(`${name}: the table marker {${marker}} is missing (it must be a paragraph of its own)`);
    if (own > 1) throw new Error(`${name}: the table marker {${marker}} appears ${own} times`);
  }
  const marker = new RegExp(`<p>\\{(${TABLE_MARKERS.join("|")})\\}</p>`);
  const segments: CalculationSegment[] = [];
  let rest = filled;
  for (let m = marker.exec(rest); m !== null; m = marker.exec(rest)) {
    const before = rest.slice(0, m.index);
    if (before.trim() !== "") segments.push({ kind: "html", html: before });
    segments.push({ kind: "table", table: m[1] as TableMarker });
    rest = rest.slice(m.index + m[0].length);
  }
  if (rest.trim() !== "") segments.push({ kind: "html", html: rest });
  for (const s of segments) {
    if (s.kind === "html" && /[{}]/.test(s.html)) {
      const left = /\{[^}]*\}?|\}/.exec(s.html)?.[0] ?? "{";
      throw new Error(`${name}: "${left}" is left over after filling the placeholders`);
    }
  }
  return segments;
}

/** One row of the peg table. */
export interface PegRow {
  readonly code: string;
  /** e.g. "USD/TRY ÷ 0.709" (the number in the page language). */
  readonly formula: string;
  /** Units of the currency per 1 USD, with the registry's own decimals. */
  readonly value: string;
  /** ISO date the peg was checked, or `null` while it is not confirmed. */
  readonly verifiedOn: string | null;
  /** `verifiedOn` as text, or the "not confirmed yet" label. */
  readonly verifiedText: string;
}

/** The registry's base currency (TRY); throws when the registry has none. */
function baseCode(): string {
  const base = (CURRENCIES as readonly Currency[]).find((c) => c.kind === "base");
  if (!base) throw new Error("src/lib/currencies.ts has no base currency (kind: \"base\")");
  return base.code;
}

/** One row per Launch Currency with a peg, in display order. */
export function pegRows(lang: Locale): PegRow[] {
  return launchCurrencies().flatMap((c) => {
    const peg = c.peg;
    if (peg === null) return [];
    const value = formatExactNumber(peg.per, lang);
    const base = baseCode();
    return [
      {
        code: c.code,
        formula: `${peg.base}/${base} ÷ ${value}`,
        value,
        verifiedOn: peg.verifiedOn,
        verifiedText: peg.verifiedOn === null ? t(lang, "Sources.pegNotConfirmed") : formatRateDate(peg.verifiedOn, lang),
      },
    ];
  });
}

/** How a Launch Currency is filled on a missed TCMB day. */
export type EcbBackupKind = "direct" | "derived" | "derivedPeg" | "none";

/** One row of the ECB-backup table. */
export interface EcbRow {
  readonly code: string;
  readonly kind: EcbBackupKind;
  readonly text: string;
}

const ECB_LABELS = {
  direct: "Sources.ecbDirect",
  derived: "Sources.ecbDerived",
  derivedPeg: "Sources.ecbDerivedPeg",
  none: "Sources.ecbNone",
} as const;

/** The backup kind of `c`, from its `ecbFallback` and `peg`. */
export function ecbBackupKind(c: Pick<Currency, "ecbFallback" | "peg">): EcbBackupKind {
  if (c.ecbFallback === "derived") return c.peg === null ? "derived" : "derivedPeg";
  return c.ecbFallback;
}

/** One row per Launch Currency, in display order. */
export function ecbRows(lang: Locale): EcbRow[] {
  return launchCurrencies().map((c) => {
    const kind = ecbBackupKind(c);
    return { code: c.code, kind, text: t(lang, ECB_LABELS[kind]) };
  });
}
