import { describe, expect, it } from "vitest";
import ar from "../../src/i18n/ar.json";
import en from "../../src/i18n/en.json";
import ru from "../../src/i18n/ru.json";
import tr from "../../src/i18n/tr.json";
import { EXPECTATION_PHRASES, hasUpcomingWordList, lintEventText, lintUpcomingText } from "../../src/lib/content/editorial-lint";
import { countSentences, resolveUpcomingNote, upcomingNoteChecks, upcomingSourceErrors } from "../../src/lib/content/upcoming";

// Story 4.2: the no-prediction lint for Upcoming Event notes and the pure note rules and resolver.

const rules = (text: string, lang: string) => lintUpcomingText(text, lang).map((h) => `${h.rule}: ${h.match}`);

describe("lintUpcomingText()", () => {
  it("passes the allowed style in EN and TR", () => {
    expect(lintUpcomingText("Rate decisions that surprised markets have moved the lira sharply before.", "en")).toEqual([]);
    expect(lintUpcomingText("Piyasaları şaşırtan faiz kararları daha önce lirayı sert biçimde hareket ettirdi.", "tr")).toEqual([]);
  });

  it("keeps expectations, surprise and beklenti allowed", () => {
    expect(lintUpcomingText("The outcome compared with expectations was a surprise.", "en")).toEqual([]);
    expect(lintUpcomingText("Sonuç beklentilerden farklı geldi.", "tr")).toEqual([]);
  });

  it.each<[string, string, string]>([
    ["The lira will weaken.", "en", "prediction: will weaken"],
    ["The lira will rise.", "en", "prediction: will rise"],
    ["The lira will fall.", "en", "prediction: will fall"],
    ["The lira will strengthen.", "en", "prediction: will strengthen"],
    ["Rates are expected to change.", "en", "expectation phrase: expected to"],
    ["The bank is likely to act.", "en", "expectation phrase: likely to"],
    ["Analysts Forecast a move.", "en", "expectation phrase: forecast"],
    ["The forecasts differ.", "en", "expectation phrase: forecast"],
    ["Lira değer kaybedecek.", "tr", "prediction: değer kaybedecek"],
    ["Kur yükselecek.", "tr", "prediction: yükselecek"],
    ["Kur düşecek.", "tr", "prediction: düşecek"],
    ["Faiz artışı bekleniyor.", "tr", "expectation phrase: bekleniyor"],
    ["Enflasyonun düşmesi TAHMİN EDİLİYOR.", "tr", "expectation phrase: tahmin ediliyor"],
    ["Lira zayıflayacak.", "tr", "expectation phrase: zayıflayacak"],
    ["Lira güçlenecek.", "tr", "expectation phrase: güçlenecek"],
    ["Kur gerileyecek.", "tr", "expectation phrase: gerileyecek"],
    ["Faiz indirimi beklenmektedir.", "tr", "expectation phrase: beklenmektedir"],
    ["Artış öngörülmektedir.", "tr", "expectation phrase: öngörülmektedir"],
    ["Düşüş tahmin edilmektedir.", "tr", "expectation phrase: tahmin edilmektedir"],
    ["The lira will likely move.", "en", "expectation phrase: will likely"],
    ["The lira is going to move.", "en", "expectation phrase: is going to"],
    ["The lira is set to rise.", "en", "expectation phrase: set to rise"],
    ["The lira is set to fall.", "en", "expectation phrase: set to fall"],
  ])("fails %s (%s)", (text, lang, hit) => {
    expect(rules(text, lang)).toContain(hit);
  });

  it("reports a prediction once, not also as an expectation phrase", () => {
    expect(rules("The lira will weaken.", "en")).toEqual(["prediction: will weaken"]);
  });

  it("fails rate-level decimals with a dot or a comma", () => {
    expect(rules("The rate was 34.82.", "en")).toContain("rate-level number: 34.82");
    expect(rules("Kur 34,82 idi.", "tr")).toContain("rate-level number: 34,82");
    expect(lintUpcomingText("In 2018, the lira fell 3%.", "en")).toEqual([]);
  });

  it("fails hype words and exclamation marks", () => {
    expect(rules("Lira skyrockets!", "en")).toEqual(["exclamation mark: !", "hype word: skyrocket"]);
    expect(rules("Lira çöktü.", "tr")).toEqual(["hype word: çöktü"]);
  });

  it("strips Markdown link targets and URLs before matching", () => {
    expect(lintUpcomingText("Decisions moved the lira ([AP](#src-forecast-2.5)).", "en")).toEqual([]);
    expect(lintUpcomingText("See [the page](https://x.org/forecast/34.82) and https://x.org/v1.2/expected-to.", "en")).toEqual([]);
    expect(rules("The [forecast](#src-a) page.", "en")).toEqual(["expectation phrase: forecast"]);
  });

  it("leaves lintEventText unchanged for Events", () => {
    expect(lintEventText("The rate was 34.82, expected to stay.", "en")).toEqual([]);
  });

  it("has word lists for every LOCALES language (AR/RU since Story 7.8), none for others", () => {
    expect(Object.keys(EXPECTATION_PHRASES).sort()).toEqual(["ar", "en", "ru", "tr"]);
    for (const lang of ["en", "tr", "ar", "ru"]) expect(hasUpcomingWordList(lang)).toBe(true);
    expect(hasUpcomingWordList("fa")).toBe(false);
  });

  it.each<[string, string, string]>([
    ["من المتوقع أن", "من المتوقع أن يبقى السعر كما هو.", "ar"],
    ["يُتوقع (with harakat)", "يُتوقَّع صدور القرار.", "ar"],
    ["مرجح after ال", "من المرجح أن يبقى السعر.", "ar"],
    ["يتوقع أن", "يتوقع المحللون أن يبقى السعر.".replace("المحللون ", ""), "ar"],
    ["ожидается", "Ожидается решение по ставке.", "ru"],
    ["прогноз (stem)", "Аналитики прогнозируют рост.", "ru"],
    ["вероятно", "Вероятно, ставка не изменится.", "ru"],
  ])("fails the AR/RU expectation phrase %s", (_name, text, lang) => {
    expect(lintUpcomingText(text, lang).map((h) => h.rule)).toContain("expectation phrase");
  });

  it("fails the AR analytic future and the RU compound future (as predictions)", () => {
    expect(rules("سوف يصل السعر إلى مستوى جديد.", "ar")).toEqual(["prediction: سوف يصل"]);
    expect(rules("Курс будет расти.", "ru")).toEqual(["prediction: будет расти"]);
  });

  it("passes neutral AR/RU note text", () => {
    expect(lintUpcomingText("قرارات الفائدة السابقة حرّكت الليرة ([TCMB](#src-a)).", "ar")).toEqual([]);
    expect(lintUpcomingText("Прошлые решения по ставке двигали курс лиры ([TCMB](#src-a)).", "ru")).toEqual([]);
    // A past comparison with expectations stays allowed, as EN "expectations" and TR "beklenti" do.
    expect(lintUpcomingText("جاءت البيانات أقل من توقعات السوق.", "ar")).toEqual([]);
    expect(lintUpcomingText("Данные оказались ниже ожиданий рынка.", "ru")).toEqual([]);
  });

  it("passes every Calendar.* and Ahead.* UI string in all four languages", () => {
    for (const [lang, messages] of [["en", en], ["tr", tr], ["ar", ar], ["ru", ru]] as const) {
      for (const [key, value] of Object.entries(messages)) {
        if (/^(?:(?:Calendar|Ahead)\.|Home\.comingUp)/.test(key)) expect(lintUpcomingText(value, lang), `${lang} ${key}`).toEqual([]);
      }
    }
  });
});

describe("countSentences()", () => {
  it("counts . and ? that end a sentence, outside link targets", () => {
    expect(countSentences("One.")).toBe(1);
    expect(countSentences("One ([a](#src-a.b)). Two? Three ([b](https://x.org/a.b?c=1)).")).toBe(3);
    expect(countSentences("It rose 3.5% (see below). Then it fell.")).toBe(2);
    expect(countSentences("Wait... then it moved.")).toBe(2);
    expect(countSentences("Wait… then it moved.")).toBe(2);
    expect(countSentences("لماذا؟ لأن القرار مهم.")).toBe(2);
    expect(countSentences("")).toBe(0);
  });
});

describe("upcomingSourceErrors()", () => {
  it("needs an official source first; news is optional", () => {
    expect(upcomingSourceErrors({ sources: [{ id: "a", kind: "official" }] })).toEqual([]);
    expect(upcomingSourceErrors({ sources: [{ id: "n", kind: "news" }, { id: "a", kind: "official" }] })).toEqual([
      'sources: the first source must be official (it is "n", kind news)',
    ]);
    expect(upcomingSourceErrors({ sources: [{ id: "n", kind: "news" }] })).toContain("sources: needs at least one official source");
  });
});

describe("upcomingNoteChecks()", () => {
  const meta = { sources: [{ id: "a" }] };
  const file = (over: Partial<Parameters<typeof upcomingNoteChecks>[0]>) => ({
    lang: "en",
    title: "Rate decision",
    body: "Decisions have moved the lira before ([a](#src-a)).",
    publishable: false,
    ...over,
  });

  it("passes a clean note", () => {
    expect(upcomingNoteChecks(file({}), meta)).toEqual([]);
  });

  it("fails 0 or 4 sentences, unknown citations and lint hits in a draft too", () => {
    expect(upcomingNoteChecks(file({ body: "A. B. C. D." }), meta)).toEqual(["body has 4 sentence(s); a note is 1 to 3 sentences"]);
    expect(upcomingNoteChecks(file({ body: " \n" }), meta)).toEqual(["empty body"]);
    expect(upcomingNoteChecks(file({ body: "X ([b](#src-b))." }), meta)).toEqual(['citation (#src-b): "b" is not a listed source id']);
    expect(upcomingNoteChecks(file({ title: "It will rise" }), meta)).toEqual(['title: no-prediction lint: prediction: "will rise"']);
  });

  it("lints a published AR/RU note with the Story 7.8 lists: neutral text passes, an expectation fails", () => {
    const ar = file({ lang: "ar", title: "قرار", body: "نص تجريبي." });
    expect(upcomingNoteChecks({ ...ar, publishable: true }, meta)).toEqual([]);
    expect(upcomingNoteChecks({ ...ar, publishable: true, body: "من المتوقع أن يبقى السعر." }, meta)).toEqual([
      'body: no-prediction lint: expectation phrase: "من المتوقع ان"',
    ]);
    const ru = file({ lang: "ru", title: "Решение", body: "Прошлые решения двигали курс." });
    expect(upcomingNoteChecks({ ...ru, publishable: true }, meta)).toEqual([]);
    expect(upcomingNoteChecks({ ...ru, publishable: true, body: "Курс вырастет." }, meta)).toEqual([
      'body: no-prediction lint: prediction: "вырастет"',
    ]);
  });

  it("keeps the missing-list guard: a language without a list runs only the language-independent rules and fails once published", () => {
    const fa = file({ lang: "fa", title: "تصمیم", body: "متن آزمایشی." });
    expect(upcomingNoteChecks(fa, meta)).toEqual([]);
    expect(upcomingNoteChecks(file({ lang: "fa", title: "تصمیم!", body: "متن 34.82." }), meta)).toEqual([
      'title: no-prediction lint: exclamation mark: "!"',
      'body: no-prediction lint: rate-level number: "34.82"',
    ]);
    expect(upcomingNoteChecks({ ...fa, publishable: true }, meta)).toEqual([expect.stringContaining("no word list for fa")]);
  });
});

describe("resolveUpcomingNote()", () => {
  const tr = { publishable: true, title: "TCMB faiz kararı", body: "TR" };
  const en = { publishable: true, title: "TCMB rate decision", body: "EN" };
  const draft = (t: typeof tr) => ({ ...t, publishable: false });

  it("shows the requested language when published", () => {
    expect(resolveUpcomingNote({ tr, en }, "en")).toEqual({ title: "TCMB rate decision", body: "EN", shownLang: "en", fallback: false });
  });

  it("falls back en → tr and tr → en", () => {
    expect(resolveUpcomingNote({ tr, en: draft(en) }, "en")).toEqual({ title: "TCMB faiz kararı", body: "TR", shownLang: "tr", fallback: true });
    expect(resolveUpcomingNote({ en }, "tr")).toEqual({ title: "TCMB rate decision", body: "EN", shownLang: "en", fallback: true });
  });

  it("returns null when nothing is published", () => {
    expect(resolveUpcomingNote({ tr: draft(tr), en: draft(en) }, "tr")).toBeNull();
    expect(resolveUpcomingNote({}, "en")).toBeNull();
  });
});
