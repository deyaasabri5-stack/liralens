/**
 * The editorial word lists, per language (Story 8.9, D1): the one place the hype words, prediction
 * phrases and expectation phrases live. Every lint reads them from here: `lintEventText` (hype +
 * prediction) and `lintUpcomingText` (+ expectation, Upcoming notes and the What's Ahead UI strings
 * only) in editorial-lint.ts, which keeps `HYPE_WORDS`, `PREDICTION_PHRASES` and
 * `EXPECTATION_PHRASES` as derived views of {@link EDITORIAL_WORDS} so older callers stay valid.
 * The SYP/IRR street-figure lint (street-rate-lint.ts) is separate and unchanged.
 *
 * Matching (editorial-lint.ts `termsRegex`): case-insensitive, at a word start, spaces match any
 * whitespace. EN entries are mostly stems, so inflections match too ("explod" → "explodes").
 *
 * Story 7.8: the AR and RU lists are agent drafts, logged under "Pending review" in
 * docs/language-review.md (a separate Claude Language-Review pass and a native speaker check them
 * later); they are active anyway, since linting with a draft list is stricter than linting with none.
 * Story 8.9 additions to AR and RU are drafts too, pending the same review. No Persian list: fa is not
 * a site locale.
 */

/** One language's lists. */
export interface EditorialWordList {
  /** Hype words: loaded, dramatic or value-judging words ("crash", "skyrockets", "good news"). */
  readonly hype: readonly string[];
  /** Prediction phrases: a forecast of a direction or level ("will rise", "expected to reach"). */
  readonly prediction: readonly string[];
  /**
   * Expectation phrases, Upcoming-only (Story 4.2): future-tense forecasts and the words that announce
   * an expected direction or level. EN "forecast" and "predict" are stems ("forecasts",
   * "predicted"). The nouns "expectations", "surprise" and TR "beklenti" stay allowed: a note may say
   * how past outcomes compared with expectations.
   */
  readonly expectation: readonly string[];
}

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

/** The editorial word lists for every site locale (en, tr, ar, ru). */
export const EDITORIAL_WORDS: Readonly<Record<string, EditorialWordList>> = {
  en: {
    hype: [
      "crash", "explod", "skyrocket", "plung", "soar", "tumbl", "collaps", "freefall", "free-fall", "meltdown", "rocket",
      // Story 8.9: value judgements about a move.
      "good news", "bad news",
    ],
    prediction: [
      "will rise", "will fall", "will reach", "will weaken", "will strengthen",
      "expected to reach", "expected to rise", "expected to fall",
      "is set to rise", "is set to fall", "is likely to rise", "is likely to fall",
      // Story 8.9: the story examples.
      "will hit", "the dollar will",
    ],
    expectation: [
      "will rise", "will fall", "will weaken", "will strengthen", "will reach", "will drop", "will climb",
      "will increase", "will decrease", "will cut", "will hike", "will raise", "will lower",
      "will likely", "is going to", "set to rise", "set to fall",
      "expected to", "likely to", "poised to", "forecast", "predict",
    ],
  },
  tr: {
    // Explicit forms (past, present continuous, reported past, noun).
    hype: [
      "çöktü", "çöküyor", "çökmüş", "çöküş",
      "patladı", "patlıyor", "patlamış",
      "çakıldı", "çakılıyor", "çakılmış",
      "fırladı", "fırlıyor", "fırlamış",
      "eridi", "eriyor", "erimiş",
      "uçtu", "uçuyor", "uçmuş",
      "dibe vurdu", "tavan yaptı", "rekor kırdı",
      // Story 8.9: "good news" / "bad news".
      "iyi haber", "kötü haber",
    ],
    prediction: [
      "yükselecek", "düşecek", "değer kaybedecek", "değer kazanacak",
      "ulaşması bekleniyor", "yükselmesi bekleniyor", "düşmesi bekleniyor",
    ],
    expectation: [
      "yükselecek", "düşecek", "değer kaybedecek", "değer kazanacak", "artacak", "azalacak", "ulaşacak",
      "zayıflayacak", "güçlenecek", "gerileyecek",
      "bekleniyor", "beklenmektedir", "tahmin ediliyor", "tahmin edilmektedir", "öngörülüyor", "öngörülmektedir",
    ],
  },
  // Agent draft (Story 7.8), pending review. Matched after harakat/tatweel stripping and alef/yeh
  // unification (`lower`), also after a one-letter proclitic (و ف ب ل ك) or ال.
  ar: {
    hype: [
      "انهيار", "انهار", "ينهار", "تنهار",
      "انفجار", "انفجر", "ينفجر", "تنفجر",
      "صاروخي", "حلقت", "تحليق",
      "تهاوى", "تهاوت", "يتهاوى", "تتهاوى",
      "سقوط حر", "السقوط الحر", "جنوني",
      // Agent draft (Story 8.9), pending review: "good news" / "bad news".
      "خبر سار", "أخبار سارة", "خبر جيد", "أخبار جيدة", "خبر سيئ", "خبر سيء", "أخبار سيئة",
    ],
    // Future forms (the س prefix) and "expected to" + a verb ("expected to reach": … أن يصل/تصل).
    prediction: [
      ...AR_FUTURE,
      ...["من المتوقع أن", "يتوقع أن", "يُتوقع أن"].flatMap((lead) =>
        ["يرتفع", "ترتفع", "ينخفض", "تنخفض", "يصل", "تصل", "يتراجع", "تتراجع"].map((verb) => `${lead} ${verb}`),
      ),
    ],
    // The nouns توقعات/توقع stay allowed, as EN "expectations" and TR "beklenti" do: a note may compare
    // a past outcome with expectations («أقل من توقعات السوق»). Note: يُتوقع is matched without its
    // harakat, so it also covers the unvowelled يتوقع.
    expectation: [...AR_FUTURE, "من المتوقع أن", "يتوقع أن", "يُتوقع", "مرجح", "من المرجح"],
  },
  // Agent draft (Story 7.8), pending review. Stems, so case and aspect forms match (ё is read as е).
  ru: {
    hype: [
      "обвал", "рухн", "обруш", "крах", "взлет", "взлёт", "взмы", "взрыв", "взорва", "подскоч",
      "свободное падение", "свободного падения", "свободном падении", "свободным падением",
      // Agent draft (Story 8.9), pending review: "good news" / "bad news", every case of the adjective;
      // "новост" is a stem, so новость, новости, новостей, новостью … all match.
      ...["хорош", "плох"].flatMap((adj) =>
        ["ая", "ей", "ой", "ую", "ие", "их", "им", "ими"].map((end) => `${adj}${end} новост`),
      ),
    ],
    // Future perfective forms and "expected" + a direction or level.
    prediction: [
      ...RU_FUTURE,
      "ожидается рост", "ожидается снижение", "ожидается падение", "ожидается укрепление", "ожидается ослабление",
      // Agent draft (Story 8.9), pending review: "expected to reach".
      "ожидается достижение", "должен достичь", "должна достичь", "должно достичь",
    ],
    // Stems: прогноз also matches прогнозы, прогнозирует.
    expectation: [...RU_FUTURE, "ожидается", "ожидают", "ожидаем", "вероятно", "скорее всего", "прогноз", "должен вырасти", "должен упасть"],
  },
};

/** One list kind across languages, as a mutable-shape record (the derived views editorial-lint.ts exports). */
const view = (kind: keyof EditorialWordList): Record<string, readonly string[]> =>
  Object.fromEntries(Object.entries(EDITORIAL_WORDS).map(([lang, lists]) => [lang, lists[kind]]));

/** Hype words by language, derived from {@link EDITORIAL_WORDS}. */
export const HYPE_WORDS: Readonly<Record<string, readonly string[]>> = view("hype");
/** Prediction phrases by language, derived from {@link EDITORIAL_WORDS}. */
export const PREDICTION_PHRASES: Readonly<Record<string, readonly string[]>> = view("prediction");
/** Expectation phrases (Upcoming-only) by language, derived from {@link EDITORIAL_WORDS}. */
export const EXPECTATION_PHRASES: Readonly<Record<string, readonly string[]>> = view("expectation");
