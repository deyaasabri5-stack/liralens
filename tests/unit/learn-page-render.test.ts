import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it, vi } from "vitest";

// Story 6.1: src/pages/[lang]/learn/[id].astro rendered with astro:content mocked. "both" is published
// in TR and EN with a correction; "en-only" falls back to EN on /tr/; "draft" has no page.

type Flags = { factChecked: boolean; languageReviewed: boolean };
const OK: Flags = { factChecked: true, languageReviewed: true };
const NO: Flags = { factChecked: false, languageReviewed: false };

const SOURCES = [
  { id: "off", kind: "official", title: "Official report", outlet: "Bank", url: "https://example.org/off", accessed: "2026-11-02" },
  { id: "data", kind: "data", title: "Data series", url: "https://example.org/data?a=1&b=2", accessed: "2026-11-03" },
];
const meta = (order: number, corrections: { id: string; date: string }[] = []) => ({
  order,
  sources: SOURCES,
  requiresLegal: false,
  legalReviewed: false,
  corrections,
});
const BODY = '<p>Claim <a href="#src-off">one</a>.</p>\n<h2 id="part">Part</h2>\n<p>Claim <a href="#src-data">two</a>.</p>';
const text = (id: string, flags: Flags, title: string, corrections: { id: string; note: string }[] = []) => ({
  id,
  data: { ...flags, title, description: `${title} description`, corrections },
  body: "x",
  rendered: { html: BODY },
});

/** Story 6.3: whether the Outlook pages (the outlook-explanation fixed text) and Sources & Method are built. */
const built = vi.hoisted(() => ({ outlook: false, sources: false }));
const LINKS_BODY =
  '<p>Claim <a href="#src-off">one</a> and <a href="#src-data">two</a>. The <a href="#page-outlook-usd-try">USD/TRY Outlook</a> ' +
  'and <a href="#page-sources">Sources &amp; Method</a>.</p>';

vi.mock("astro:content", () => ({
  getCollection: async (name: string) => {
    const fixedMeta = { required: false, requiresLegal: false, legalReviewed: false };
    if (name === "fixed") {
      return [
        { id: "disclaimer/tr", data: OK, rendered: { html: "<p>tr disclaimer</p>" } },
        ...(built.outlook ? [{ id: "outlook-explanation/en", data: OK, rendered: { html: "<p>explanation</p>" } }] : []),
      ];
    }
    if (name === "fixedMeta") {
      return [
        { id: "disclaimer", data: { ...fixedMeta, required: true } },
        { id: "outlook-explanation", data: fixedMeta },
      ];
    }
    if (name === "pages") return built.sources ? [{ id: "sources/en", data: OK, body: "en", rendered: { html: "<p>Sources</p>" } }] : [];
    if (name === "pageMeta") return built.sources ? [{ id: "sources", data: { requiresLegal: false, legalReviewed: false } }] : [];
    if (name === "learnMeta") {
      return [
        { id: "both", data: meta(1, [{ id: "fix", date: "2026-11-20" }]) },
        { id: "en-only", data: meta(2) },
        { id: "draft", data: meta(3) },
        { id: "bad-cite", data: meta(4) },
        { id: "links", data: meta(5) },
        { id: "bad-page", data: meta(6) },
      ];
    }
    if (name === "learn") {
      return [
        text("both/tr", OK, "Türkçe başlık", [{ id: "fix", note: "Bir cümle düzeltildi." }]),
        text("both/en", OK, "English title", [{ id: "fix", note: "A sentence was fixed." }]),
        text("en-only/en", OK, "Only English"),
        text("en-only/tr", NO, "Taslak"),
        text("draft/en", NO, "Draft"),
        { ...text("bad-cite/en", OK, "Bad citation"), rendered: { html: '<p><a href="#src-nope">x</a></p>' } },
        { ...text("links/en", OK, "Page links"), rendered: { html: LINKS_BODY } },
        { ...text("bad-page/en", OK, "Bad page link"), rendered: { html: '<p><a href="#src-off">x</a> <a href="#page-nope">y</a></p>' } },
      ];
    }
    return [];
  },
}));

const { default: LearnPage, getStaticPaths } = await import("../../src/pages/[lang]/learn/[id].astro");
const SITE = "https://lira-lens.workers.dev";

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

const render = async (lang: string, id: string) => {
  const p = (await getStaticPaths()).find((x) => x.params.lang === lang && x.params.id === id)!;
  return container.renderToString(LearnPage, {
    props: p.props,
    params: p.params,
    request: new Request(`http://localhost/${lang}/learn/${id}/`),
  });
};

describe("Learn Article page", () => {
  it("builds both published Articles in both languages, never the draft", async () => {
    const paths = await getStaticPaths();
    expect(paths.map((p) => `${p.params.lang}/${p.params.id}`).sort()).toEqual([
      "en/bad-cite",
      "en/bad-page",
      "en/both",
      "en/en-only",
      "en/links",
      "tr/bad-cite",
      "tr/bad-page",
      "tr/both",
      "tr/en-only",
      "tr/links",
    ]);
    expect(paths.find((p) => p.params.id === "both")!.props.natives).toEqual(["tr", "en"]);
    expect(paths.find((p) => p.params.id === "en-only")!.props.natives).toEqual(["en"]);
  });

  it("EN: one h1, title, description, correction, citations, Sources rows, Report an error last", async () => {
    const html = await render("en", "both");
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toMatch(/<h1 class="learn-article__title"[^>]*>English title<\/h1>/);
    expect(html).toContain("<title>English title · Lira Lens</title>");
    expect(html).toMatch(/<meta name="description" content="English title description">/);
    expect(html).toContain("Corrected on 20 Nov 2026: A sentence was fixed.");
    expect(html.indexOf("data-correction-notes")).toBeLessThan(html.indexOf("data-learn-body"));
    expect(html).toContain(
      '<a href="https://example.org/off" target="_blank" rel="noopener noreferrer" class="cite">one<span aria-hidden="true" class="cite__mark">↗</span><span class="visually-hidden"> (opens in a new tab)</span></a>',
    );
    expect(html).toContain('href="https://example.org/data?a=1&#38;b=2"');
    expect(html).not.toContain('href="#src-');
    expect(html).toMatch(/<h2 class="learn-article__sources-title"[^>]*>Sources<\/h2>/);
    const rows = [...html.matchAll(/<li class="event-sources__item" data-source-id="([^"]+)"/g)].map((m) => m[1]);
    expect(rows).toEqual(["off", "data"]);
    expect(html).toContain("Accessed 2 Nov 2026");
    expect(html).toContain('<span class="event-sources__outlet">Bank</span>');
    expect(html).not.toContain("data-translation-notice");
    expect(html).toContain(`<link rel="canonical" href="${SITE}/en/learn/both/">`);
    expect(html).toMatch(/hreflang="tr" href="https:\/\/lira-lens\.workers\.dev\/tr\/learn\/both\/"/);
    // Report an error is after the article, the last element of the page content.
    expect(html.indexOf("data-report-error")).toBeGreaterThan(html.indexOf("data-learn-sources"));
    expect(html).toMatch(/<\/article>\s*<p class="report-error">[\s\S]*?<\/p>\s*<\/div>/);
  });

  it("TR: labels and the correction in Turkish", async () => {
    const html = await render("tr", "both");
    expect(html).toMatch(/>Kaynaklar<\/h2>/);
    expect(html).toContain("Erişim: 2 Kasım 2026");
    expect(html).toContain("(yeni sekmede açılır)");
    expect(html).toContain("Bir cümle düzeltildi.");
  });

  it("TR falling back to EN: notice, lang/dir on the content, canonical to EN, no hreflang", async () => {
    const html = await render("tr", "en-only");
    expect(html).toContain("data-translation-notice");
    expect(html).toMatch(/<h1 class="learn-article__title" lang="en" dir="ltr">Only English<\/h1>/);
    expect(html).toMatch(/<div class="learn-article__body" lang="en" dir="ltr" data-learn-body>/);
    // The citation's hidden text is in the language of the text it sits in.
    expect(html).toContain("(opens in a new tab)");
    expect(html).toContain(`<link rel="canonical" href="${SITE}/en/learn/en-only/">`);
    expect(html).not.toContain('rel="alternate" hreflang');
    expect(html).toMatch(/>Kaynaklar<\/h2>/);
  });

  it("fails the build when a #src- citation was not rewritten, naming the Article and language", async () => {
    await expect(render("tr", "bad-cite")).rejects.toThrow(/Learn bad-cite \(en\): a #src- citation was not rewritten/);
  });

  it("Story 6.3: page links resolve for the requested language while the target is built, same tab", async () => {
    built.outlook = true;
    built.sources = true;
    try {
      for (const lang of ["en", "tr"]) {
        // On /tr/ the text falls back to EN, but the links point at the Turkish pages.
        const html = await render(lang, "links");
        expect(html).toContain(`The <a href="/${lang}/outlook/usd/">USD/TRY Outlook</a> and <a href="/${lang}/sources/">Sources &amp; Method</a>.`);
        expect(html).not.toContain("#page-");
      }
    } finally {
      built.outlook = false;
      built.sources = false;
    }
  });

  it("Story 6.3: a page link whose target is not built renders as plain text", async () => {
    built.sources = true;
    try {
      const html = await render("en", "links");
      expect(html).toContain('The USD/TRY Outlook and <a href="/en/sources/">Sources &amp; Method</a>.');
    } finally {
      built.sources = false;
    }
    const none = await render("en", "links");
    expect(none).toContain("The USD/TRY Outlook and Sources &amp; Method.");
    expect(none).not.toContain("#page-");
  });

  it("Story 6.3: fails the build on an unknown #page- key, naming the Article", async () => {
    await expect(render("en", "bad-page")).rejects.toThrow(/Learn bad-page \(en\): a #page- link was not resolved/);
  });
});
