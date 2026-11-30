import { describe, expect, it } from "vitest";
import { SOURCES, SOURCE_IDS, sourceById } from "../../src/lib/sources";

/** The licensed sources (NFR-C1). Changing this list needs a licensing review. */
const ALLOWED = ["TCMB_EVDS", "ECB"];

describe("data source registry", () => {
  it("contains exactly TCMB EVDS and ECB", () => {
    expect([...SOURCE_IDS]).toEqual(ALLOWED);
  });

  it("gives every source a label, attribution, license, https URL and dated terms link", () => {
    for (const s of SOURCES) {
      expect(s.label.trim()).not.toBe("");
      expect(s.attribution.trim()).not.toBe("");
      expect(s.license.trim()).not.toBe("");
      expect(new URL(s.url).protocol).toBe("https:");
      expect(new URL(s.termsUrl).protocol).toBe("https:");
      expect(s.termsCheckedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });

  it("looks sources up by id", () => {
    expect(sourceById("ECB").label).toBe("ECB");
  });
});
