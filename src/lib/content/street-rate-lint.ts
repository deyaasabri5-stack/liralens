/**
 * The street-rate lint (Story 6.8): Lira Lens never shows a street, parallel or black-market figure
 * for a currency the registry marks `streetFigures: "never"` (src/lib/currencies.ts). A sentence is a
 * hit when it has all three of:
 *   (a) a digit (any `\p{Nd}`),
 *   (b) a restricted-currency reference: its ISO code as a whole word, any of its names in
 *       src/i18n/currency-names.json (every field) or a registry `streetAliases` entry, matched case-insensitively with Turkish casing
 *       (İ/I, ı/i fold together) at a word start, so suffixed forms ("Suriye lirasının") match,
 *   (c) a street term from the union of the TR, EN, AR, RU and Persian lists (one union for every language, D2).
 * Story 7.8: folding also applies the Arabic normalisation of the editorial lint (harakat, tatweel,
 * أ/إ/آ, ى/ی → ي, ک → ك) and reads ё as е. Each word of a multi-word term or name matches as a
 * word-start prefix (so "черн рын" matches «чёрного рынка»), and an Arabic word may carry ال or a
 * one-letter proclitic (so "ليرة سورية" matches «الليرة السورية»). The AR/RU/FA terms are agent
 * drafts pending review (docs/language-review.md).
 * Link targets and bare URLs are stripped first (`stripLinkTargets`), so a source id or URL never
 * counts. Pure apart from reading the names table; run by scripts/check-learn.ts, check-events.ts and
 * check-upcoming.ts on every title, description and body, published or not.
 */
import { readFileSync } from "node:fs";
import { streetRestrictedCurrencies } from "../currencies.ts";
import { ARABIC_PREFIX, foldArabic, lower, stripLinkTargets } from "./editorial-lint.ts";

/** Street, parallel and black-market terms, matched at a word start (stems: "streets" matches). */
export const STREET_TERMS: Readonly<Record<"en" | "tr" | "ar" | "ru" | "fa", readonly string[]>> = {
  en: ["street", "parallel", "black market", "black-market", "unofficial", "informal", "free market", "free-market", "open market", "open-market"],
  tr: ["sokak", "paralel", "karaborsa", "kayıt dışı", "serbest piyasa", "serbest kur", "açık piyasa"],
  // Agent drafts (Story 7.8), pending review. RU entries are stems: "черн рын" is черный/чёрного рынок/рынка/рынке.
  ar: ["السوق السوداء", "السوق الموازية", "سعر موازي", "موازي", "غير رسمي", "الصرافة"],
  ru: ["черн рын", "параллельн курс", "уличн курс", "неофициальн курс"],
  fa: ["بازار آزاد", "بازار سیاه", "دلار آزاد"],
};

export interface StreetRateHit {
  /** 1-based line in the file (the sentence's first line, plus `lineOffset`). */
  readonly line: number;
  /** The sentence, whitespace collapsed, link targets stripped. */
  readonly sentence: string;
}

/**
 * Case folding for matching only: Turkish lower case, then dotless ı as i, the Arabic normalisation
 * (`foldArabic`) and ё as е.
 */
const fold = (text: string): string => foldArabic(lower(text, "tr").replace(/ı/g, "i")).replace(/ё/g, "е");

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ARABIC_LETTER = /^\p{Script=Arabic}/u;
/** Arabic- or Cyrillic-script words match as word-start prefixes inside a multi-word term (Story 7.8). */
const PREFIX_SCRIPT = /^[\p{Script=Arabic}\p{Script=Cyrillic}]/u;

/**
 * The street-match regex (Story 7.8): any of the folded `terms` at a word start, spaces matching any
 * whitespace. Inside a multi-word term an Arabic- or Cyrillic-script word matches as a word-start
 * prefix (so "черн рын" matches «чёрного рынка»); Latin-script words keep the exact join of
 * `termsRegex`, so the EN/TR matching is unchanged. An Arabic-script word may carry a one-letter
 * proclitic or ال (`ARABIC_PREFIX`); its own leading ال is dropped so the bare form matches too.
 * Used only here: the editorial lints keep `termsRegex`.
 */
function streetRegex(terms: readonly string[]): RegExp {
  const alts = terms.map((t) => {
    const words = t.split(/\s+/);
    return words
      .map((w, i) => {
        let re = escape(w);
        if (ARABIC_LETTER.test(w)) re = `${ARABIC_PREFIX}${escape(w.startsWith("ال") && w.length > 3 ? w.slice(2) : w)}`;
        const last = i === words.length - 1;
        return last ? re : `${re}${PREFIX_SCRIPT.test(w) ? "[\\p{L}\\p{M}\\p{N}]*" : ""}\\s+`;
      })
      .join("");
  });
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts.join("|")})`, "gu");
}

const NAMES = JSON.parse(readFileSync(new URL("../../i18n/currency-names.json", import.meta.url), "utf8")) as Readonly<
  Record<string, Readonly<Record<string, string>> | undefined>
>;

const RESTRICTED = streetRestrictedCurrencies();
// An empty alternation would match every sentence; the registry must flag at least one currency.
if (RESTRICTED.length === 0) throw new Error('street-rate lint: no currency has streetFigures: "never" in src/lib/currencies.ts');

/** Every way of naming a restricted currency: each distinct name in the table, then its street aliases. */
function restrictedReferences(): string[] {
  const refs = new Set<string>();
  for (const { code, streetAliases = [] } of RESTRICTED) {
    const names = NAMES[code];
    if (names === undefined) throw new Error(`No names for currency ${code} in src/i18n/currency-names.json`);
    for (const name of [...Object.values(names), ...streetAliases]) if (name.trim() !== "") refs.add(fold(name.trim()));
  }
  return [...refs];
}

const CODES = RESTRICTED.map((c) => fold(c.code));
/** An ISO code as a whole word. */
const CODE_RE = new RegExp(`(?<![\\p{L}\\p{N}])(?:${CODES.join("|")})(?![\\p{L}\\p{N}])`, "u");
const NAME_RE = streetRegex(restrictedReferences());
const STREET_RE = streetRegex(Object.values(STREET_TERMS).flat().map(fold));
const DIGIT = /\p{Nd}/u;
/** A sentence end: `.`, `?`, `!`, `…` or Arabic `؟`, followed by whitespace or the end of the line. */
const TERMINATORS = new Set([".", "?", "!", "…", "؟"]);

/** True when a sentence mentions a restricted currency, a street term and a figure. */
function isHit(sentence: string): boolean {
  if (!DIGIT.test(sentence)) return false;
  const folded = fold(sentence);
  // `search` ignores the global flag's lastIndex.
  if (!CODE_RE.test(folded) && folded.search(NAME_RE) < 0) return false;
  return folded.search(STREET_RE) >= 0;
}

/**
 * Splits `text` into sentences with their first line: a sentence ends at `.?!…؟` followed by
 * whitespace or a line end (so `3.5` does not split), and at a blank line. Link targets are stripped
 * line by line, so line numbers stay those of the file.
 */
export function sentences(text: string): { line: number; sentence: string }[] {
  const out: { line: number; sentence: string }[] = [];
  let current = "";
  let start = 0;
  const flush = (): void => {
    const sentence = current.replace(/\s+/g, " ").trim();
    if (sentence !== "") out.push({ line: start, sentence });
    current = "";
  };
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = stripLinkTargets(raw);
    if (line.trim() === "") {
      flush();
      return;
    }
    for (let j = 0; j < line.length; j++) {
      const ch = line[j] ?? "";
      if (current.trim() === "" && ch.trim() !== "") start = i + 1;
      current += ch;
      const next = line[j + 1];
      if (TERMINATORS.has(ch) && (next === undefined || /\s/.test(next))) flush();
    }
    current += " ";
  });
  flush();
  return out;
}

/**
 * Every sentence of `text` that gives a street-rate figure for a restricted currency.
 * `lineOffset` is the number of file lines before `text`, so `line` is a file line.
 */
export function lintStreetRates(text: string, lineOffset = 0): StreetRateHit[] {
  return sentences(text)
    .filter((s) => isHit(s.sentence))
    .map((s) => ({ line: s.line + lineOffset, sentence: s.sentence }));
}

/** The error line the check scripts print for a hit in `path` (`{id}/{file}`). */
export function streetRateError(path: string, hit: StreetRateHit): string {
  return `${path}:${hit.line}: street-rate figure for a restricted currency: "${hit.sentence}"`;
}

/**
 * The 1-based file line of the frontmatter field `key` (`key:` at the start of a line inside the
 * leading `---` block), or 1 when it is not found. Used so a title or description hit names its own line.
 */
export function frontmatterFieldLine(raw: string, key: string): number {
  const lines = raw.split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (/^---[ \t]*$/.test(line)) break;
    if (line.startsWith(`${key}:`)) return i + 1;
  }
  return 1;
}

/** Lints one value (a frontmatter field, a note, a meta string) as a single line of text at file line `line`. */
function lintValue(path: string, value: string, line: number): string[] {
  return lintStreetRates(value.replace(/\r?\n/g, " "), line - 1).map((hit) => streetRateError(path, hit));
}

/**
 * Lints a `meta.yaml`'s rendered strings (Story 6.8): each source's `title` and `outlet`. A hit names
 * the first file line that holds the string, or line 1 when YAML wrapped or escaped it.
 */
export function lintStreetRateMeta(
  path: string,
  raw: string,
  sources: readonly { readonly title?: unknown; readonly outlet?: unknown }[],
): string[] {
  const lines = raw.split(/\r?\n/);
  const errors: string[] = [];
  for (const source of sources) {
    for (const value of [source.title, source.outlet]) {
      if (typeof value !== "string" || value.trim() === "") continue;
      const at = lines.findIndex((l) => l.includes(value));
      errors.push(...lintValue(path, value, at < 0 ? 1 : at + 1));
    }
  }
  return errors;
}

/** The `sources` array of a parsed meta.yaml, whatever its validity (for {@link lintStreetRateMeta}). */
export function sourcesOf(parsed: unknown): { title?: unknown; outlet?: unknown }[] {
  const sources = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>).sources : undefined;
  return Array.isArray(sources) ? sources.filter((s): s is Record<string, unknown> => typeof s === "object" && s !== null) : [];
}

/** The correction notes (`corrections[].note`) of a parsed frontmatter, whatever its validity. */
export function notesOf(parsed: unknown): string[] {
  const corrections = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>).corrections : undefined;
  if (!Array.isArray(corrections)) return [];
  return corrections.flatMap((c) => {
    const note = typeof c === "object" && c !== null ? (c as Record<string, unknown>).note : undefined;
    return typeof note === "string" ? [note] : [];
  });
}

/**
 * Lints a `{lang}.md` file's frontmatter fields (`fields`: key → parsed value), its correction
 * `notes` and its body. Each field reports its own line, notes the `corrections` line; the body's lines are offset by the frontmatter. Returns the error lines.
 */
export function lintStreetRateFile(
  path: string,
  raw: string,
  body: string,
  fields: Readonly<Record<string, string | undefined>>,
  notes: readonly string[] = [],
): string[] {
  const errors: string[] = [];
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    // A field's value is one sentence group on its line, however YAML wraps it.
    errors.push(...lintValue(path, value, frontmatterFieldLine(raw, key)));
  }
  // Correction notes (rendered in "Corrected on…") report the `corrections` field line.
  for (const note of notes) errors.push(...lintValue(path, note, frontmatterFieldLine(raw, "corrections")));
  const bodyOffset = raw.slice(0, raw.length - body.length).split(/\r?\n/).length - 1;
  for (const hit of lintStreetRates(body, bodyOffset)) errors.push(streetRateError(path, hit));
  return errors;
}
