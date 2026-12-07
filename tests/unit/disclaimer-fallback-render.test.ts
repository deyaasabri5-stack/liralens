import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Story 7.7 (D2): the Disclaimer on Arabic and Russian pages, with astro:content mocked and the
// test-only fixture locales enabled (as in the e2e fixture build), so the notice's links resolve.

vi.hoisted(() => {
  process.env.PUBLIC_LL_FIXTURE_LOCALES = "ar,ru";
});

type Flags = { factChecked: boolean; languageReviewed: boolean; requiresLegal?: boolean; legalReviewed?: boolean };
const store = vi.hoisted(() => ({
  texts: [] as { id: string; data: Flags; rendered: { html: string } }[],
}));

vi.mock("astro:content", () => ({
  getCollection: async (name: string) =>
    name === "fixed"
      ? [...store.texts, { id: "translation-notice/en", data: { factChecked: true, languageReviewed: true }, rendered: { html: "<p>line</p>" } }]
      : name === "fixedMeta"
        ? [
            { id: "disclaimer", data: { required: true, requiresLegal: false, legalReviewed: false, translationsRequireLegal: true } },
            { id: "translation-notice", data: { required: false, requiresLegal: false, legalReviewed: false } },
          ]
        : [],
}));

const { disclaimerErrors } = await import("../../scripts/check-dist.mjs");
const { default: Base } = await import("../../src/layouts/Base.astro");
const { default: Disclaimer } = await import("../../src/components/Disclaimer.astro");

const OK: Flags = { factChecked: true, languageReviewed: true };
const UNREVIEWED: Flags = { factChecked: true, languageReviewed: false };
/** A translation's flags: the Disclaimer's meta sets translationsRequireLegal, so each declares its own legal gate (D1). */
const LEGAL_DONE: Flags = { ...OK, requiresLegal: true, legalReviewed: true };
const LEGAL_PENDING: Flags = { ...OK, requiresLegal: true, legalReviewed: false };
const DRAFT: Flags = { factChecked: false, languageReviewed: false, requiresLegal: true, legalReviewed: false };
const text = (lang: string, data: Flags = OK) => ({
  id: `disclaimer/${lang}`,
  data,
  rendered: { html: `<p>${lang} disclaimer</p>` },
});

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});
beforeEach(() => {
  store.texts = [text("tr"), text("en")];
});

/** The markup between `<footer…>` and `</footer>`. */
function footerOf(html: string): string {
  const match = /<footer[^>]*>([\s\S]*)<\/footer>/.exec(html);
  if (!match) throw new Error(`no footer in ${html}`);
  return match[1] as string;
}

describe("on Arabic and Russian pages (Story 7.7, D2)", () => {
  const render = (lang: "ar" | "ru") =>
    container.renderToString(Disclaimer, { props: { lang, pagePath: `/${lang}/about/` } });
  const blocks = (html: string) => [...html.matchAll(/<div class="disclaimer__text" lang="([^"]*)" dir="([^"]*)">([\s\S]*?)<\/div>/g)].map((m) => m.slice(1));

  for (const lang of ["ar", "ru"] as const) {
    it(`${lang} publishable: the Turkish block, then the ${lang} translation, no notice`, async () => {
      store.texts = [text("tr"), text("en"), text(lang, LEGAL_DONE)];
      const html = await render(lang);
      expect(blocks(html)).toEqual([
        ["tr", "ltr", "<p>tr disclaimer</p>"],
        [lang, lang === "ar" ? "rtl" : "ltr", `<p>${lang} disclaimer</p>`],
      ]);
      expect(html).not.toContain("data-translation-notice");
    });

    it(`${lang} unpublishable: the Turkish block, the notice, then English marked lang="en" dir="ltr"`, async () => {
      store.texts = [text("tr"), text("en"), text(lang, { ...UNREVIEWED, requiresLegal: true })];
      const html = await render(lang);
      expect(blocks(html)).toEqual([
        ["tr", "ltr", "<p>tr disclaimer</p>"],
        ["en", "ltr", "<p>en disclaimer</p>"],
      ]);
      expect(html).not.toContain(`${lang} disclaimer`);
      const notice = html.indexOf("data-translation-notice");
      expect(notice).toBeGreaterThan(html.indexOf('lang="tr"'));
      expect(notice).toBeLessThan(html.indexOf("<p>en disclaimer</p>"));
      // The notice links to the next language of the chain, Turkish, at the same page.
      expect(html).toContain(`href="/tr/about/"`);
    });

    it(`${lang} reviewed but its own legal review pending (the real state after language review): English with the notice`, async () => {
      store.texts = [text("tr"), text("en"), text(lang, LEGAL_PENDING)];
      const html = await render(lang);
      expect(blocks(html)).toEqual([
        ["tr", "ltr", "<p>tr disclaimer</p>"],
        ["en", "ltr", "<p>en disclaimer</p>"],
      ]);
      expect(html).toContain("data-translation-notice");
      expect(html).not.toContain(`${lang} disclaimer`);
    });

    it(`${lang} reviewed without its own requiresLegal: the build fails, naming the file`, async () => {
      store.texts = [text("tr"), text("en"), text(lang)];
      await expect(render(lang)).rejects.toThrow(new RegExp(`disclaimer/${lang}\\.md: .*must declare requiresLegal: true`));
    });

    it(`${lang} with no file at all: falls back to English the same way`, async () => {
      store.texts = [text("tr"), text("en")];
      const html = await render(lang);
      expect(blocks(html).map(([l]) => l)).toEqual(["tr", "en"]);
      expect(html).toContain("data-translation-notice");
    });

    it(`${lang} and English both unpublishable: only the Turkish block, no notice`, async () => {
      store.texts = [text("tr"), text("en", UNREVIEWED), text(lang, DRAFT)];
      const html = await render(lang);
      expect(blocks(html)).toEqual([["tr", "ltr", "<p>tr disclaimer</p>"]]);
      expect(html).not.toContain("data-translation-notice");
      expect(html).not.toContain("en disclaimer");
    });
  }

  it("a Base page in Arabic keeps the Disclaimer last in the footer with the fallback notice inside it", async () => {
    store.texts = [text("tr"), text("en"), text("ar", DRAFT)];
    const html = await container.renderToString(Base, {
      props: { lang: "ar", pageTitle: "t", description: "d", natives: ["tr", "en", "ar"] },
      slots: { default: "<h1>x</h1>" },
      request: new Request("http://localhost/ar/"),
    });
    expect(disclaimerErrors(html)).toEqual([]);
    const footer = footerOf(html);
    expect(footer.indexOf("data-translation-notice")).toBeGreaterThan(footer.indexOf("data-disclaimer"));
    expect(footer).toContain('href="/tr/"');
  });
});
