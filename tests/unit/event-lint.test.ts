import { describe, expect, it } from "vitest";
import { LOCALES } from "../../src/i18n/locales";
import { EXPECTATION_PHRASES, HYPE_WORDS, PREDICTION_PHRASES, lintEventText, lower } from "../../src/lib/content/editorial-lint";

// Editorial lint for Event texts (Story 2.4).

const rules = (text: string, lang: string) => lintEventText(text, lang).map((h) => h.rule);

describe("lintEventText()", () => {
  it("passes calm, neutral text and a one-line quote", () => {
    expect(lintEventText("The lira fell 3% against the dollar ([x](#src-a)).\n\n> One line.\n", "en")).toEqual([]);
    expect(lintEventText("Lira dolar karşısında değer kaybetti.", "tr")).toEqual([]);
  });

  it.each<[string, string, string, RegExp]>([
    ["![", "See ![a](https://x.org/a.png)", "en", /image \(Markdown/],
    ["<img", 'See <IMG src="a.png">', "en", /HTML <img/],
    ["<blockquote", "<blockquote>x</blockquote>", "en", /blockquote/],
    ["2-line > quote", "> one\n> two", "en", /2 or more lines/],
    ["!", "It moved!", "en", /exclamation/],
    ["soared", "The lira Soared.", "en", /hype/],
    ["free-fall", "a free-fall", "en", /hype/],
    ["rocketed", "rates rocketed", "en", /hype/],
    ["çöktü", "Lira ÇÖKTÜ.", "tr", /hype/],
    ["dibe vurdu", "Lira dibe  vurdu.", "tr", /hype/],
    ...["çöküyor", "çökmüş", "patlıyor", "patlamış", "çakılıyor", "çakılmış", "fırlıyor", "fırlamış", "eriyor", "erimiş", "uçuyor", "uçmuş"].map(
      (w): [string, string, string, RegExp] => [w, `Lira ${w}.`, "tr", /hype/],
    ),
    ["çöktü in NFD", "Lira çöktü.".normalize("NFD"), "tr", /hype/],
    ["will rise", "It Will rise.", "en", /prediction/],
    ["expected to reach", "is expected to reach 40", "en", /prediction/],
    ["yükselecek", "Kur yükselecek.", "tr", /prediction/],
    ["ulaşması bekleniyor", "40'a ulaşması bekleniyor", "tr", /prediction/],
  ])("fails %s", (_name, text, lang, rule) => {
    expect(rules(text, lang).join(" | ")).toMatch(rule);
  });

  it("reports an image once, not also as an exclamation mark, and ignores <!-- comments", () => {
    expect(rules("See ![a](https://x.org/a.png)", "en")).toEqual(["image (Markdown ![)"]);
    expect(lintEventText("<!-- note -->", "en")).toEqual([]);
  });

  it("matches only at a word start, and only the file's language", () => {
    expect(lintEventText("a microcrash", "en")).toEqual([]);
    expect(lintEventText("The lira soared.", "tr")).toEqual([]);
    expect(lintEventText("Lira çöktü.", "en")).toEqual([]);
  });

  it("uses Turkish casing for TR (İ/I)", () => {
    expect(rules("REKOR KIRDI", "tr")).toContain("hype word");
  });

  // Story 7.8: the AR and RU lists (agent drafts, pending review) and their matching rules.
  it.each<[string, string, string, RegExp]>([
    ["سيرتفع", "سيرتفع الدولار", "ar", /prediction/],
    ["ستنخفض", "ستنخفض الليرة", "ar", /prediction/],
    ["سيصل", "سيصل السعر إلى 40", "ar", /prediction/],
    ["من المتوقع أن يصل", "من المتوقع أن يصل السعر إلى 40", "ar", /prediction/],
    ["انهيار", "انهيار الليرة", "ar", /hype/],
    ["الانهيار (with ال)", "بعد الانهيار", "ar", /hype/],
    ["وانهارت (proclitic)", "وانهارت الليرة", "ar", /hype/],
    ["سَيَرْتَفِعُ (harakat)", "سَيَرْتَفِعُ الدولار", "ar", /prediction/],
    ["سـيـرتفع (tatweel)", "سـيـرتفع الدولار", "ar", /prediction/],
    ["تهاوى (ى)", "تهاوى سعر الليرة", "ar", /hype/],
    ["вырастет", "курс вырастет", "ru", /prediction/],
    ["упадёт (ё)", "Курс упадёт.", "ru", /prediction/],
    ["достигнет", "Курс достигнет 40.", "ru", /prediction/],
    ["обвал", "обвал рубля", "ru", /hype/],
    ["рухнула", "Лира рухнула.", "ru", /hype/],
    ["взлетел", "Курс ВЗЛЕТЕЛ.", "ru", /hype/],
    ["взлёт (ё)", "резкий взлёт курса", "ru", /hype/],
    ["свободное падение", "лира в свободном падении", "ru", /hype/],
    ["سوف يرتفع (analytic future)", "سوف يرتفع الدولار", "ar", /prediction/],
    ["سوف تنخفض", "سوف تنخفض الليرة", "ar", /prediction/],
    ["سيتحسن", "سيتحسن سعر الصرف", "ar", /prediction/],
    ["будет расти", "Курс будет расти.", "ru", /prediction/],
    ["будут дешеветь", "Цены будут дешеветь.", "ru", /prediction/],
    ["будет укрепляться", "Лира будет укрепляться.", "ru", /prediction/],
    ["подорожают", "Товары подорожают.", "ru", /prediction/],
    ["ослабнут", "Валюты ослабнут.", "ru", /prediction/],
    ["снизятся", "Ставки снизятся.", "ru", /prediction/],
  ])("fails %s", (_name, text, lang, rule) => {
    expect(rules(text, lang).join(" | ")).toMatch(rule);
  });

  it("passes neutral AR and RU text", () => {
    expect(lintEventText("ارتفع الدولار بنسبة 2.1٪", "ar")).toEqual([]);
    expect(lintEventText("انخفضت الليرة بعد قرار الفائدة ([TCMB](#src-a)).", "ar")).toEqual([]);
    expect(lintEventText("курс вырос на 2,1 %", "ru")).toEqual([]);
    expect(lintEventText("Лира ослабла после решения по ставке ([TCMB](#src-a)).", "ru")).toEqual([]);
    // Past forms stay allowed: the future lists hold future forms only.
    expect(lintEventText("Доллар подорожал на 2,1 %, а лира подешевела.", "ru")).toEqual([]);
    expect(lintEventText("Курс рос, ставки снизились, лира ослабла.", "ru")).toEqual([]);
    expect(lintEventText("تحسن سعر الصرف وتراجعت الليرة.", "ar")).toEqual([]);
  });

  it("normalises Arabic and Russian for matching only", () => {
    expect(lower("سَيَرْتَفِعُ أإآ ى ی ک ـ", "ar")).toBe("سيرتفع ااا ي ي ك ");
    expect(lower("Ёлка", "ru")).toBe("елка");
    expect(lower("İSTANBUL", "en")).not.toBe(lower("İSTANBUL", "tr"));
  });

  it("has all three word lists for every LOCALES language", () => {
    for (const { code } of LOCALES) {
      for (const list of [HYPE_WORDS, PREDICTION_PHRASES, EXPECTATION_PHRASES]) expect(list[code]?.length, code).toBeGreaterThan(0);
    }
  });

  it("fails a LOCALES language whose list is missing instead of skipping it", () => {
    const lists = HYPE_WORDS as Record<string, readonly string[] | undefined>;
    const saved = lists.ru;
    delete lists.ru;
    try {
      expect(lintEventText("Курс изменился.", "ru")).toEqual([{ rule: "no word list", match: "hype word (ru)" }]);
    } finally {
      lists.ru = saved;
    }
  });

  it("reports no hit for a language outside LOCALES (no list to apply)", () => {
    expect(lintEventText("anything", "de")).toEqual([]);
  });
});
