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

vi.mock("astro:content", () => ({
  getCollection: async (name: string) => {
    if (name === "fixed") return [{ id: "disclaimer/tr", data: OK, rendered: { html: "<p>tr disclaimer</p>" } }];
    if (name === "fixedMeta") return [{ id: "disclaimer", data: { required: true, requiresLegal: false, legalReviewed: false } }];
    if (name === "learnMeta") {
      return [
        { id: "both", data: meta(1, [{ id: "fix", date: "2026-11-20" }]) },
        { id: "en-only", data: meta(2) },
        { id: "draft", data: meta(3) },
        { id: "bad-cite", data: meta(4) },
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
      "en/both",
      "en/en-only",
      "tr/bad-cite",
      "tr/both",
      "tr/en-only",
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
});
