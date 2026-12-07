import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Render tests for UnofficialTranslationLine.astro (Story 7.4), with astro:content mocked.

type Flags = { factChecked: boolean; languageReviewed: boolean };
const store = vi.hoisted(() => ({
  texts: [] as { id: string; data: Flags; rendered: { html: string } }[],
}));

vi.mock("astro:content", () => ({
  getCollection: async (name: string) =>
    name === "fixed"
      ? store.texts
      : name === "fixedMeta"
        ? [{ id: "translation-notice", data: { required: false, requiresLegal: false, legalReviewed: false } }]
        : [],
}));

const { default: UnofficialTranslationLine } = await import("../../src/components/UnofficialTranslationLine.astro");

const OK: Flags = { factChecked: true, languageReviewed: true };
const DRAFT: Flags = { factChecked: false, languageReviewed: false };
const text = (lang: string, data: Flags = OK) => ({ id: `translation-notice/${lang}`, data, rendered: { html: `<p>${lang} line</p>` } });

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});
beforeEach(() => {
  store.texts = [];
});

describe("UnofficialTranslationLine", () => {
  it.each(["ar", "ru"])("on a %s page shows the reviewed English text, marked lang=en dir=ltr, while %s is a draft", async (lang) => {
    store.texts = [text("tr"), text("en"), text(lang, DRAFT)];
    const html = await container.renderToString(UnofficialTranslationLine, { props: { lang: lang as never } });
    expect(html).toMatch(/<div[^>]*data-unofficial-translation[^>]*>/);
    expect(html).toMatch(/lang="en"/);
    expect(html).toMatch(/dir="ltr"/);
    expect(html).toContain("<p>en line</p>");
    expect(html).not.toContain(`${lang} line`);
  });

  it("shows the reviewed Arabic text natively, right to left", async () => {
    store.texts = [text("tr"), text("en"), text("ar")];
    const html = await container.renderToString(UnofficialTranslationLine, { props: { lang: "ar" as never } });
    expect(html).toMatch(/lang="ar"/);
    expect(html).toMatch(/dir="rtl"/);
    expect(html).toContain("<p>ar line</p>");
  });

  it("fails the build, naming translation-notice, when nothing resolves", async () => {
    store.texts = [text("tr", DRAFT), text("en", DRAFT), text("ar")];
    await expect(container.renderToString(UnofficialTranslationLine, { props: { lang: "ar" as never } })).rejects.toThrow(
      /"translation-notice" has no publishable text for "ar"/,
    );
  });
});
