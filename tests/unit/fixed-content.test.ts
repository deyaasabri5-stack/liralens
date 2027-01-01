import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isPublishable } from "../../src/lib/content/gate";

// The review gate and getFixedText/getFixedTextExact (Story 1.11), with astro:content mocked.

type Flags = { factChecked: boolean; languageReviewed: boolean; requiresLegal?: boolean; legalReviewed?: boolean };
type Meta = { required: boolean; requiresLegal: boolean; legalReviewed: boolean; translationsRequireLegal?: boolean };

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
  it("needs the file's own legal review when the file declares requiresLegal (Story 7.7, D1)", () => {
    expect(isPublishable({ ...OK, requiresLegal: true, legalReviewed: false }, plain)).toBe(false);
    expect(isPublishable({ ...OK, requiresLegal: true, legalReviewed: false }, { requiresLegal: true, legalReviewed: true })).toBe(false);
    expect(isPublishable({ ...OK, requiresLegal: true, legalReviewed: true }, { requiresLegal: true, legalReviewed: true })).toBe(true);
    expect(isPublishable({ ...OK, requiresLegal: true, legalReviewed: true }, { requiresLegal: true, legalReviewed: false })).toBe(false);
  });
});

describe("the per-file legal flag on load (Story 7.7, D1)", () => {
  const LEGAL: Meta = { required: false, requiresLegal: true, legalReviewed: true };
  beforeEach(() => {
    store.metas = [{ id: "note", data: LEGAL }];
    store.overlayTexts = [];
    store.overlayMetas = [];
  });

  it("throws, naming the file, when an ar/ru file of a legal item lacks its own requiresLegal", async () => {
    store.texts = [text("note/tr"), text("note/ru")];
    await expect(getFixedText("note", "tr")).rejects.toThrow(/src\/content\/fixed\/note\/ru\.md: .*must declare requiresLegal: true/);
  });

  it("translationsRequireLegal: translations need their own gate while TR/EN publish without a legal review", async () => {
    store.metas = [{ id: "note", data: { required: false, requiresLegal: false, legalReviewed: false, translationsRequireLegal: true } }];
    store.texts = [text("note/tr"), text("note/en"), text("note/ar")];
    await expect(getFixedText("note", "tr")).rejects.toThrow(/src\/content\/fixed\/note\/ar\.md: .*must declare requiresLegal: true/);
    store.texts = [text("note/tr"), text("note/en"), { ...text("note/ar"), data: { ...OK, requiresLegal: true, legalReviewed: false } }];
    expect(await getFixedText("note", "tr")).toMatchObject({ shownLang: "tr", fallback: false });
    expect(await getFixedText("note", "ar")).toMatchObject({ shownLang: "en", fallback: true });
  });

  it("an ar file with its own legal gate falls back until its own legalReviewed is true", async () => {
    store.texts = [text("note/en"), { ...text("note/ar"), data: { ...OK, requiresLegal: true, legalReviewed: false } as Flags }];
    expect(await getFixedText("note", "ar")).toMatchObject({ shownLang: "en", fallback: true });
    store.texts = [text("note/en"), { ...text("note/ar"), data: { ...OK, requiresLegal: true, legalReviewed: true } as Flags }];
    expect(await getFixedText("note", "ar")).toMatchObject({ shownLang: "ar", fallback: false });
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
  it("returns null for a reviewed ar or ru text when neither English nor Turkish is publishable (Story 7.4)", async () => {
    store.texts = [text("note/tr", { factChecked: false, languageReviewed: false }), text("note/ar"), text("note/ru")];
    expect(await getFixedTextExact("note", "ar")).toBeNull();
    expect(await getFixedTextExact("note", "ru")).toBeNull();
    store.texts = [text("note/en"), text("note/ar")];
    expect(await getFixedTextExact("note", "ar")).toEqual({ lang: "ar", html: "<p>note/ar</p>" });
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
    store.texts = [text("note/en")];
    await expect(assertRequiredFixedTexts(["ru"])).resolves.toBeUndefined();
    store.texts = [text("note/en", { factChecked: false, languageReviewed: true })];
    await expect(assertRequiredFixedTexts(["ru"])).rejects.toThrow(/"note" has no publishable text for "ru"/);
  });

  it("a reviewed ar or ru text alone resolves for no language: English or Turkish must be publishable (Story 7.4)", async () => {
    store.texts = [text("note/ru"), text("note/ar")];
    await expect(assertRequiredFixedTexts(["ru"])).rejects.toThrow(/"note" has no publishable text for "ru"/);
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

describe("translation-notice texts (Story 7.4)", () => {
  // The real texts were reviewed on 2027-01-01 (docs/language-review.md). In the fixture overlay only the fixture overlay's TR/EN
  // copies are, so the fixture build has the line.
  const flagsOf = (path: string) => {
    const front = readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), "utf8").split("---")[1] ?? "";
    return {
      factChecked: /^factChecked:\s*true\s*$/m.test(front),
      languageReviewed: /^languageReviewed:\s*true\s*$/m.test(front),
    };
  };

  it.each(["tr", "en", "ar", "ru"])("src/content/fixed/translation-notice/%s.md is reviewed (2027-01-01)", (lang) => {
    expect(flagsOf(`src/content/fixed/translation-notice/${lang}.md`)).toEqual({ factChecked: true, languageReviewed: true });
  });

  it.each(["ar", "ru"])("the fixture overlay's %s.md stays unreviewed", (lang) => {
    expect(flagsOf(`tests/fixtures/site-fixed/translation-notice/${lang}.md`)).toEqual({
      factChecked: false,
      languageReviewed: false,
    });
  });

  it.each(["tr", "en", "ar", "ru"])("the fixture overlay's %s.md body equals the draft's", (lang) => {
    const body = (path: string) =>
      readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), "utf8")
        .replace(/^---\n[\s\S]*?\n---\n/, "")
        .trim();
    expect(body(`tests/fixtures/site-fixed/translation-notice/${lang}.md`)).toBe(body(`src/content/fixed/translation-notice/${lang}.md`));
    expect(body(`src/content/fixed/translation-notice/${lang}.md`)).not.toBe("");
  });

  it("is optional, so an unreviewed text never breaks a TR/EN-only build", () => {
    const meta = readFileSync(fileURLToPath(new URL("../../src/content/fixed/translation-notice/meta.yaml", import.meta.url)), "utf8");
    expect(meta).toMatch(/^required:\s*false\s*$/m);
  });
});
