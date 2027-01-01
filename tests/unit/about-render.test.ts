import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { footerErrors } from "../../scripts/check-dist.mjs";
import { siteConfig } from "../../site.config";

// These cases need a two-language site (or a disabled language).
vi.mock("../../site.config", async () => (await import("../helpers/two-locales")).twoLocales());

// Story 3.1: src/pages/[lang]/about.astro rendered with astro:content mocked: About published in TR
// only, so /en/about/ is a fallback page (I/O matrix "EN fallback").

type Flags = { factChecked: boolean; languageReviewed: boolean };
const OK: Flags = { factChecked: true, languageReviewed: true };
const UNREVIEWED: Flags = { factChecked: true, languageReviewed: false };

vi.mock("astro:content", () => ({
  getCollection: async (name: string) => {
    if (name === "fixed") return [{ id: "disclaimer/tr", data: OK, rendered: { html: "<p>tr disclaimer</p>" } }];
    if (name === "fixedMeta") return [{ id: "disclaimer", data: { required: true, requiresLegal: false, legalReviewed: false } }];
    if (name === "pages") {
      return [
        { id: "about/tr", data: OK, body: "tr", rendered: { html: "<p>Türkçe metin</p>" } },
        { id: "about/en", data: UNREVIEWED, body: "en", rendered: { html: "<p>English draft</p>" } },
      ];
    }
    if (name === "pageMeta") return [{ id: "about", data: { requiresLegal: false, legalReviewed: false } }];
    return [];
  },
}));

const { default: About, getStaticPaths } = await import("../../src/pages/[lang]/about.astro");
const SITE = siteConfig.siteUrl;

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

describe("About page, EN falling back to TR", () => {
  it("builds both locales; EN carries the TR text as a fallback and natives are TR only", async () => {
    const paths = await getStaticPaths();
    expect(paths.map((p) => p.params.lang)).toEqual(["tr", "en"]);
    const en = paths.find((p) => p.params.lang === "en")!;
    expect(en.props.page).toMatchObject({ shownLang: "tr", fallback: true, entry: { lang: "tr" } });
    expect(en.props.natives).toEqual(["tr"]);
  });

  it("renders the Translation notice, the body in lang=tr, canonical to /tr/about/ and no hreflang", async () => {
    const paths = await getStaticPaths();
    const en = paths.find((p) => p.params.lang === "en")!;
    const html = await container.renderToString(About, {
      props: en.props,
      params: { lang: "en" },
      request: new Request("http://localhost/en/about/"),
    });
    expect(html).toContain("data-translation-notice");
    expect(html).toMatch(/<div class="content-page__body" lang="tr" dir="ltr"><p>Türkçe metin<\/p>/);
    expect(html).not.toContain("English draft");
    expect(html).toContain(`<link rel="canonical" href="${SITE}/tr/about/">`);
    expect(html).not.toMatch(/hreflang="(tr|en|x-default)" href=/);
    expect(html).not.toContain(`rel="alternate" hreflang`);
    expect(html).toContain('<h1>About Lira Lens</h1>');
    expect(html).toContain('id="contact"');
    // Footer: About is published (through the fallback) for EN, so the link and #contact link show.
    expect(footerErrors(html, (f: string) => f === "en/about/index.html")).toEqual([]);
  });
});
