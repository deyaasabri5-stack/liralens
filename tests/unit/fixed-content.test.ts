import { beforeEach, describe, expect, it, vi } from "vitest";
import { isPublishable } from "../../src/lib/content/gate";

// The review gate and getFixedText/getFixedTextExact (Story 1.11), with astro:content mocked.

type Flags = { factChecked: boolean; languageReviewed: boolean };
type Meta = { required: boolean; requiresLegal: boolean; legalReviewed: boolean };

const store = vi.hoisted(() => ({
  texts: [] as { id: string; data: Flags; rendered?: { html: string } }[],
  metas: [] as { id: string; data: Meta }[],
  overlayTexts: [] as { id: string; data: Flags; rendered?: { html: string } }[],
  overlayMetas: [] as { id: string; data: Meta }[],
}));

vi.mock("astro:content", () => ({
  getCollection: async (name: string) =>
    ({ fixed: store.texts, fixedMeta: store.metas, fixedOverlay: store.overlayTexts, fixedOverlayMeta: store.overlayMetas })[name] ?? [],
}));

const { assertRequiredFixedTexts, getFixedText, getFixedTextExact } = await import("../../src/lib/content/fixed");

const OK: Flags = { factChecked: true, languageReviewed: true };
const REQUIRED: Meta = { required: true, requiresLegal: false, legalReviewed: false };
const text = (id: string, data: Flags = OK) => ({ id, data, rendered: { html: `<p>${id}</p>` } });

describe("isPublishable()", () => {
  const plain = { requiresLegal: false, legalReviewed: false };
  it("needs both review flags", () => {
    expect(isPublishable(OK, plain)).toBe(true);
    expect(isPublishable({ factChecked: false, languageReviewed: true }, plain)).toBe(false);
    expect(isPublishable({ factChecked: true, languageReviewed: false }, plain)).toBe(false);
  });
  it("needs the legal review when the item requires one", () => {
    expect(isPublishable(OK, { requiresLegal: true, legalReviewed: false })).toBe(false);
    expect(isPublishable(OK, { requiresLegal: true, legalReviewed: true })).toBe(true);
  });
});

describe("getFixedText()", () => {
  beforeEach(() => {
    store.texts = [];
    store.metas = [{ id: "note", data: REQUIRED }];
  });

  it("both published: the requested language", async () => {
    store.texts = [text("note/tr"), text("note/en")];
    expect(await getFixedText("note", "en")).toEqual({
      value: { publishable: true, lang: "en", html: "<p>note/en</p>" },
      shownLang: "en",
      fallback: false,
    });
  });

  it("factChecked: false hides that language and the fallback applies", async () => {
    store.texts = [text("note/tr"), text("note/en", { factChecked: false, languageReviewed: true })];
    expect(await getFixedText("note", "en")).toMatchObject({ shownLang: "tr", fallback: true });
    expect(await getFixedTextExact("note", "en")).toBeNull();
  });

  it("a missing legal review hides every language of an item that requires one", async () => {
    store.metas = [{ id: "note", data: { required: false, requiresLegal: true, legalReviewed: false } }];
    store.texts = [text("note/tr"), text("note/en")];
    expect(await getFixedText("note", "tr")).toBeNull();
  });

  it("ar: only tr exists, so tr is shown via en → tr", async () => {
    store.texts = [text("note/tr")];
    expect(await getFixedText("note", "ar")).toMatchObject({ shownLang: "tr", fallback: true });
  });

  it("required and nothing publishable: throws naming the id", async () => {
    store.texts = [text("note/tr", { factChecked: true, languageReviewed: false })];
    await expect(getFixedText("note", "en")).rejects.toThrow(/Required fixed text "note"/);
  });

  it("optional and nothing publishable: null", async () => {
    store.metas = [{ id: "note", data: { ...REQUIRED, required: false } }];
    expect(await getFixedText("note", "en")).toBeNull();
  });

  it("throws for an unknown id and for a text without meta.yaml", async () => {
    await expect(getFixedText("nope", "en")).rejects.toThrow(/"nope" does not exist/);
    store.texts = [text("orphan/tr")];
    await expect(getFixedText("note", "tr")).rejects.toThrow(/"orphan" has no .*meta\.yaml/);
  });
});

describe("getFixedTextExact()", () => {
  beforeEach(() => {
    store.metas = [{ id: "note", data: REQUIRED }];
    store.texts = [text("note/tr")];
  });

  it("returns the language's own publishable entry, never a fallback", async () => {
    expect(await getFixedTextExact("note", "tr")).toEqual({ lang: "tr", html: "<p>note/tr</p>" });
    expect(await getFixedTextExact("note", "en")).toBeNull();
  });
});

describe("assertRequiredFixedTexts()", () => {
  beforeEach(() => {
    store.metas = [
      { id: "note", data: REQUIRED },
      { id: "extra", data: { ...REQUIRED, required: false } },
    ];
    store.texts = [text("note/tr"), text("note/en", { factChecked: false, languageReviewed: true })];
  });

  it("passes when every required item resolves for every enabled locale (fallback counts)", async () => {
    await expect(assertRequiredFixedTexts()).resolves.toBeUndefined();
  });

  it("ignores optional items with nothing publishable", async () => {
    store.texts.push(text("extra/tr", { factChecked: false, languageReviewed: false }));
    await expect(assertRequiredFixedTexts()).resolves.toBeUndefined();
  });

  it("throws naming the id when a required item resolves for no language", async () => {
    store.texts = [text("note/tr", { factChecked: true, languageReviewed: false })];
    await expect(assertRequiredFixedTexts()).rejects.toThrow(/Required fixed text "note"/);
  });

  it("checks each language it is given", async () => {
    store.texts = [text("note/ru")];
    await expect(assertRequiredFixedTexts(["ru"])).resolves.toBeUndefined();
    await expect(assertRequiredFixedTexts(["tr"])).rejects.toThrow(/"note" has no publishable text for "tr"/);
  });
});

describe("the LL_FIXED_DIR overlay (Story 5.5)", () => {
  const OPTIONAL: Meta = { required: false, requiresLegal: false, legalReviewed: false };
  const DRAFT: Flags = { factChecked: false, languageReviewed: false };
  beforeEach(() => {
    store.metas = [
      { id: "note", data: OPTIONAL },
      { id: "other", data: OPTIONAL },
    ];
    store.texts = [text("note/en", DRAFT), text("note/tr", DRAFT), text("other/en")];
    store.overlayTexts = [];
    store.overlayMetas = [];
  });

  it("an overlay item replaces its id; other ids are unchanged", async () => {
    expect(await getFixedText("note", "en")).toBeNull();
    store.overlayMetas = [{ id: "note", data: OPTIONAL }];
    store.overlayTexts = [{ id: "note/en", data: OK, rendered: { html: "<p>overlay</p>" } }];
    expect(await getFixedText("note", "en")).toEqual({
      value: { publishable: true, lang: "en", html: "<p>overlay</p>" },
      shownLang: "en",
      fallback: false,
    });
    // The whole item is replaced: the base tr draft is gone, so tr falls back to the overlay en.
    expect(await getFixedTextExact("note", "tr")).toBeNull();
    expect(await getFixedText("other", "en")).toEqual({
      value: { publishable: true, lang: "en", html: "<p>other/en</p>" },
      shownLang: "en",
      fallback: false,
    });
  });

  it("an overlay text without its overlay meta.yaml fails, naming the overlay directory", async () => {
    store.overlayTexts = [text("note/en")];
    await expect(getFixedText("note", "en")).rejects.toThrow(/has no LL_FIXED_DIR\/note\/meta\.yaml/);
  });
});
