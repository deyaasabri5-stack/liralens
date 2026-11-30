import { describe, expect, it } from "vitest";
import { t, type MessageKey } from "../../src/i18n/t";
import type { Locale } from "../../site.config";

describe("t()", () => {
  it("returns the label in each language", () => {
    expect(t("en", "Placeholder.comingSoon")).toBe(
      "Lira Lens will soon be here to show official lira rates, each with its source and date.",
    );
    expect(t("tr", "Placeholder.comingSoon")).toBe(
      "Lira Lens, resmî kurları kaynağı ve tarihiyle göstermek için yakında burada olacak.",
    );
  });

  it("throws on a missing key and never returns the raw key", () => {
    expect(() => t("en", "Nope.x" as MessageKey)).toThrow(/missing i18n key "Nope.x"/);
  });

  it("does not resolve inherited object properties as keys", () => {
    expect(() => t("en", "toString" as MessageKey)).toThrow(/missing i18n key/);
  });

  it("throws for a locale without a dictionary", () => {
    expect(() => t("ar" as Locale, "Site.name")).toThrow(/no dictionary for locale "ar"/);
  });
});
