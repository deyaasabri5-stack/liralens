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
export function termsRegex(terms: readonly string[]): RegExp {
  const alts = terms.map((t) => t.split(/\s+/).map(escape).join("\\s+"));
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${alts.join("|")})`, "gu");
}

/** NFC-normalises and lower-cases with the language's casing rules (Turkish İ/I), used only for matching. */
export const lower = (text: string, lang: string): string => {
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

/**
 * The no-prediction lint for Upcoming Event notes and the What's Ahead UI strings (Story 4.2).
 * Expectation phrases, matched case-insensitively at a word start: future-tense forecasts and the
 * words that announce an expected direction or level. EN "forecast" and "predict" are stems
 * ("forecasts", "predicted"). The nouns "expectations", "surprise" and TR "beklenti" stay allowed: a
 * note may say how past outcomes compared with expectations. AR and RU lists come with Story 7.8;
 * until then a published AR or RU note fails (see {@link hasUpcomingWordList}).
 */
export const EXPECTATION_PHRASES: Readonly<Record<string, readonly string[]>> = {
  en: [
    "will rise", "will fall", "will weaken", "will strengthen", "will reach", "will drop", "will climb",
    "will increase", "will decrease", "will cut", "will hike", "will raise", "will lower",
    "will likely", "is going to", "set to rise", "set to fall",
    "expected to", "likely to", "poised to", "forecast", "predict",
  ],
  tr: [
    "yükselecek", "düşecek", "değer kaybedecek", "değer kazanacak", "artacak", "azalacak", "ulaşacak",
    "zayıflayacak", "güçlenecek", "gerileyecek",
    "bekleniyor", "beklenmektedir", "tahmin ediliyor", "tahmin edilmektedir", "öngörülüyor", "öngörülmektedir",
  ],
};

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
    const re = termsRegex(terms.map((t) => lower(t, lang)));
    for (const m of lower(prose, lang).matchAll(re)) {
      if (!predicted.has(m[0])) hits.push({ rule: "expectation phrase", match: m[0] });
    }
  }
  for (const m of prose.matchAll(RATE_LEVEL)) hits.push({ rule: "rate-level number", match: m[0] });
  return hits;
}
