import { describe, expect, it } from "vitest";
import { learnMetaId, learnMetaSchema, learnTextId, learnTextSchema } from "../../src/lib/content/learn-schemas";

// Strict Learn Article schemas and the entry-id rule (Story 6.1).

const OFFICIAL = { id: "off", kind: "official", title: "Official", url: "https://example.org/a", accessed: "2026-12-01" };
const DATA = { id: "data", kind: "data", title: "Data", outlet: "Example", url: "https://example.org/b", accessed: "2026-12-01" };
const META = { order: 1, sources: [OFFICIAL, DATA] };
const TEXT = { title: "Title", description: "One line.", factChecked: false, languageReviewed: false };
const okMeta = (v: unknown) => learnMetaSchema.safeParse(v).success;
const okText = (v: unknown) => learnTextSchema.safeParse(v).success;

describe("learnMetaSchema", () => {
  it("accepts a minimal meta and fills the defaults", () => {
    expect(learnMetaSchema.parse(META)).toEqual({ ...META, requiresLegal: false, legalReviewed: false, corrections: [] });
  });

  it("accepts charts, the legal flags and corrections", () => {
    expect(
      okMeta({
        ...META,
        charts: [{ series: "cpi-yoy", range: "5y" }, { series: "policy-rate", range: "all" }],
        requiresLegal: true,
        legalReviewed: false,
        corrections: [{ id: "fix-a", date: "2026-11-01" }],
      }),
    ).toBe(true);
  });

  it.each([
    ["order 0", { ...META, order: 0 }],
    ["order 1.5", { ...META, order: 1.5 }],
    ["no order", { sources: META.sources }],
    ["no sources", { ...META, sources: [] }],
    ["duplicate source id", { ...META, sources: [OFFICIAL, { ...DATA, id: "off" }] }],
    ["http source url", { ...META, sources: [{ ...OFFICIAL, url: "http://example.org" }] }],
    ["unknown source kind", { ...META, sources: [{ ...OFFICIAL, kind: "blog" }] }],
    ["non-kebab source id", { ...META, sources: [{ ...OFFICIAL, id: "Off_1" }] }],
    ["extra key on a source", { ...META, sources: [{ ...OFFICIAL, quote: "x" }] }],
    ["unknown chart series", { ...META, charts: [{ series: "usd-try", range: "1y" }] }],
    ["unknown chart range", { ...META, charts: [{ series: "cpi-yoy", range: "10y" }] }],
    ["extra key on a chart", { ...META, charts: [{ series: "cpi-yoy", range: "1y", color: "red" }] }],
    ["string requiresLegal", { ...META, requiresLegal: "yes" }],
    ["extra key", { ...META, excerpt: "copied" }],
    ["bad correction date", { ...META, corrections: [{ id: "fix", date: "2026-02-30" }] }],
  ])("rejects %s", (_name, value) => {
    expect(okMeta(value)).toBe(false);
  });
});

describe("learnTextSchema", () => {
  it("accepts a valid frontmatter", () => {
    expect(okText(TEXT)).toBe(true);
    expect(okText({ ...TEXT, corrections: [{ id: "fix-a", note: "Changed." }] })).toBe(true);
  });

  // Story 7.11 (D3): a file's own legal gate, as fixed texts and trust pages (Story 7.7).
  it("accepts the file's own requiresLegal/legalReviewed, both defaulting to false", () => {
    expect(okText({ ...TEXT, requiresLegal: true, legalReviewed: false })).toBe(true);
    expect(learnTextSchema.parse(TEXT)).toMatchObject({ requiresLegal: false, legalReviewed: false });
  });

  it.each([
    ["no description", { title: "T", factChecked: false, languageReviewed: false }],
    ["empty title", { ...TEXT, title: " " }],
    ['factChecked "yes"', { ...TEXT, factChecked: "yes" }],
    ["extra key", { ...TEXT, image: "a.png" }],
    // Story 7.11 (D3): the file's own legal flags are allowed (below), but only as booleans.
    ["string legalReviewed in the text", { ...TEXT, legalReviewed: "yes" }],
    ["string requiresLegal in the text", { ...TEXT, requiresLegal: "yes" }],
  ])("rejects %s", (_name, value) => {
    expect(okText(value)).toBe(false);
  });
});

describe("Learn entry ids", () => {
  it("maps {id}/{lang}.md and {id}/meta.yaml", () => {
    expect(learnTextId({ entry: "what-moves-a-currency/tr.md" })).toBe("what-moves-a-currency/tr");
    expect(learnMetaId({ entry: "what-moves-a-currency/meta.yaml" })).toBe("what-moves-a-currency");
  });

  it("throws for a non-kebab id or a bad file name", () => {
    expect(() => learnTextId({ entry: "Foo_Bar/en.md" })).toThrow(/not kebab-case/);
    expect(() => learnTextId({ entry: "ok/de.md" })).toThrow(/not a content language/);
    expect(() => learnTextId({ entry: "ok/en.mdx" })).toThrow(/expected \{id\}\/\{lang\}\.md/);
    expect(() => learnMetaId({ entry: "Foo/meta.yaml" })).toThrow(/not kebab-case/);
  });
});
