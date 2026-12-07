import { describe, expect, it } from "vitest";
import {
  buildPageItems,
  nativeLanguagesOf,
  TRUST_PAGE_IDS,
  trustPageCoverageErrors,
  type RawPageText,
} from "../../src/lib/content/page-items";
import { pageMetaId, pageMetaSchema, pageTextId, pageTextSchema } from "../../src/lib/content/schemas";
import { resolveTranslation } from "../../src/lib/content/translation";

// Story 3.1: the trust pages collection (src/content/pages/{id}/meta.yaml + {lang}.md).

const META = { id: "about", data: { requiresLegal: false, legalReviewed: false } };
const text = (lang: string, factChecked: boolean, languageReviewed = factChecked): RawPageText => ({
  id: `about/${lang}`,
  data: { factChecked, languageReviewed },
  body: `${lang} body`,
  rendered: { html: `<p>${lang}</p>` },
});

describe("page schemas and ids", () => {
  it("requires both review flags as booleans and rejects unknown keys", () => {
    expect(pageTextSchema.parse({ factChecked: false, languageReviewed: true })).toEqual({
      factChecked: false,
      languageReviewed: true,
      requiresLegal: false,
      legalReviewed: false,
    });
    expect(pageTextSchema.parse({ factChecked: true, languageReviewed: true, requiresLegal: true })).toMatchObject({
      requiresLegal: true,
      legalReviewed: false,
    });
    expect(pageTextSchema.safeParse({ factChecked: true }).success).toBe(false);
    expect(pageTextSchema.safeParse({ factChecked: "yes", languageReviewed: true }).success).toBe(false);
    expect(pageTextSchema.safeParse({ factChecked: true, languageReviewed: true, title: "x" }).success).toBe(false);
  });

  it("defaults the legal flags and rejects unknown meta keys", () => {
    expect(pageMetaSchema.parse({})).toEqual({ requiresLegal: false, legalReviewed: false });
    expect(pageMetaSchema.safeParse({ required: true }).success).toBe(false);
  });

  it("names entries {id}/{lang} and fails on a non-content language", () => {
    expect(pageTextId({ entry: "about/tr.md" })).toBe("about/tr");
    expect(() => pageTextId({ entry: "about/de.md" })).toThrow(/src\/content\/pages\/about\/de\.md: "de" is not a content language/);
    expect(() => pageTextId({ entry: "about.md" })).toThrow(/expected \{id\}\/\{lang\}\.md/);
    expect(pageMetaId({ entry: "about/meta.yaml" })).toBe("about");
  });
});

describe("buildPageItems() gate and fallback", () => {
  it("publishes only languages with both flags true (native)", () => {
    const [about] = buildPageItems([META], [text("tr", true), text("en", true)]);
    expect(nativeLanguagesOf(about!.item)).toEqual(["tr", "en"]);
    expect(resolveTranslation(about!.item, "en")).toMatchObject({ shownLang: "en", fallback: false });
  });

  it("falls back to TR when EN is missing or unpublished", () => {
    for (const texts of [[text("tr", true)], [text("tr", true), text("en", true, false)]]) {
      const [about] = buildPageItems([META], texts);
      expect(nativeLanguagesOf(about!.item)).toEqual(["tr"]);
      const resolved = resolveTranslation(about!.item, "en");
      expect(resolved).toMatchObject({ shownLang: "tr", fallback: true });
      expect(resolved?.value.html).toBe("<p>tr</p>");
    }
  });

  it("resolves nothing when no language is published", () => {
    const [about] = buildPageItems([META], [text("tr", false), text("en", true, false)]);
    expect(resolveTranslation(about!.item, "tr")).toBeNull();
    expect(resolveTranslation(about!.item, "en")).toBeNull();
  });

  it("needs legalReviewed when the meta requires it", () => {
    const legal = { id: "about", data: { requiresLegal: true, legalReviewed: false } };
    expect(nativeLanguagesOf(buildPageItems([legal], [text("tr", true)])[0]!.item)).toEqual([]);
  });

  describe("the per-file legal flag (Story 7.7, D1)", () => {
    const legal = (legalReviewed: boolean) => ({ id: "about", data: { requiresLegal: true, legalReviewed } });
    const own = (lang: string, legalReviewed: boolean): RawPageText => ({
      ...text(lang, true),
      data: { factChecked: true, languageReviewed: true, requiresLegal: true, legalReviewed },
    });

    it("an ar/ru file with its own requiresLegal publishes only once its own legalReviewed is true", () => {
      const [item] = buildPageItems([legal(true)], [text("tr", true), own("ar", false), own("ru", true)]);
      expect(nativeLanguagesOf(item!.item)).toEqual(["tr", "ru"]);
      expect(resolveTranslation(item!.item, "ar")).toMatchObject({ shownLang: "tr", fallback: true });
    });

    it("a lawyer's review of the item (meta.yaml) alone never publishes an ar/ru file", () => {
      const [item] = buildPageItems([legal(false)], [text("tr", true), own("ar", true)]);
      expect(nativeLanguagesOf(item!.item)).toEqual([]);
    });

    it("throws, naming the file, when an ar or ru file of a legal page lacks its own requiresLegal", () => {
      for (const lang of ["ar", "ru"]) {
        expect(() => buildPageItems([legal(true)], [text("tr", true), text(lang, true)])).toThrow(
          new RegExp(`src/content/pages/about/${lang}\\.md: .*must declare requiresLegal: true`),
        );
      }
      // TR/EN files and non-legal pages need no own flag.
      expect(() => buildPageItems([legal(true)], [text("tr", true), text("en", true)])).not.toThrow();
      expect(() => buildPageItems([META], [text("tr", true), text("ar", true)])).not.toThrow();
    });
  });

  it("throws, naming the file, for a text without meta.yaml or with an empty body", () => {
    expect(() => buildPageItems([], [text("tr", true)])).toThrow(/about\/tr" has no src\/content\/pages\/about\/meta\.yaml/);
    expect(() => buildPageItems([META], [{ ...text("tr", true), body: "  " }])).toThrow(/empty body/);
  });
});

describe("trustPageCoverageErrors()", () => {
  const items = (...texts: RawPageText[]) => new Map(buildPageItems([META], texts).map((p) => [p.id, p.item]));

  it("lists About, Privacy, Terms and Sources & Method as the trust pages so far", () => {
    expect(TRUST_PAGE_IDS).toEqual(["about", "privacy", "terms", "sources"]);
  });

  it("passes when every locale has a native or fallback text", () => {
    expect(trustPageCoverageErrors(items(text("tr", true), text("en", true)), ["tr", "en"], ["about"])).toEqual([]);
    expect(trustPageCoverageErrors(items(text("tr", true)), ["tr", "en"], ["about"])).toEqual([]);
  });

  it("is an error for every locale with nothing published, and for a missing page", () => {
    expect(trustPageCoverageErrors(items(text("tr", false), text("en", false)), ["tr", "en"], ["about"])).toEqual([
      'trust page "about" has no published text for "tr" or its fallbacks (src/content/pages/about/: needs factChecked and languageReviewed)',
      'trust page "about" has no published text for "en" or its fallbacks (src/content/pages/about/: needs factChecked and languageReviewed)',
    ]);
    expect(trustPageCoverageErrors(new Map(), ["tr"])).toEqual([
      'trust page "about" does not exist (no src/content/pages/about/meta.yaml)',
      'trust page "privacy" does not exist (no src/content/pages/privacy/meta.yaml)',
      'trust page "terms" does not exist (no src/content/pages/terms/meta.yaml)',
      'trust page "sources" does not exist (no src/content/pages/sources/meta.yaml)',
    ]);
  });
});
