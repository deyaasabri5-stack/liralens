import { describe, expect, it } from "vitest";
import { CURRENCIES, isStreetRestricted, streetRestrictedCurrencies } from "../../src/lib/currencies";
import {
  frontmatterFieldLine,
  lintStreetRateFile,
  lintStreetRateMeta,
  lintStreetRates,
  notesOf,
  sentences,
  sourcesOf,
} from "../../src/lib/content/street-rate-lint";

// Story 6.8: the street-rate lint. A sentence with a figure, a restricted-currency reference (SYP, IRR:
// the ISO code or any name in currency-names.json) and a street term fails, naming its line.

describe("the restricted currencies (registry flag)", () => {
  it("are SYP and IRR, flagged streetFigures: never in the registry", () => {
    expect(streetRestrictedCurrencies().map((c) => c.code)).toEqual(["SYP", "IRR"]);
    expect(CURRENCIES.filter((c) => "streetFigures" in c).map((c) => c.code)).toEqual(["SYP", "IRR"]);
    expect(isStreetRestricted("SYP")).toBe(true);
    expect(isStreetRestricted("irr")).toBe(true);
    expect(isStreetRestricted("EGP")).toBe(false);
    expect(isStreetRestricted("XYZ")).toBe(false);
  });
});

describe("lintStreetRates (EN)", () => {
  it("flags a figure, a name and a street term in one sentence", () => {
    expect(lintStreetRates("The Syrian pound's street rate was 15,000.")).toEqual([
      { line: 1, sentence: "The Syrian pound's street rate was 15,000." },
    ]);
  });

  it("passes a name with no figure", () => {
    expect(lintStreetRates("Lira Lens shows no street rate for the Syrian pound.")).toEqual([]);
  });

  it("passes a figure and a name with no street term", () => {
    expect(lintStreetRates("In 2025 the Iranian rial was redenominated.")).toEqual([]);
  });

  it("passes a figure and a street term for an unrestricted currency", () => {
    expect(lintStreetRates("The Egyptian pound's parallel rate was 50 per dollar.")).toEqual([]);
  });

  it("matches the ISO code as a whole word, any case", () => {
    expect(lintStreetRates("The IRR black market rate passed 1 million.")).toHaveLength(1);
    expect(lintStreetRates("The irr black-market rate passed 1 million.")).toHaveLength(1);
    // Not inside another word.
    expect(lintStreetRates("SYPHON street level 3.")).toEqual([]);
  });

  it("matches every street term: parallel, black market, unofficial rate, informal", () => {
    for (const term of [
      "parallel market", "black market", "black-market", "unofficial rate", "unofficial exchange rate", "informal market", "streets",
      "free market", "free-market", "open market", "open-market",
    ]) {
      expect(lintStreetRates(`The Iranian rial ${term} figure was 42.`), term).toHaveLength(1);
    }
  });

  it("does not split at a decimal point, and names the first line of a multi-line sentence", () => {
    const text = "Intro line.\n\nThe Syrian pound traded\non the street at 1.5 times\nthe official rate. Next sentence 3.";
    expect(lintStreetRates(text, 10)).toEqual([
      { line: 13, sentence: "The Syrian pound traded on the street at 1.5 times the official rate." },
    ]);
  });

  it("ignores digits in link targets and URLs", () => {
    expect(lintStreetRates("The Syrian pound has a [street rate](#src-report-2025).")).toEqual([]);
    expect(lintStreetRates("The Syrian pound street rate, see https://example.org/2025.")).toEqual([]);
  });

  it("splits at a blank line and at ?, !, … and ؟", () => {
    expect(sentences("A 1?\nB 2! C 3… D 4؟ E\n\nF").map((s) => s.sentence)).toEqual(["A 1?", "B 2!", "C 3…", "D 4؟", "E", "F"]);
  });
});

describe("lintStreetRates (TR)", () => {
  it("flags a suffixed Turkish name with a street term and a figure", () => {
    expect(lintStreetRates("Suriye lirasının sokak kuru 15.000 oldu.")).toHaveLength(1);
    expect(lintStreetRates("İran riyalinin karaborsa kuru 2025'te yükseldi.")).toHaveLength(1);
  });

  it("is Turkish-aware case-insensitive (İ/I, ı/i)", () => {
    expect(lintStreetRates("İRAN RİYALİ PARALEL PİYASADA 42 OLDU.")).toHaveLength(1);
    expect(lintStreetRates("IRAN RIYALI kayıt dışı piyasada 42 oldu.")).toHaveLength(1);
    expect(lintStreetRates("Suriye lirası serbest piyasada 7 kat oldu.")).toHaveLength(1);
  });

  it("passes a name without a figure, and a figure and name without a street term", () => {
    expect(lintStreetRates("Lira Lens, Suriye lirası için sokak kuru göstermez.")).toEqual([]);
    expect(lintStreetRates("Suriye lirası 2025'te resmî kurla işlem gördü.")).toEqual([]);
  });

  it("matches TR serbest kur and açık piyasa", () => {
    expect(lintStreetRates("İran riyali serbest kurda 42 oldu.")).toHaveLength(1);
    expect(lintStreetRates("Suriye lirası açık piyasada 42 oldu.")).toHaveLength(1);
  });

  it("matches the registry street aliases (Syrian lira, Suriye poundu, toman, tümen, تومان)", () => {
    expect(lintStreetRates("The Syrian lira's street rate was 15,000.")).toHaveLength(1);
    expect(lintStreetRates("Suriye poundu sokakta 15.000 oldu.")).toHaveLength(1);
    expect(lintStreetRates("The dollar cost 90,000 tomans on the free market.")).toHaveLength(1);
    expect(lintStreetRates("Dolar serbest piyasada 90.000 tümen oldu.")).toHaveLength(1);
    expect(lintStreetRates("تومان street 5.")).toHaveLength(1);
    // An alias with no street term passes.
    expect(lintStreetRates("Prices are quoted in tomans, 1 toman being 10 rials.")).toEqual([]);
  });

  it("matches the Arabic and native names too", () => {
    expect(lintStreetRates("ليرة سورية street 5.")).toHaveLength(1);
    expect(lintStreetRates("ریال ایران parallel 5.")).toHaveLength(1);
  });
});

// Story 7.8: AR, RU and Persian street terms (agent drafts, pending review), the Arabic article and
// proclitics, the ي/ی and ك/ک variants, harakat, ё/е and Russian case forms.
describe("lintStreetRates (AR, RU, FA)", () => {
  it("flags an Arabic sentence with the definite article on the name and the street term", () => {
    expect(lintStreetRates("سعر الليرة السورية في السوق السوداء 15000")).toHaveLength(1);
    expect(lintStreetRates("بلغ سعر الدولار مقابل الليرة السورية في السوق الموازية 15000.")).toHaveLength(1);
    expect(lintStreetRates("سعر الصرف غير الرسمي لليرة السورية 15000.")).toHaveLength(1);
    expect(lintStreetRates("وفي السوق السوداء بلغ الريال الإيراني ٩٠٠٠٠.")).toHaveLength(1);
    expect(lintStreetRates("سعر التومان لدى الصرافة 90000.")).toHaveLength(1);
  });

  it("flags a Russian sentence in any case form, ё or е", () => {
    expect(lintStreetRates("курс сирийского фунта на чёрном рынке 15000")).toHaveLength(1);
    expect(lintStreetRates("Курс сирийского фунта на черном рынке 15000.")).toHaveLength(1);
    expect(lintStreetRates("Параллельный курс иранского риала достиг 900000.")).toHaveLength(1);
    expect(lintStreetRates("Уличный курс сирийского фунта был 15000.")).toHaveLength(1);
    expect(lintStreetRates("Неофициальный курс иранского риала был 900000.")).toHaveLength(1);
  });

  it("flags Persian street terms with Persian ی/ک and Persian digits", () => {
    expect(lintStreetRates("قیمت دلار در بازار آزاد ۹۰۰۰۰ تومان است.")).toHaveLength(1);
    expect(lintStreetRates("ریال ایران در بازار سیاه ۵۰۰۰۰۰.")).toHaveLength(1);
    expect(lintStreetRates("دلار آزاد ۹۰۰۰۰ تومان شد.")).toHaveLength(1);
    // The same name with Arabic ي, and with Persian ی, matches the same alias.
    expect(lintStreetRates("ريال ايران في السوق السوداء 5.")).toHaveLength(1);
    expect(lintStreetRates("ریال ایران في السوق السوداء 5.")).toHaveLength(1);
    // Harakat fold away.
    expect(lintStreetRates("سِعْرُ الليرة السورية في السوق السوداء 5.")).toHaveLength(1);
    // A listed term in the other yeh: the Persian term بازار سیاه in Arabic ي, the Arabic term غير رسمي
    // in Persian ی, and the alias ليرة سوري in Persian ی with Persian ک around it.
    expect(lintStreetRates("تومان في بازار سياه 5.")).toHaveLength(1);
    expect(lintStreetRates("سعر غیر رسمی لليرة السورية 5.")).toHaveLength(1);
    expect(lintStreetRates("یک لیره سوری در بازار آزاد ۵.".replace("لیره", "ليرة"))).toHaveLength(1);
    // No listed term or name contains a kaf, so ک/ك folding is unit-tested on lower() in event-lint.test.ts.
  });

  it("keeps the exact multi-word join for Latin-script terms and names (EN/TR unchanged)", () => {
    expect(lintStreetRates("The Syrian pound was freely marketed at 15,000.")).toEqual([]);
    expect(lintStreetRates("The Syrian pound was openly marketed at 15,000.")).toEqual([]);
    expect(lintStreetRates("The Syrians pounded the table at 15,000 street names.")).toEqual([]);
    expect(lintStreetRates("The Syrian pound on the free market was 15,000.")).toHaveLength(1);
  });

  it("passes a name and a figure with no street term, and a street term for an unrestricted currency", () => {
    expect(lintStreetRates("الليرة السورية 13000 رسمي.")).toEqual([]);
    expect(lintStreetRates("сирийский фунт 13000 по официальному курсу.")).toEqual([]);
    expect(lintStreetRates("الجنيه المصري في السوق السوداء 50.")).toEqual([]);
    expect(lintStreetRates("Египетский фунт на чёрном рынке 50.")).toEqual([]);
  });
});

describe("lintStreetRateFile", () => {
  const raw = [
    "---",
    'title: "Suriye lirasının sokak kuru 2025"',
    'description: "Fine."',
    "factChecked: false",
    "languageReviewed: false",
    "---",
    "",
    "Body line.",
    "The IRR street rate was 9.",
    "",
  ].join("\n");
  const body = raw.slice(raw.indexOf("---", 3) + 4);

  it("names each frontmatter field's own line and the body's file lines", () => {
    expect(frontmatterFieldLine(raw, "title")).toBe(2);
    expect(frontmatterFieldLine(raw, "description")).toBe(3);
    expect(frontmatterFieldLine(raw, "missing")).toBe(1);
    expect(lintStreetRateFile("x/tr.md", raw, body, { title: "Suriye lirasının sokak kuru 2025", description: "Fine." })).toEqual([
      'x/tr.md:2: street-rate figure for a restricted currency: "Suriye lirasının sokak kuru 2025"',
      'x/tr.md:9: street-rate figure for a restricted currency: "The IRR street rate was 9."',
    ]);
  });
});

describe("lintStreetRateMeta and correction notes", () => {
  it("lints source titles and outlets at their own line, and notes at the corrections line", () => {
    const meta = ["order: 1", "sources:", "  - id: a", '    title: "Syrian pound street rate 15,000"', '    outlet: "Fine"'].join("\n");
    const parsed = { order: 1, sources: [{ id: "a", title: "Syrian pound street rate 15,000", outlet: "Fine" }] };
    expect(lintStreetRateMeta("x/meta.yaml", meta, sourcesOf(parsed))).toEqual([
      'x/meta.yaml:4: street-rate figure for a restricted currency: "Syrian pound street rate 15,000"',
    ]);
    expect(sourcesOf(null)).toEqual([]);
    const raw = ["---", 'title: "T"', "corrections:", "  - id: a", '    note: "IRR street rate 9."', "---", "", "Body."].join("\n");
    const notes = notesOf({ corrections: [{ id: "a", note: "IRR street rate 9." }] });
    expect(notes).toEqual(["IRR street rate 9."]);
    expect(lintStreetRateFile("x/en.md", raw, "\nBody.", { title: "T" }, notes)).toEqual([
      'x/en.md:3: street-rate figure for a restricted currency: "IRR street rate 9."',
    ]);
  });
});
