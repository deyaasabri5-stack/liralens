import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { disclaimerErrors } from "../../scripts/check-dist.mjs";

// Render tests for Base.astro's footer and Disclaimer.astro (Story 1.11), with astro:content mocked.

type Flags = { factChecked: boolean; languageReviewed: boolean };
const store = vi.hoisted(() => ({
  texts: [] as { id: string; data: Flags; rendered: { html: string } }[],
  /** Trust pages (Story 3.1): `pages` entries; About's meta.yaml exists whenever this is non-empty. */
  pages: [] as { id: string; data: Flags; rendered: { html: string } }[],
}));

vi.mock("astro:content", () => ({
  getCollection: async (name: string) =>
    name === "fixed"
      ? store.texts
      : name === "fixedMeta"
        ? [{ id: "disclaimer", data: { required: true, requiresLegal: false, legalReviewed: false } }]
        : name === "pages"
          ? store.pages
          : name === "pageMeta"
            ? [{ id: "about", data: { requiresLegal: false, legalReviewed: false } }]
            : [],
}));

const { default: Base } = await import("../../src/layouts/Base.astro");
const { default: Disclaimer } = await import("../../src/components/Disclaimer.astro");

const OK: Flags = { factChecked: true, languageReviewed: true };
const UNREVIEWED: Flags = { factChecked: true, languageReviewed: false };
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
  store.pages = [];
});

/** The markup between `<footer…>` and `</footer>`. */
function footerOf(html: string): string {
  const match = /<footer[^>]*>([\s\S]*)<\/footer>/.exec(html);
  if (!match) throw new Error(`no footer in ${html}`);
  return match[1] as string;
}

const renderBase = (slots: Record<string, string>) =>
  container.renderToString(Base, {
    props: { lang: "en", pageTitle: "t", description: "d" },
    slots: { default: "<h1>x</h1>", ...slots },
    request: new Request("http://localhost/en/"),
  });

describe("Base.astro footer", () => {
  it("puts footer-slot content first inside .shell-width, then the Disclaimer last", async () => {
    const html = await renderBase({ footer: '<p class="slot-content">Footer links</p>' });
    const footer = footerOf(html);
    expect(footer).toMatch(/^\s*<div class="shell-width">\s*<p class="slot-content">Footer links<\/p>\s*<\/div>/);
    expect(footer.indexOf("slot-content")).toBeLessThan(footer.indexOf("data-disclaimer"));
    expect(disclaimerErrors(html)).toEqual([]);
  });

  it("renders no slot wrapper in the footer when the slot is empty", async () => {
    const html = await renderBase({});
    expect(footerOf(html)).not.toContain('<div class="shell-width">');
    expect(disclaimerErrors(html)).toEqual([]);
  });

  it("with About unpublished: no footer links, only the mailto contact line, then the Disclaimer (Story 3.1)", async () => {
    store.pages = [{ id: "about/en", data: UNREVIEWED, rendered: { html: "<p>a</p>" } }];
    const html = await renderBase({});
    const footer = footerOf(html);
    expect(footer).toMatch(/^\s*<div class="footer-nav shell-width" data-footer-links>/);
    expect(footer).not.toContain("data-footer-link=");
    expect(footer).not.toContain("data-footer-contact-link");
    expect(footer).toContain('href="mailto:iletisim@placeholder.invalid"');
    expect(footer.indexOf("data-footer-links")).toBeLessThan(footer.indexOf("data-disclaimer"));
    expect(disclaimerErrors(html)).toEqual([]);
  });

  it("with About published (here only in TR, so EN falls back): the About link and #contact link (Story 3.1)", async () => {
    store.pages = [{ id: "about/tr", data: OK, rendered: { html: "<p>a</p>" } }];
    const html = await renderBase({ footer: "<p>slot</p>" });
    const footer = footerOf(html);
    expect(footer).toContain('<a class="footer-nav__link" href="/en/about/" data-footer-link="about">About &amp; contact</a>');
    expect(footer).toContain('href="/en/about/#contact" data-footer-contact-link>Full contact details</a>');
    expect(footer.indexOf("<p>slot</p>")).toBeLessThan(footer.indexOf("data-footer-links"));
    expect(disclaimerErrors(html)).toEqual([]);
  });
});

describe("Disclaimer.astro", () => {
  it("en: the Turkish block, then the English translation", async () => {
    const html = await container.renderToString(Disclaimer, { props: { lang: "en" } });
    expect(html).toMatch(/<div class="disclaimer__text" lang="tr" dir="ltr"><p>tr disclaimer<\/p>/);
    expect(html).toMatch(/<div class="disclaimer__text" lang="en" dir="ltr"><p>en disclaimer<\/p>/);
    expect(html.indexOf('lang="tr"')).toBeLessThan(html.indexOf('lang="en"'));
    expect(html).toContain('aria-label="Disclaimer"');
  });

  it("en with the English text unpublishable: only the Turkish block, no notice", async () => {
    store.texts = [text("tr"), text("en", UNREVIEWED)];
    const html = await container.renderToString(Disclaimer, { props: { lang: "en" } });
    expect(html.match(/class="disclaimer__text"/g)).toHaveLength(1);
    expect(html).toContain('lang="tr"');
    expect(html).not.toContain("en disclaimer");
    expect(html).not.toContain("data-translation-notice");
  });

  it("tr: only the Turkish block", async () => {
    const html = await container.renderToString(Disclaimer, { props: { lang: "tr" } });
    expect(html.match(/class="disclaimer__text"/g)).toHaveLength(1);
    expect(html).toContain('aria-label="Yasal uyarı"');
  });

  it("throws when the Turkish text is unpublishable", async () => {
    store.texts = [text("tr", UNREVIEWED), text("en")];
    await expect(container.renderToString(Disclaimer, { props: { lang: "en" } })).rejects.toThrow(
      /no publishable Turkish text/,
    );
  });
});
