/**
 * The editorial lint for Event texts (Story 2.4): no images, no quotes beyond one line, no
 * exclamation marks, no hype words and no predictions. The word lists are data, per language.
 * Pure; run by scripts/check-events.ts on each `{lang}.md` title and raw Markdown body.
 *
 * Story 7.8: every language in LOCALES has a list. The AR and RU lists are agent drafts, logged under
 * "Pending review" in docs/language-review.md (a separate Claude Language-Review pass and a native
 * speaker check them later); they are active anyway, since linting with a draft list is stricter
 * than linting with none. A LOCALES language without a list gets a "no word list" hit.
 */
import { LOCALES } from "../../i18n/locales.ts";
import { EXPECTATION_PHRASES, HYPE_WORDS, PREDICTION_PHRASES } from "./word-lists.ts";

/**
 * The word lists (Story 8.9, D1) live in word-lists.ts (`EDITORIAL_WORDS`); these are its derived
 * per-kind views, kept under their old names so callers and tests stay valid. The lints below read
 * only these views.
 */
export { EDITORIAL_WORDS, EXPECTATION_PHRASES, HYPE_WORDS, PREDICTION_PHRASES } from "./word-lists.ts";

export interface LintHit {
  /** The rule broken, e.g. `hype word`. */
  readonly rule: string;
  /** The text that broke it. */
  readonly match: string;
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * What may come before an Arabic word: a one-letter proclitic (و ف ب ل ك), the article ال (also
 * after a proclitic) or لل (ل + ال). Used for matching only.
 */
export const ARABIC_PREFIX = "(?:[وفبلك]?ال|لل|[وفبلك])?";

/**
 * A regex matching any of `terms` at a word start; spaces in a term match any whitespace. With
 * `lang` "ar" (Story 7.8) a term may also follow a one-letter proclitic or ال ({@link ARABIC_PREFIX});
 * every other language keeps the plain word-start rule.
 */
export function termsRegex(terms: readonly string[], lang?: string): RegExp {
  const alts = terms.map((t) => t.split(/\s+/).map(escape).join("\\s+"));
  const prefix = lang === "ar" ? ARABIC_PREFIX : "";
  return new RegExp(`(?<![\\p{L}\\p{N}])${prefix}(?:${alts.join("|")})`, "gu");
}

/**
 * Arabic folding for matching only (Story 7.8): strips harakat (U+064B–U+0652, U+0670) and tatweel,
 * and unifies أ/إ/آ → ا, ى → ي, Persian ی → ي and ک → ك.
 */
export const foldArabic = (text: string): string =>
  text
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/[ىی]/g, "ي")
    .replace(/ک/g, "ك");

/**
 * NFC-normalises and lower-cases with the language's casing rules (Turkish İ/I), used only for
 * matching. Arabic is also folded ({@link foldArabic}) and Russian ё is read as е (Story 7.8).
 */
export const lower = (text: string, lang: string): string => {
  const nfc = text.normalize("NFC");
  if (lang === "tr") return nfc.toLocaleLowerCase("tr");
  if (lang === "ar") return foldArabic(nfc).toLowerCase();
  if (lang === "ru") return nfc.toLowerCase().replace(/ё/g, "е");
  return nfc.toLowerCase();
};

/** True when `lang` is a language of the locale table (LOCALES), so it must have word lists. */
const isLocale = (lang: string): boolean => LOCALES.some((l) => l.code === lang);

const STRUCTURAL: readonly { rule: string; pattern: RegExp }[] = [
  { rule: "image (Markdown ![)", pattern: /!\[/g },
  { rule: "image (HTML <img)", pattern: /<img\b/gi },
  { rule: "quote (HTML <blockquote)", pattern: /<blockquote\b/gi },
  // `![` and `<!--` are reported by their own rules (or are comments), not as exclamation marks.
  { rule: "exclamation mark", pattern: /(?<!<)!(?!\[)/g },
];

/** Every editorial rule `text` (a title or a raw Markdown body) breaks, for a file in `lang`. */
export function lintEventText(text: string, lang: string): LintHit[] {
  const hits: LintHit[] = [];
  for (const { rule, pattern } of STRUCTURAL) {
    for (const m of text.matchAll(pattern)) hits.push({ rule, match: m[0] });
  }
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    let j = i;
    while (j < lines.length && /^ {0,3}>/.test(lines[j] ?? "")) j++;
    if (j - i >= 2) {
      hits.push({ rule: "quote (Markdown blockquote of 2 or more lines)", match: (lines[i] ?? "").trim() });
      i = j;
    }
  }
  const lowered = lower(text, lang);
  const lists: [string, readonly string[] | undefined][] = [
    ["hype word", HYPE_WORDS[lang]],
    ["prediction", PREDICTION_PHRASES[lang]],
  ];
  for (const [rule, terms] of lists) {
    if (!terms || terms.length === 0) {
      // A LOCALES language without a list fails instead of being skipped (Story 7.8).
      if (isLocale(lang)) hits.push({ rule: "no word list", match: `${rule} (${lang})` });
      continue;
    }
    const re = termsRegex(terms.map((t) => lower(t, lang)), lang);
    for (const m of lowered.matchAll(re)) hits.push({ rule, match: m[0] });
  }
  return hits;
}

/*
 * The no-prediction lint for Upcoming Event notes and the What's Ahead UI strings (Story 4.2) adds
 * the expectation phrases (EXPECTATION_PHRASES, word-lists.ts); a language without a list fails once
 * published (see {@link hasUpcomingWordList}).
 */

/** True when `lang` has the word lists `lintUpcomingText` needs (hype words and expectation phrases). */
export function hasUpcomingWordList(lang: string): boolean {
  return Object.hasOwn(EXPECTATION_PHRASES, lang) && Object.hasOwn(HYPE_WORDS, lang);
}

/** A rate-style decimal ("34.82", "34,82"): a level the lira could be read as heading for. */
const RATE_LEVEL = /\d+[.,]\d+/g;

/**
 * Removes Markdown link targets (`[text](#src-x)` → `[text]`) and bare URLs, so a source id or a
 * URL (dots, digits) never counts as prose.
 */
export function stripLinkTargets(text: string): string {
  return text.replace(/\]\([^)]*\)/g, "]").replace(/<?https?:\/\/[^\s)>]*>?/g, "");
}

/**
 * Every rule `text` (a note title, a raw Markdown note body or a UI string) breaks, for `lang`:
 * the Event lint ({@link lintEventText}: images, quotes, `!`, hype words, predictions), plus
 * expectation phrases and rate-level numbers. Link targets are stripped before matching.
 * A language without an expectation list gets only the language-independent rules.
 */
export function lintUpcomingText(text: string, lang: string): LintHit[] {
  const prose = stripLinkTargets(text);
  const hits = lintEventText(prose, lang);
  const predicted = new Set(hits.filter((h) => h.rule === "prediction").map((h) => h.match));
  const terms = EXPECTATION_PHRASES[lang];
  if (terms && terms.length > 0) {
    const re = termsRegex(terms.map((t) => lower(t, lang)), lang);
    for (const m of lower(prose, lang).matchAll(re)) {
      if (!predicted.has(m[0])) hits.push({ rule: "expectation phrase", match: m[0] });
    }
  }
  for (const m of prose.matchAll(RATE_LEVEL)) hits.push({ rule: "rate-level number", match: m[0] });
  return hits;
}
