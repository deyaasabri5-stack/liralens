import { describe, expect, it } from "vitest";
import { currencyName, type NameField } from "../../src/i18n/currency-name";
import { phase2Currencies, convertibleCurrencies } from "../../src/lib/currencies";
import {
  countText,
  nextActive,
  phase2Lines,
  pickerAnnouncement,
  pickerHaystacks,
  pickerMessage,
  pickerResults,
} from "../../src/lib/picker-view";

const SUPPORTED = convertibleCurrencies().map((c) => c.code);

describe("pickerHaystacks", () => {
  it("code plus native, tr, en, ar and ru names", () => {
    const fields: NameField[] = ["native", "tr", "en", "ar", "ru"];
    expect(pickerHaystacks("USD")).toEqual(["USD", ...fields.map((f) => currencyName("USD", f))]);
    expect(pickerHaystacks("USD").slice(0, 3)).toEqual(["USD", "US dollar", "ABD doları"]);
  });
  it("every registry currency has all six", () => {
    for (const c of [...convertibleCurrencies(), ...phase2Currencies()]) expect(pickerHaystacks(c.code)).toHaveLength(6);
  });
});

describe("pickerResults (I/O matrix)", () => {
  it.each(["usd", "USD"])("code %j → USD", (q) => {
    expect(pickerResults(q, "en")).toEqual({ kind: "list", codes: ["USD"] });
  });
  it.each(["dolar", "DOLAR"])("TR name %j → USD", (q) => {
    expect(pickerResults(q, "tr")).toEqual({ kind: "list", codes: ["USD"] });
  });
  it.each(["İngiliz", "ingiliz", "INGILIZ"])("Turkish i %j → GBP", (q) => {
    expect(pickerResults(q, "tr")).toEqual({ kind: "list", codes: ["GBP"] });
  });
  it("Russian: рубль → RUB; ёвро and евро → EUR", () => {
    expect(pickerResults("рубль", "en")).toEqual({ kind: "list", codes: ["RUB"] });
    expect(pickerResults("ёвро", "en")).toEqual({ kind: "list", codes: ["EUR"] });
    expect(pickerResults("евро", "en")).toEqual({ kind: "list", codes: ["EUR"] });
  });
  it.each(["ريال", "رِيَال"])("Arabic %j → SAR, QAR, OMR (registry order, no Phase-2 IRR)", (q) => {
    expect(pickerResults(q, "en")).toEqual({ kind: "list", codes: ["SAR", "QAR", "OMR"] });
  });
  it.each(["Özbek somu", "UZS", "uzs", "ozbek"])("multi-word / Phase-2 %j → phase2 [UZS]", (q) => {
    expect(pickerResults(q, "tr")).toEqual({ kind: "phase2", codes: ["UZS"] });
  });
  it.each(["سوم", "سُوم", "سـوم", "сум", "СУМ"])("Arabic/Russian Phase-2 name %j → phase2 [UZS], never none", (q) => {
    expect(pickerResults(q, "en")).toEqual({ kind: "phase2", codes: ["UZS"] });
    expect(pickerResults(q, "tr")).toEqual({ kind: "phase2", codes: ["UZS"] });
  });
  it("Arabic alef variants and Russian capital Ё: امريكي and إمريكي → USD; ЁВРО → EUR", () => {
    expect(pickerResults("امريكي", "en")).toEqual({ kind: "list", codes: ["USD"] });
    expect(pickerResults("إمريكي", "en")).toEqual({ kind: "list", codes: ["USD"] });
    expect(pickerResults("ЁВРО", "en")).toEqual({ kind: "list", codes: ["EUR"] });
  });
  it("mixed: dinar lists the Supported dinars only", () => {
    expect(pickerResults("dinar", "en")).toEqual({ kind: "list", codes: ["KWD", "JOD", "BHD"] });
  });
  it("several Phase-2 matches, in registry order, one line each", () => {
    const r = pickerResults("ira", "en");
    expect(r).toEqual({ kind: "phase2", codes: ["IRR", "IQD"] });
    const lines = [
      "Iranian rial isn't available yet. We only show currencies with a licensed official source.",
      "Iraqi dinar isn't available yet. We only show currencies with a licensed official source.",
    ];
    expect(pickerMessage("en", r)).toEqual(lines);
    expect(pickerAnnouncement("en", r)).toBe(lines.join(" "));
  });
  it("a Supported match hides Phase-2 matches; single Phase-2 matches", () => {
    expect(pickerResults("pound", "en")).toEqual({ kind: "list", codes: ["GBP"] });
    expect(pickerResults("lirası", "tr")).toEqual({ kind: "list", codes: ["TRY"] });
    expect(pickerResults("fas dirhemi", "tr")).toEqual({ kind: "phase2", codes: ["MAD"] });
    expect(pickerResults("lebanese", "en")).toEqual({ kind: "phase2", codes: ["LBP"] });
  });
  it.each(["$", "-", "€"])("only symbols %j → none", (q) => {
    expect(pickerResults(q, "en")).toEqual({ kind: "none" });
  });
  it("Arabic teh marbuta and Persian-keyboard letters", () => {
    expect(pickerResults("ليره", "en")).toEqual({ kind: "list", codes: ["TRY"] });
    expect(pickerResults("ریال", "en")).toEqual({ kind: "list", codes: ["SAR", "QAR", "OMR"] });
  });
  it("none: xyz", () => {
    expect(pickerResults("xyz", "en")).toEqual({ kind: "none" });
  });
  it.each(["", "   "])("empty %j → all 14 Supported Currencies", (q) => {
    const r = pickerResults(q, "en");
    expect(r).toEqual({ kind: "list", codes: SUPPORTED });
    expect(SUPPORTED).toHaveLength(14);
  });
  it("never lists a Phase-2 code as selectable", () => {
    const later = new Set(phase2Currencies().map((c) => c.code));
    for (const c of phase2Currencies()) {
      const r = pickerResults(c.code, "en");
      if (r.kind === "list") expect(r.codes.some((code) => later.has(code))).toBe(false);
    }
  });
});

describe("texts", () => {
  it("count text, EN and TR", () => {
    expect(countText("en", 1)).toBe("1 currency");
    expect(countText("en", 14)).toBe("14 currencies");
    expect(countText("en", 0)).toBe("0 currencies");
    expect(countText("tr", 1)).toBe("1 para birimi");
    expect(countText("tr", 3)).toBe("3 para birimi");
  });
  it("Phase-2 lines name the currency in the Interface Language", () => {
    expect(phase2Lines("en", ["UZS"])).toEqual([
      "Uzbekistani som isn't available yet. We only show currencies with a licensed official source.",
    ]);
    expect(phase2Lines("tr", ["UZS"])).toEqual([
      "Özbekistan somu henüz kullanılamıyor. Yalnızca lisanslı resmî bir kaynağı olan para birimlerini gösteriyoruz.",
    ]);
  });
  it("message and announcement per result kind", () => {
    expect(pickerMessage("en", pickerResults("", "en"))).toEqual([]);
    expect(pickerAnnouncement("en", pickerResults("", "en"))).toBe("14 currencies");
    expect(pickerAnnouncement("en", pickerResults("usd", "en"))).toBe("1 currency");
    expect(pickerAnnouncement("tr", pickerResults("dinar", "tr"))).toBe("3 para birimi");
    expect(pickerMessage("en", pickerResults("xyz", "en"))).toEqual(["No currency found"]);
    expect(pickerMessage("tr", pickerResults("xyz", "tr"))).toEqual(["Para birimi bulunamadı"]);
    expect(pickerAnnouncement("en", pickerResults("UZS", "en"))).toBe(
      "Uzbekistani som isn't available yet. We only show currencies with a licensed official source.",
    );
  });
  it("no exclamation marks in the new labels", () => {
    for (const lang of ["en", "tr"] as const) {
      const all = [countText(lang, 1), countText(lang, 2), ...phase2Lines(lang, ["UZS"]), ...pickerMessage(lang, { kind: "none" })];
      for (const s of all) expect(s).not.toContain("!");
    }
  });
});

describe("nextActive", () => {
  it("moves without wrapping; Home and End", () => {
    expect(nextActive(0, "ArrowDown", 3)).toBe(1);
    expect(nextActive(2, "ArrowDown", 3)).toBe(2);
    expect(nextActive(0, "ArrowUp", 3)).toBe(0);
    expect(nextActive(2, "ArrowUp", 3)).toBe(1);
    expect(nextActive(1, "Home", 3)).toBe(0);
    expect(nextActive(0, "End", 3)).toBe(2);
    expect(nextActive(-1, "ArrowDown", 3)).toBe(0);
    expect(nextActive(-1, "ArrowUp", 3)).toBe(0);
    expect(nextActive(0, "ArrowDown", 0)).toBe(-1);
  });
});
