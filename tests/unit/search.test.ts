import { describe, expect, it } from "vitest";
import { matchesSearch, normalizeSearch } from "../../src/i18n/search";

describe("normalizeSearch", () => {
  it("Turkish I forms become i before lowercasing", () => {
    expect(normalizeSearch("İngiliz")).toBe("ingiliz");
    expect(normalizeSearch("INGILIZ")).toBe("ingiliz");
    expect(normalizeSearch("ingiliz")).toBe("ingiliz");
    expect(normalizeSearch("ABD doları")).toBe("abd dolari");
    expect(normalizeSearch("ISTANBUL")).toBe("istanbul");
  });
  it("strips Latin accents and Turkish marks", () => {
    expect(normalizeSearch("Özbekistan şçğü")).toBe("ozbekistan scgu");
    expect(normalizeSearch("Azərbaycan manatı")).toBe("azərbaycan manati");
    expect(normalizeSearch("Café")).toBe("cafe");
  });
  it("folds ё to е", () => {
    expect(normalizeSearch("ёвро")).toBe("евро");
    expect(normalizeSearch("ЁВРО")).toBe("евро");
  });
  it("Arabic: harakat removed, alef variants, alef maksura, tatweel", () => {
    expect(normalizeSearch("رِيَال")).toBe("ريال");
    expect(normalizeSearch("أ إ آ ٱ")).toBe("ا ا ا ا");
    expect(normalizeSearch("مصطفى")).toBe("مصطفي");
    expect(normalizeSearch("ريـــال")).toBe("ريال");
    expect(normalizeSearch("دولار أمريكي")).toBe("دولار امريكي");
  });
  it("Arabic teh marbuta → heh; Persian ی → ي and ک → ك", () => {
    expect(normalizeSearch("ليرة")).toBe("ليره");
    expect(normalizeSearch("ریال")).toBe("ريال");
    expect(normalizeSearch("کویتی")).toBe("كويتي");
  });
  it("collapses whitespace and trims", () => {
    expect(normalizeSearch("  US \t\n dollar  ")).toBe("us dollar");
    expect(normalizeSearch("   ")).toBe("");
  });
});

describe("matchesSearch", () => {
  it("empty or blank query matches everything", () => {
    expect(matchesSearch("", ["anything"])).toBe(true);
    expect(matchesSearch("   ", ["anything"])).toBe(true);
  });
  it("every query word must start a word of one haystack", () => {
    expect(matchesSearch("dolar", ["ABD doları"])).toBe(true);
    expect(matchesSearch("DOLAR", ["ABD doları"])).toBe(true);
    expect(matchesSearch("Özbek somu", ["Özbekistan somu"])).toBe(true);
    expect(matchesSearch("ozbek som", ["Özbekistan somu"])).toBe(true);
    expect(matchesSearch("olar", ["ABD doları"])).toBe(false);
    expect(matchesSearch("dolar euro", ["ABD doları", "Euro"])).toBe(false);
  });
  it("matches Turkish, Russian and Arabic spellings", () => {
    expect(matchesSearch("İngiliz", ["İngiliz sterlini"])).toBe(true);
    expect(matchesSearch("INGILIZ", ["İngiliz sterlini"])).toBe(true);
    expect(matchesSearch("ingiliz", ["İngiliz sterlini"])).toBe(true);
    expect(matchesSearch("ёвро", ["евро"])).toBe(true);
    expect(matchesSearch("рубль", ["российский рубль"])).toBe(true);
    expect(matchesSearch("رِيَال", ["ريال سعودي"])).toBe(true);
    expect(matchesSearch("امريكي", ["دولار أمريكي"])).toBe(true);
  });
  it("a query of only symbols or punctuation matches nothing", () => {
    expect(matchesSearch("$", ["US dollar", "USD"])).toBe(false);
    expect(matchesSearch("-", ["US dollar"])).toBe(false);
    expect(matchesSearch(" € ", ["euro"])).toBe(false);
    expect(matchesSearch("ليره", ["ليرة تركية"])).toBe(true);
  });
  it("does not match across unrelated text", () => {
    expect(matchesSearch("xyz", ["US dollar", "USD"])).toBe(false);
  });
});

describe("Arabic and Russian search (Story 7.1)", () => {
  it("Arabic: harakat, tatweel and alef variants do not change a match", () => {
    expect(matchesSearch("رِيَال", ["ريال سعودي"])).toBe(true);
    expect(matchesSearch("ريـــال", ["ريال سعودي"])).toBe(true);
    expect(matchesSearch("ريال", ["رِيَالٌ"])).toBe(true);
    expect(matchesSearch("أمريكي", ["دولار امريكي"])).toBe(true);
    expect(matchesSearch("إمريكي", ["دولار أمريكي"])).toBe(true);
    expect(matchesSearch("آمريكي", ["دولار أمريكي"])).toBe(true);
    expect(matchesSearch("سوم", ["سوم أوزبكستاني"])).toBe(true);
  });
  it("Russian: е and ё match each other in both cases", () => {
    for (const q of ["ёвро", "ЁВРО", "Ёвро", "евро", "ЕВРО"]) {
      expect(matchesSearch(q, ["евро"])).toBe(true);
      expect(matchesSearch(q, ["ёвро"])).toBe(true);
      expect(matchesSearch(q, ["ЁВРО"])).toBe(true);
    }
    expect(matchesSearch("сум", ["узбекский сум"])).toBe(true);
    expect(matchesSearch("СУМ", ["узбекский сум"])).toBe(true);
  });
});
