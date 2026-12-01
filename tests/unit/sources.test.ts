import { describe, expect, it } from "vitest";
import { SOURCES, SOURCE_IDS, localizedSourceText, sourceById } from "../../src/lib/sources";

/** The licensed sources (NFR-C1). Changing this list needs a licensing review. */
const ALLOWED = ["TCMB_EVDS", "ECB"];

describe("data source registry", () => {
  it("contains exactly TCMB EVDS and ECB", () => {
    expect([...SOURCE_IDS]).toEqual(ALLOWED);
  });

  it("gives every source a label, TR and EN use/attribution/license texts, https URL and dated terms link", () => {
    for (const s of SOURCES) {
      expect(s.label.trim()).not.toBe("");
      for (const text of [s.usedFor, s.attribution, s.license]) {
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
      for (const word of s.label.split(" ")) {
        expect(s.attribution.en).toContain(`(${word})`);
        expect(s.attribution.tr).toContain(`(${word})`);
      }
    }
    // EVDS terms §3: cite the source, pass no extra charge on to users.
    expect(sourceById("TCMB_EVDS").license.en).toMatch(/cited as the source.*no extra charge/);
    // ECB usage policy: free reuse, commercial or not, source quoted, data not modified.
    expect(sourceById("ECB").license.en).toMatch(/free of charge.*commercial.*source is quoted.*not modified/);
  });

  it("names only uses the site has today (no CPI or policy rate yet)", () => {
    for (const s of SOURCES) {
      for (const lang of ["tr", "en"] as const) expect(s.usedFor[lang]).not.toMatch(/CPI|TÜFE|policy rate|politika faizi/i);
    }
  });

  it("localizes registry texts: TR for tr, EN for every other language", () => {
    const text = { tr: "bir", en: "one" };
    expect(localizedSourceText(text, "tr")).toBe("bir");
    for (const lang of ["en", "ar", "ru"] as const) expect(localizedSourceText(text, lang)).toBe("one");
  });

  it("looks sources up by id", () => {
    expect(sourceById("ECB").label).toBe("ECB");
  });
});
