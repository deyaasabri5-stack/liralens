/**
 * The editorial lint for Event texts (Story 2.4): no images, no quotes beyond one line, no
 * exclamation marks, no hype words and no predictions. The word lists are data, per language.
 * Pure; run by scripts/check-events.ts on each `{lang}.md` title and raw Markdown body.
 */

/**
 * Hype words, matched case-insensitively at a word start. EN entries are stems, so inflections
 * match too; TR entries are explicit forms (past, present continuous, reported past, noun).
 */
export const HYPE_WORDS: Readonly<Record<string, readonly string[]>> = {
  en: ["crash", "explod", "skyrocket", "plung", "soar", "tumbl", "collaps", "freefall", "free-fall", "meltdown", "rocket"],
  tr: [
    "çöktü", "çöküyor", "çökmüş", "çöküş",
    "patladı", "patlıyor", "patlamış",
    "çakıldı", "çakılıyor", "çakılmış",
    "fırladı", "fırlıyor", "fırlamış",
    "eridi", "eriyor", "erimiş",
    "uçtu", "uçuyor", "uçmuş",
    "dibe vurdu", "tavan yaptı", "rekor kırdı",
  ],
};

/** Prediction phrases, matched case-insensitively at a word start. */
export const PREDICTION_PHRASES: Readonly<Record<string, readonly string[]>> = {
  en: [
    "will rise", "will fall", "will reach", "will weaken", "will strengthen",
    "expected to reach", "expected to rise", "expected to fall",
    "is set to rise", "is set to fall", "is likely to rise", "is likely to fall",
  ],
  tr: [
    "yükselecek", "düşecek", "değer kaybedecek", "değer kazanacak",
    "ulaşması bekleniyor", "yükselmesi bekleniyor", "düşmesi bekleniyor",
  ],
};

export interface LintHit {
  /** The rule broken, e.g. `hype word`. */
  readonly rule: string;
  /** The text that broke it. */
  readonly match: string;
}

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A regex matching any of `terms` at a word start; spaces in a term match any whitespace. */
function termsRegex(terms: readonly string[]): RegExp {
  const alts = terms.map((t) => t.split(/\s+/).map(escape).join("\\s+"));
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts.join("|")})`, "gu");
}

/** NFC-normalises and lower-cases with the language's casing rules (Turkish İ/I), used only for matching. */
const lower = (text: string, lang: string): string => {
  const nfc = text.normalize("NFC");
  return lang === "tr" ? nfc.toLocaleLowerCase("tr") : nfc.toLowerCase();
};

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
    if (!terms || terms.length === 0) continue;
    const re = termsRegex(terms.map((t) => lower(t, lang)));
    for (const m of lowered.matchAll(re)) hits.push({ rule, match: m[0] });
  }
  return hits;
}
