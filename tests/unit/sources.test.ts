import { describe, expect, it } from "vitest";
import { RATE_SOURCE_IDS, SOURCES, SOURCE_IDS, localizedSourceText, sourceById, sourceLabel } from "../../src/lib/sources";

/** The licensed sources (NFR-C1). Changing this list needs a licensing review. */
const ALLOWED = ["TCMB_EVDS", "ECB", "TCMB_SURVEY", "TUIK_EVDS"];

describe("data source registry", () => {
  it("contains exactly TCMB EVDS, ECB, the TCMB Survey of Market Participants and TÜİK via TCMB EVDS", () => {
    expect([...SOURCE_IDS]).toEqual(ALLOWED);
  });

  it("lets Rates come only from TCMB EVDS and ECB, never the survey (Story 5.7) or TÜİK CPI (Story 6.4)", () => {
    expect([...RATE_SOURCE_IDS]).toEqual(["TCMB_EVDS", "ECB"]);
    for (const id of RATE_SOURCE_IDS) expect(ALLOWED).toContain(id);
  });

  it("gives every source a label, TR and EN use/attribution/license texts, https URL and dated terms link", () => {
    for (const s of SOURCES) {
      for (const text of [s.label, s.usedFor, s.attribution, s.license]) {
        for (const lang of ["tr", "en"] as const) {
          expect(text[lang].trim(), `${s.id} ${lang}`).not.toBe("");
          expect(text[lang], `${s.id} ${lang}`).not.toContain("!");
        }
      }
      expect(new URL(s.url).protocol).toBe("https:");
      expect(new URL(s.termsUrl).protocol).toBe("https:");
      expect(s.termsCheckedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("credits each source by its label and names the license condition it relies on (Story 3.4)", () => {
    for (const s of SOURCES) {
      expect(s.attribution.en).toMatch(/^Source: /);
      expect(s.attribution.tr).toMatch(/^Kaynak: /);
      // Acronyms ("TCMB", "EVDS", "ECB", "TÜİK") appear in brackets in both languages; the rest of the
      // label ("Survey of Market Participants", "via") appears as written in the EN attribution.
      const words = s.label.en.split(" ");
      const acronym = (w: string) => /^\p{Lu}+$/u.test(w);
      for (const word of words.filter(acronym)) {
        expect(s.attribution.en).toContain(`(${word})`);
        expect(s.attribution.tr).toContain(`(${word})`);
      }
      const rest = words.filter((w) => !acronym(w)).join(" ");
      if (rest !== "") expect(s.attribution.en).toContain(rest);
    }
    expect(sourceById("TCMB_SURVEY").attribution.en).toMatch(/\(TCMB\).*Survey of Market Participants/);
    // EVDS terms §3: cite the source, pass no extra charge on to users.
    expect(sourceById("TCMB_EVDS").license.en).toMatch(/cited as the source.*no extra charge/);
    // ECB usage policy: free reuse, commercial or not, source quoted, data not modified.
    expect(sourceById("ECB").license.en).toMatch(/free of charge.*commercial.*source is quoted.*not modified/);
  });

  it("names the Learn charts each source feeds (Story 6.4): CPI from TÜİK, the policy rate from TCMB EVDS, nothing else", () => {
    const tuik = sourceById("TUIK_EVDS");
    expect(tuik.label).toEqual({
      en: "TÜİK via TCMB EVDS",
      tr: "TÜİK (TCMB EVDS üzerinden)",
      ar: "بيانات TÜİK عبر TCMB EVDS",
      ru: "TÜİK (через TCMB EVDS)",
    });
    expect(tuik.usedFor.en).toMatch(/CPI.*Learn inflation chart/);
    expect(tuik.usedFor.tr).toMatch(/TÜFE/);
    expect(tuik.attribution.en).toMatch(/Turkish Statistical Institute \(TÜİK\).*via.*\(EVDS\)/);
    const evds = sourceById("TCMB_EVDS");
    expect(evds.usedFor.en).toMatch(/policy rate.*Learn policy rate chart/);
    expect(evds.usedFor.tr).toMatch(/politika faizi/);
    for (const s of SOURCES) {
      for (const lang of ["tr", "en"] as const) {
        if (s.id !== "TUIK_EVDS") expect(s.usedFor[lang]).not.toMatch(/CPI|TÜFE/i);
        if (s.id !== "TCMB_EVDS") expect(s.usedFor[lang]).not.toMatch(/policy rate|politika faizi/i);
      }
    }
  });

  it("localizes registry texts: TR for tr, EN for every other language", () => {
    const text = { tr: "bir", en: "one" };
    expect(localizedSourceText(text, "tr")).toBe("bir");
    for (const lang of ["en", "ar", "ru"] as const) expect(localizedSourceText(text, lang)).toBe("one");
  });

  it("looks sources up by id", () => {
    expect(sourceById("ECB").label.en).toBe("ECB");
    expect(sourceById("TCMB_SURVEY").label.en).toBe("TCMB Survey of Market Participants");
  });

  it("gives each source label in the page language, in all four languages (Story 7.2)", () => {
    expect(sourceLabel("TUIK_EVDS", "tr")).toBe("TÜİK (TCMB EVDS üzerinden)");
    expect(sourceLabel("TUIK_EVDS", "en")).toBe("TÜİK via TCMB EVDS");
    expect(sourceLabel("TUIK_EVDS", "ar")).toBe("بيانات TÜİK عبر TCMB EVDS");
    expect(sourceLabel("TUIK_EVDS", "ru")).toBe("TÜİK (через TCMB EVDS)");
    for (const lang of ["tr", "en", "ar", "ru"] as const) expect(sourceLabel("TCMB_EVDS", lang)).toBe("TCMB EVDS");
    for (const s of SOURCES) for (const lang of ["ar", "ru"] as const) expect(s.label[lang].trim()).not.toBe("");
  });

  it("claims no ECB cross-check and no shown survey panel; the survey label is Turkish on TR pages (fact-check 2026-12-08)", () => {
    for (const lang of ["tr", "en"] as const) {
      expect(sourceById("ECB").usedFor[lang]).not.toMatch(/cross-check|çapraz/i);
    }
    expect(sourceById("ECB").usedFor.en).toBe("A backup for days when TCMB EVDS has no Rate.");
    expect(sourceLabel("TCMB_SURVEY", "tr")).toBe("TCMB Piyasa Katılımcıları Anketi");
    expect(sourceLabel("TCMB_SURVEY", "en")).toBe("TCMB Survey of Market Participants");
    expect(sourceById("TCMB_SURVEY").usedFor.en).toMatch(/median year-end USD\/TRY/);
    expect(sourceById("TCMB_SURVEY").usedFor.en).toMatch(/not shown on the site at present/);
    expect(sourceById("TCMB_SURVEY").usedFor.tr).toMatch(/şu anda sitede gösterilmeyen/);
  });

  it("points the survey and TÜİK CPI at the EVDS pages they are delivered through (no invented URLs)", () => {
    const evds = sourceById("TCMB_EVDS");
    for (const id of ["TCMB_SURVEY", "TUIK_EVDS"] as const) {
      const s = sourceById(id);
      expect(s.url).toBe(evds.url);
      expect(s.termsUrl).toBe(evds.termsUrl);
      expect(s.termsCheckedOn).toBe(evds.termsCheckedOn);
    }
    expect(sourceById("TUIK_EVDS").license.en).toMatch(/cited as the source.*no extra charge/);
  });
});
