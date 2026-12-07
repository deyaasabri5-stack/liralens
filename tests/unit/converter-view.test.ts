import { describe, expect, it } from "vitest";
import {
  amountLabel,
  amountText,
  chipLabel,
  converterView,
  fillPlaceholders,
  initialState,
  invalidMessage,
  NO_VALUE,
  noteAttrs,
  otherAmount,
  plainText,
  quoteFor,
  readAmount,
  swapState,
  withPair,
  type ConverterFixedTexts,
  type ConverterState,
  type LatestRates,
} from "../../src/lib/converter-view";
import type { Rate } from "../../src/lib/data/schemas";

// The fixture build's latest Rates (tests/fixtures/site-data), as the inline slice carries them.
const usd: Rate = { pair: "USD/TRY", date: "2026-11-27", value: 34.714, source: "TCMB_EVDS", method: "direct", series: "TP.DK.USD.A" };
const eur: Rate = { pair: "EUR/TRY", date: "2026-11-27", value: 37.5, source: "TCMB_EVDS", method: "direct" };
const gbp: Rate = {
  pair: "GBP/TRY",
  date: "2026-11-27",
  value: 43,
  source: "ECB",
  method: "derived",
  inputs: ["ECB:EUR/GBP", "ECB:EUR/TRY"],
};
const jod: Rate = {
  pair: "JOD/TRY",
  date: "2026-11-27",
  value: 48.9619181946,
  source: "TCMB_EVDS",
  method: "derived",
  inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"],
};
const sar: Rate = { pair: "SAR/TRY", date: "2026-11-26", value: 9.25, source: "TCMB_EVDS", method: "direct" };
const latest: LatestRates = { "USD/TRY": usd, "EUR/TRY": eur, "GBP/TRY": gbp, "JOD/TRY": jod, "SAR/TRY": sar };

const TEXTS: Record<"en" | "tr", ConverterFixedTexts> = {
  en: {
    peg: "Calculated from USD/TRY and the official USD peg.",
    throughTry: "Calculated through TRY from {inputA} and {inputB} ({caption}).",
  },
  tr: {
    peg: "USD/TRY kuru ve resmî USD sabit kurundan hesaplanmıştır.",
    throughTry: "{inputA} ve {inputB} kurlarından TRY üzerinden hesaplanmıştır ({caption}).",
  },
};

const state = (from: string, to: string, top: number | null): ConverterState =>
  withPair({ from, to, top, bottom: null }, from, to, latest);
const view = (lang: "en" | "tr", s: ConverterState, data = latest) => converterView(lang, s, data, TEXTS[lang]);

describe("EN direct: USD→TRY, 2,500.50", () => {
  const read = readAmount("en", "2,500.50");
  it("reads the amount and computes the bottom field", () => {
    expect(read).toEqual({ kind: "valid", value: 2500.5 });
    const s = state("USD", "TRY", 2500.5);
    expect(amountText("en", s.bottom)).toBe("86,802.36");
  });
  it("result, caption and announcement", () => {
    const v = view("en", state("USD", "TRY", 2500.5));
    expect(v.result).toBe("2,500.50 USD = 86,802.36 TRY");
    expect(v.rateLine).toBe("1 USD = 34.7140 TRY");
    expect(v.sourceCaptions).toEqual(["TCMB EVDS · 27 Nov 2026"]);
    expect(v.caption).toBe("1 USD = 34.7140 TRY · TCMB EVDS · 27 Nov 2026");
    expect(v.notes).toEqual([]);
    expect(v.noRate).toBeNull();
    expect(v.announcement).toBe("2,500.50 USD = 86,802.36 TRY, TCMB EVDS, 27 Nov 2026");
  });
  it("TR: the same in Turkish formats", () => {
    const v = view("tr", state("USD", "TRY", 2500.5));
    expect(v.result).toBe("2.500,50 USD = 86.802,36 TRY");
    expect(v.caption).toBe("1 USD = 34,7140 TRY · TCMB EVDS · 27 Kasım 2026");
    expect(v.announcement).toBe("2.500,50 USD = 86.802,36 TRY, TCMB EVDS, 27 Kasım 2026");
  });
});

describe("TR read: '2.500' then blur", () => {
  it("reads 2500 and reformats as 2.500,00", () => {
    const read = readAmount("tr", "2.500");
    expect(read).toEqual({ kind: "valid", value: 2500 });
    expect(amountText("tr", 2500)).toBe("2.500,00");
  });
  it("EN reads '2.500' as 2.5", () => {
    expect(readAmount("en", "2.500")).toEqual({ kind: "valid", value: 2.5 });
  });
});

describe("Inverse: TRY→USD, 34.714", () => {
  it.each([
    ["en", "34.71 TRY = 1.00 USD", "1 TRY = 0.0288 USD"],
    ["tr", "34,71 TRY = 1,00 USD", "1 TRY = 0,0288 USD"],
  ] as const)("%s", (lang, result, rate) => {
    const v = view(lang, state("TRY", "USD", 34.714));
    expect(v.result).toBe(result);
    expect(v.rateLine).toBe(rate);
    expect(v.sourceCaptions).toHaveLength(1);
    expect(v.notes).toEqual([]);
  });
  it("typing in the bottom field computes the top", () => {
    expect(otherAmount(quoteFor("USD", "TRY", latest), "bottom", 34.714)).toBe(1);
  });
});

describe("Cross with different dates: SAR→EUR", () => {
  it("EN: through-TRY caption naming SAR/TRY and EUR/TRY with both dates", () => {
    const v = view("en", state("SAR", "EUR", 100));
    expect(v.result).toBe("100.00 SAR = 24.67 EUR");
    expect(v.sourceCaptions).toEqual(["TCMB EVDS · 26 Nov 2026", "TCMB EVDS · 27 Nov 2026"]);
    expect(v.caption).toBe("1 SAR = 0.2467 EUR · TCMB EVDS · 26 Nov 2026; TCMB EVDS · 27 Nov 2026");
    expect(v.notes).toEqual([
      "Calculated through TRY from SAR/TRY and EUR/TRY (TCMB EVDS · 26 Nov 2026; TCMB EVDS · 27 Nov 2026).",
    ]);
    expect(v.announcement).toBe("100.00 SAR = 24.67 EUR, TCMB EVDS, 26 Nov 2026, TCMB EVDS, 27 Nov 2026");
  });
  it("TR", () => {
    const v = view("tr", state("SAR", "EUR", 100));
    expect(v.notes).toEqual([
      "SAR/TRY ve EUR/TRY kurlarından TRY üzerinden hesaplanmıştır (TCMB EVDS · 26 Kasım 2026; TCMB EVDS · 27 Kasım 2026).",
    ]);
  });
  it("same source and date: one caption", () => {
    const v = view("en", state("USD", "EUR", 1));
    expect(v.sourceCaptions).toEqual(["TCMB EVDS · 27 Nov 2026"]);
    expect(v.notes).toEqual(["Calculated through TRY from USD/TRY and EUR/TRY (TCMB EVDS · 27 Nov 2026)."]);
  });
});

describe("Sources differ: GBP→USD", () => {
  it("EN: both ECB and TCMB EVDS captions, and the GBP calculated caption", () => {
    const v = view("en", state("GBP", "USD", 1));
    expect(v.result).toBe("1.00 GBP = 1.24 USD");
    expect(v.sourceCaptions).toEqual(["ECB · 27 Nov 2026", "TCMB EVDS · 27 Nov 2026"]);
    expect(v.notes).toEqual([
      "Calculated through TRY from GBP/TRY and USD/TRY (ECB · 27 Nov 2026; TCMB EVDS · 27 Nov 2026).",
      "Calculated from ECB EUR/GBP and ECB EUR/TRY.",
    ]);
  });
  it("TR: the calculated caption in Turkish", () => {
    const v = view("tr", state("GBP", "TRY", 1));
    expect(v.caption).toBe("1 GBP = 43,0000 TRY · ECB · 27 Kasım 2026");
    expect(v.notes).toEqual(["ECB EUR/GBP ve ECB EUR/TRY kurlarından hesaplanmıştır."]);
  });
});

describe("Peg: JOD on either side", () => {
  it.each([
    ["JOD", "TRY"],
    ["TRY", "JOD"],
  ])("EN %s→%s: the peg caption", (from, to) => {
    const v = view("en", state(from, to, 1));
    expect(v.notes).toEqual(["Calculated from USD/TRY and the official USD peg."]);
  });
  it("TR JOD→USD: through TRY and the peg caption", () => {
    const v = view("tr", state("JOD", "USD", 1));
    expect(v.notes).toEqual([
      "JOD/TRY ve USD/TRY kurlarından TRY üzerinden hesaplanmıştır (TCMB EVDS · 27 Kasım 2026).",
      "USD/TRY kuru ve resmî USD sabit kurundan hesaplanmıştır.",
    ]);
    expect(v.rateLine).toBe("1 JOD = 1,4104 USD");
  });
});

describe("Same currency: USD→USD, 5", () => {
  it.each([
    ["en", "5.00 USD = 5.00 USD", "1 USD = 1.0000 USD"],
    ["tr", "5,00 USD = 5,00 USD", "1 USD = 1,0000 USD"],
  ] as const)("%s: rate 1, no source caption", (lang, result, rate) => {
    const v = view(lang, state("USD", "USD", 5), {});
    expect(v.result).toBe(result);
    expect(v.rateLine).toBe(rate);
    expect(v.sourceCaptions).toEqual([]);
    expect(v.caption).toBe(rate);
    expect(v.notes).toEqual([]);
    expect(v.announcement).toBe(result);
  });
});

describe("Empty and 0", () => {
  it("empty: result —, no error, nothing announced", () => {
    expect(readAmount("en", "")).toEqual({ kind: "empty" });
    expect(readAmount("tr", "   ")).toEqual({ kind: "empty" });
    const v = view("en", { from: "USD", to: "TRY", top: null, bottom: null });
    expect(v.result).toBe(NO_VALUE);
    expect(v.caption).toBe("1 USD = 34.7140 TRY · TCMB EVDS · 27 Nov 2026");
    expect(v.noRate).toBeNull();
    expect(v.announcement).toBeNull();
    expect(amountText("en", null)).toBe("");
  });
  it.each([
    ["en", "0.00 USD = 0.00 TRY"],
    ["tr", "0,00 USD = 0,00 TRY"],
  ] as const)("%s: 0 converts to 0.00", (lang, result) => {
    expect(readAmount(lang, "0")).toEqual({ kind: "valid", value: 0 });
    expect(view(lang, state("USD", "TRY", 0)).result).toBe(result);
  });
});

describe("Invalid", () => {
  it.each(["12a", "1,2,3", "-5", "1234567890123"])("EN %j: the inline message", (raw) => {
    expect(readAmount("en", raw)).toEqual({ kind: "invalid", message: "Enter a number like 2,500.50" });
  });
  it.each(["12a", "1.2.3", "-5", "1234567890123", "2.5"])("TR %j: the inline message", (raw) => {
    expect(readAmount("tr", raw)).toEqual({ kind: "invalid", message: "2.500,50 gibi bir sayı girin" });
  });
  it("12 digits are still valid", () => {
    expect(readAmount("en", "123456789012")).toEqual({ kind: "valid", value: 123456789012 });
  });
  it("invalidMessage", () => {
    expect(invalidMessage("en")).toBe("Enter a number like 2,500.50");
  });
});

describe("No rate", () => {
  it.each([
    ["en", "KZT", "TRY", "No official rate for KZT/TRY has been published yet."],
    ["en", "USD", "KZT", "No official rate for KZT/TRY has been published yet."],
    ["tr", "TRY", "KZT", "KZT/TRY için henüz resmî bir kur yayımlanmadı."],
  ] as const)("%s %s→%s: — and Converter.noRate", (lang, from, to, text) => {
    const s = state(from, to, 1);
    expect(s.bottom).toBeNull();
    const v = view(lang, s);
    expect(v.result).toBe(NO_VALUE);
    expect(v.noRate).toBe(text);
    expect(v.caption).toBeNull();
    expect(v.rateLine).toBeNull();
    expect(v.notes).toEqual([]);
    expect(v.announcement).toBe(text);
  });
  it("the real build today: USD→TRY with no data", () => {
    const v = view("en", initialState("USD", "TRY", 1, {}), {});
    expect(v.result).toBe(NO_VALUE);
    expect(v.noRate).toBe("No official rate for USD/TRY has been published yet.");
  });
});

describe("pair changes and labels", () => {
  it("swap keeps the top amount and recomputes the bottom", () => {
    const s = swapState(state("USD", "TRY", 2), latest);
    expect(s).toMatchObject({ from: "TRY", to: "USD", top: 2 });
    expect(s.bottom).toBeCloseTo(2 / 34.714, 12);
  });
  it("withPair: a bottom-only amount stays and the top is recomputed from it", () => {
    const typed: ConverterState = { from: "KZT", to: "TRY", top: null, bottom: 100 };
    expect(withPair(typed, "USD", "TRY", latest)).toEqual({ from: "USD", to: "TRY", top: 100 / 34.714, bottom: 100 });
    expect(withPair(typed, "KZT", "EUR", latest)).toEqual({ from: "KZT", to: "EUR", top: null, bottom: 100 });
    expect(withPair({ from: "USD", to: "TRY", top: null, bottom: null }, "EUR", "TRY", latest)).toEqual({
      from: "EUR",
      to: "TRY",
      top: null,
      bottom: null,
    });
  });
  it("initialState: 1 in the top field", () => {
    expect(initialState("USD", "TRY", 1, latest)).toEqual({ from: "USD", to: "TRY", top: 1, bottom: 34.714 });
  });
  it("labels and the chip's accessible name", () => {
    expect(amountLabel("en", "USD")).toBe("Amount in USD");
    expect(amountLabel("tr", "USD")).toBe("USD cinsinden tutar");
    expect(chipLabel("en", "USD")).toBe("Currency: US dollar, change");
    expect(chipLabel("tr", "USD")).toBe("Para birimi: ABD doları, değiştir");
  });
});

describe("fixed-text helpers", () => {
  it("plainText keeps a <bdi> isolate as U+2068…U+2069 (Story 7.7), and adds none without one", () => {
    expect(plainText("<p>محسوب عبر الليرة التركية (<bdi>TRY</bdi>) من {inputA}</p>")).toBe("محسوب عبر الليرة التركية (\u2068TRY\u2069) من {inputA}");
    expect(plainText('<p>a <bdi dir="ltr">USD/TRY</bdi> b</p>')).toBe("a \u2068USD/TRY\u2069 b");
    expect(plainText("<p>Calculated from USD/TRY.</p>")).not.toMatch(/[\u2068\u2069]/);
  });

  it("plainText strips tags and decodes entities", () => {
    expect(plainText("<p>A &amp; B &#x27;c&#39; &lt;d&gt;</p>\n")).toBe("A & B 'c' <d>");
  });
  it("fillPlaceholders fills and refuses a missing value", () => {
    expect(fillPlaceholders("{a} and {b}", { a: "1", b: "2" })).toBe("1 and 2");
    expect(() => fillPlaceholders("{a} {c}", { a: "1" })).toThrow(/\{c\}/);
  });
});

describe("Story 7.7 (D3): a caption that fell back keeps its language", () => {
  const fellBack: ConverterFixedTexts = { ...TEXTS.en, pegLang: "en", throughTryLang: "en" };

  it("noteAttrs: none for the page's own language; lang, plus dir only when the direction differs", () => {
    expect(noteAttrs("ar", undefined)).toEqual({});
    expect(noteAttrs("ar", "ar")).toEqual({});
    expect(noteAttrs("ar", "en")).toEqual({ lang: "en", dir: "ltr" });
    expect(noteAttrs("ru", "en")).toEqual({ lang: "en" });
  });

  it.each(["ar", "ru"] as const)("%s JOD→USD with English captions: both notes are marked en", (lang) => {
    const v = converterView(lang, state("JOD", "USD", 1), latest, fellBack);
    expect(v.notes).toHaveLength(2);
    expect(v.noteLangs).toEqual(["en", "en"]);
  });

  it("a page-language caption, and the i18n ECB caption, carry no language", () => {
    expect(view("en", state("JOD", "USD", 1)).noteLangs).toEqual([undefined, undefined]);
    // The ECB "calculated" caption comes from the Interface Language strings, never a fallback.
    expect(converterView("ru", state("GBP", "TRY", 1), latest, fellBack).noteLangs).toEqual([undefined]);
    // A caption marked with the page's own language is not marked again.
    expect(converterView("en", state("JOD", "USD", 1), latest, fellBack).noteLangs).toEqual([undefined, undefined]);
  });

  it("notes and noteLangs always have the same length", () => {
    for (const [from, to] of [["USD", "TRY"], ["GBP", "SAR"], ["JOD", "TRY"], ["TRY", "TRY"]] as const) {
      const v = converterView("ar", state(from, to, 1), latest, fellBack);
      expect(v.noteLangs).toHaveLength(v.notes.length);
    }
  });
});
