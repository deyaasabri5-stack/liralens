import { describe, expect, it } from "vitest";
import { fixedMetaId, fixedMetaSchema, fixedTextId, fixedTextSchema } from "../../src/lib/content/schemas";

// The fixed-text schemas and file-name rule used by src/content.config.ts (Story 1.11).

describe("fixedTextSchema", () => {
  it("accepts both review flags as booleans and defaults the file's own legal flags to false (Story 7.7)", () => {
    expect(fixedTextSchema.parse({ factChecked: true, languageReviewed: false })).toEqual({
      factChecked: true,
      languageReviewed: false,
      requiresLegal: false,
      legalReviewed: false,
    });
    expect(fixedTextSchema.parse({ factChecked: true, languageReviewed: true, requiresLegal: true, legalReviewed: false })).toMatchObject({
      requiresLegal: true,
      legalReviewed: false,
    });
    expect(fixedTextSchema.safeParse({ factChecked: true, languageReviewed: true, requiresLegal: "yes" }).success).toBe(false);
  });

  it("rejects a missing flag, a non-boolean and an unknown key", () => {
    expect(fixedTextSchema.safeParse({ factChecked: true }).success).toBe(false);
    expect(fixedTextSchema.safeParse({ factChecked: "yes", languageReviewed: true }).success).toBe(false);
    expect(fixedTextSchema.safeParse({ factChecked: true, languageReviewed: true, reviewed: true }).success).toBe(false);
  });
});

describe("fixedMetaSchema", () => {
  it("defaults the legal flags to false", () => {
    expect(fixedMetaSchema.parse({ required: true })).toEqual({
      required: true,
      requiresLegal: false,
      legalReviewed: false,
      translationsRequireLegal: false,
    });
    expect(fixedMetaSchema.parse({ required: true, translationsRequireLegal: true }).translationsRequireLegal).toBe(true);
  });

  it("rejects an unknown key such as a misspelt requireLegal, and a missing required", () => {
    expect(fixedMetaSchema.safeParse({ required: true, requireLegal: true }).success).toBe(false);
    expect(fixedMetaSchema.safeParse({}).success).toBe(false);
  });
});

describe("fixedTextId()", () => {
  it.each(["tr", "en", "ar", "ru"])("accepts x/%s.md", (lang) => {
    expect(fixedTextId({ entry: `x/${lang}.md` })).toBe(`x/${lang}`);
  });

  it("throws for a language outside the table, naming the file", () => {
    expect(() => fixedTextId({ entry: "x/de.md" })).toThrow(/x\/de\.md: "de" is not a content language/);
    expect(() => fixedTextId({ entry: "x/TR.md" })).toThrow(/not a content language/);
  });

  it("throws for a path that is not {id}/{lang}.md", () => {
    expect(() => fixedTextId({ entry: "a/b/tr.md" })).toThrow(/expected \{id\}\/\{lang\}\.md/);
  });

  it("fixedMetaId gives the folder name", () => {
    expect(fixedMetaId({ entry: "disclaimer/meta.yaml" })).toBe("disclaimer");
  });
});
