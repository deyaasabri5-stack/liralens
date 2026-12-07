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
  // Agent draft (Story 7.8), pending review. Matched after harakat/tatweel stripping and alef/yeh
  // unification (`lower`), also after a one-letter proclitic (و ف ب ل ك) or ال.
  ar: [
    "انهيار", "انهار", "ينهار", "تنهار",
    "انفجار", "انفجر", "ينفجر", "تنفجر",
    "صاروخي", "حلقت", "تحليق",
    "تهاوى", "تهاوت", "يتهاوى", "تتهاوى",
    "سقوط حر", "السقوط الحر", "جنوني",
  ],
  // Agent draft (Story 7.8), pending review. Stems, so case and aspect forms match (ё is read as е).
  ru: [
    "обвал", "рухн", "обруш", "крах", "взлет", "взлёт", "взмы", "взрыв", "взорва", "подскоч",
    "свободное падение", "свободного падения", "свободном падении", "свободным падением",
  ],
};

/** Arabic imperfect verbs: rise, fall, reach, retreat, drop, weaken, strengthen, exceed, improve. */
const AR_IMPERFECT = [
  "يرتفع", "ترتفع", "ينخفض", "تنخفض", "يصل", "تصل", "يتراجع", "تتراجع",
  "يهبط", "تهبط", "يضعف", "تضعف", "يقوى", "تقوى", "يتجاوز", "تتجاوز", "يتحسن", "تتحسن",
];

/** Arabic future forms of {@link AR_IMPERFECT}: the س prefix and the analytic سوف. */
const AR_FUTURE = [...AR_IMPERFECT.map((v) => `س${v}`), ...AR_IMPERFECT.map((v) => `سوف ${v}`)];

/** Russian future (perfective) forms of rise, fall, reach, weaken, strengthen, get dearer or cheaper. */
const RU_FUTURE = [
  "вырастет", "вырастут", "упадет", "упадут", "достигнет", "поднимется", "поднимутся", "снизится", "снизятся",
  "понизится", "повысится", "повысятся", "ослабнет", "ослабнут", "укрепится", "укрепятся",
  "подорожает", "подорожают", "подешевеет", "подешевеют", "опустится",
  // The compound future (будет + imperfective infinitive), plural будут too.
  ...["будет", "будут"].flatMap((aux) =>
    ["расти", "падать", "снижаться", "дорожать", "дешеветь", "укрепляться", "слабеть", "ослабевать", "повышаться"].map((v) => `${aux} ${v}`),
  ),
];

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
  // Agent draft (Story 7.8), pending review: future forms (the س prefix) and "expected to" + a verb.
  ar: [
    ...AR_FUTURE,
    ...["من المتوقع أن", "يتوقع أن", "يُتوقع أن"].flatMap((lead) =>
      ["يرتفع", "ترتفع", "ينخفض", "تنخفض", "يصل", "تصل", "يتراجع", "تتراجع"].map((verb) => `${lead} ${verb}`),
    ),
  ],
  // Agent draft (Story 7.8), pending review: future perfective forms and "expected" + a direction.
  ru: [
    ...RU_FUTURE,
    "ожидается рост", "ожидается снижение", "ожидается падение", "ожидается укрепление", "ожидается ослабление",
  ],
};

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

/**
 * The no-prediction lint for Upcoming Event notes and the What's Ahead UI strings (Story 4.2).
 * Expectation phrases, matched case-insensitively at a word start: future-tense forecasts and the
 * words that announce an expected direction or level. EN "forecast" and "predict" are stems
 * ("forecasts", "predicted"). The nouns "expectations", "surprise" and TR "beklenti" stay allowed: a
 * note may say how past outcomes compared with expectations. The AR and RU lists (Story 7.8) are
 * agent drafts pending review; a language without a list fails once published (see
 * {@link hasUpcomingWordList}).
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
  // Agent draft (Story 7.8), pending review.
  // The nouns توقعات/توقع stay allowed, as EN "expectations" and TR "beklenti" do: a note may compare
  // a past outcome with expectations («أقل من توقعات السوق»). Note: يُتوقع is matched without its
  // harakat, so it also covers the unvowelled يتوقع.
  ar: [...AR_FUTURE, "من المتوقع أن", "يتوقع أن", "يُتوقع", "مرجح", "من المرجح"],
  // Agent draft (Story 7.8), pending review. Stems: прогноз also matches прогнозы, прогнозирует.
  ru: [...RU_FUTURE, "ожидается", "ожидают", "ожидаем", "вероятно", "скорее всего", "прогноз", "должен вырасти", "должен упасть"],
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
    const re = termsRegex(terms.map((t) => lower(t, lang)), lang);
    for (const m of lower(prose, lang).matchAll(re)) {
      if (!predicted.has(m[0])) hits.push({ rule: "expectation phrase", match: m[0] });
    }
  }
  for (const m of prose.matchAll(RATE_LEVEL)) hits.push({ rule: "rate-level number", match: m[0] });
  return hits;
}
