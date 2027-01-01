import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { siteConfig } from "../../site.config";

// These cases need a two-language site (or a disabled language).
vi.mock("../../site.config", async () => (await import("../helpers/two-locales")).twoLocales());

// Story 6.2: src/pages/[lang]/learn/index.astro rendered with astro:content mocked. "first" (order 1)
// is published in TR and EN, "en-only" (order 2) falls back to EN on /tr/, "tr-only" (order 3) falls
// back to TR on /en/; "draft" and "legal" are never listed. `EMPTY` switches to no published Article.

type Flags = { factChecked: boolean; languageReviewed: boolean };
const OK: Flags = { factChecked: true, languageReviewed: true };
const NO: Flags = { factChecked: false, languageReviewed: false };

const SOURCES = [{ id: "off", kind: "official", title: "Official report", url: "https://example.org/off", accessed: "2026-11-02" }];
const meta = (order: number, legal = false) => ({ order, sources: SOURCES, requiresLegal: legal, legalReviewed: false, corrections: [] });
const text = (id: string, flags: Flags, title: string) => ({
  id,
  data: { ...flags, title, description: `${title} description`, corrections: [] },
  body: "x",
  rendered: { html: '<p>Claim <a href="#src-off">one</a>.</p>' },
});

const state = { empty: false, sources: true };

vi.mock("astro:content", () => ({
  getCollection: async (name: string) => {
    if (name === "fixed") return [{ id: "disclaimer/tr", data: OK, rendered: { html: "<p>tr disclaimer</p>" } }];
    if (name === "fixedMeta") return [{ id: "disclaimer", data: { required: true, requiresLegal: false, legalReviewed: false } }];
    if (name === "pages") return state.sources ? [{ id: "sources/en", data: OK, body: "en", rendered: { html: "<p>Sources</p>" } }] : [];
    if (name === "pageMeta") return state.sources ? [{ id: "sources", data: { requiresLegal: false, legalReviewed: false } }] : [];
    if (state.empty) return [];
    if (name === "learnMeta") {
      return [
        // Listed out of order: the index sorts by `order`.
        { id: "tr-only", data: meta(3) },
        { id: "first", data: meta(1) },
        { id: "en-only", data: meta(2) },
        { id: "draft", data: meta(4) },
        { id: "legal", data: meta(5, true) },
      ];
    }
    if (name === "learn") {
      return [
        text("first/tr", OK, "Birinci"),
        text("first/en", OK, "First"),
        text("en-only/en", OK, "Only English"),
        text("en-only/tr", NO, "Taslak"),
        text("tr-only/tr", OK, "Sadece Türkçe"),
        text("draft/en", NO, "Draft"),
        text("legal/en", OK, "Legal pending"),
        text("legal/tr", OK, "Hukuk bekliyor"),
      ];
    }
    return [];
  },
}));

const { default: LearnIndex, getStaticPaths } = await import("../../src/pages/[lang]/learn/index.astro");
const SITE = siteConfig.siteUrl;

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});
beforeEach(() => {
  state.empty = false;
  state.sources = true;
});

const render = (lang: "tr" | "en") =>
  container.renderToString(LearnIndex, {
    props: { lang },
    params: { lang },
    request: new Request(`http://localhost/${lang}/learn/`),
  });

const cardIds = (html: string) => [...html.matchAll(/data-learn-card="([^"]+)"/g)].map((m) => m[1]);
const cardHrefs = (html: string) => [...html.matchAll(/<a class="learn-card" href="([^"]+)"/g)].map((m) => m[1]);

describe("Learn index page", () => {
  it("is built once per enabled language", () => {
    expect(getStaticPaths().map((p) => p.params.lang)).toEqual(["tr", "en"]);
  });

  it("EN: h1, title, description, cards in order with hrefs and h2 titles; unpublished not listed", async () => {
    const html = await render("en");
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toMatch(/<h1 class="learn-index__title"[^>]*>Learn<\/h1>/);
    expect(html).toContain("<title>Learn · Lira Lens</title>");
    expect(html).toMatch(/<meta name="description" content="Short, sourced explainers[^"]*">/);
    expect(cardIds(html)).toEqual(["first", "en-only", "tr-only"]);
    expect(cardHrefs(html)).toEqual(["/en/learn/first/", "/en/learn/en-only/", "/en/learn/tr-only/"]);
    expect(html).toMatch(/<h2 class="learn-card__title"[^>]*>\s*First\s*<\/h2>/);
    expect(html).toContain("First description");
    expect(html).not.toContain("Draft");
    expect(html).not.toContain("Legal pending");
    expect(html).not.toContain("data-learn-empty");
    // Each card is one link with a trailing (decorative) chevron.
    expect(html.match(/<svg class="icon icon--chevron learn-card__chevron"[^>]*aria-hidden="true"/g)).toHaveLength(3);
    // The index exists in every language: canonical to itself, hreflang to both.
    expect(html).toContain(`<link rel="canonical" href="${SITE}/en/learn/">`);
    expect(html).not.toContain('name="robots"');
    expect(html).toContain(`hreflang="tr" href="${SITE}/tr/learn/"`);
    // The nav's Learn item is shown (the index lists an Article) and current here.
    expect(html).toMatch(/<a class="nav-bar__link" href="\/en\/learn\/" aria-current="page">/);
  });

  it("marks a fallback Article with the shown language and a tag naming it in itself", async () => {
    const en = await render("en");
    // "tr-only" on /en/: Turkish text, tag "Türkçe" with lang="tr"; native cards carry no lang.
    expect(en).toMatch(/<h2 class="learn-card__title" lang="tr" dir="ltr">\s*Sadece Türkçe\s*<\/h2>/);
    expect(en).toMatch(/<span class="learn-card__tag" lang="tr" dir="ltr" data-learn-lang-tag>\s*Türkçe\s*<\/span>/);
    expect(en).toMatch(/<p class="learn-card__description" lang="tr" dir="ltr">\s*Sadece Türkçe description/);
    expect(en).toMatch(/<h2 class="learn-card__title">\s*First\s*<\/h2>/);
    expect(en.match(/data-learn-lang-tag/g)).toHaveLength(1);

    const tr = await render("tr");
    expect(cardIds(tr)).toEqual(["first", "en-only", "tr-only"]);
    expect(cardHrefs(tr)).toEqual(["/tr/learn/first/", "/tr/learn/en-only/", "/tr/learn/tr-only/"]);
    expect(tr).toContain("<title>Öğren · Lira Lens</title>");
    expect(tr).toMatch(/<h2 class="learn-card__title" lang="en" dir="ltr">\s*Only English\s*<\/h2>/);
    expect(tr).toMatch(/<span class="learn-card__tag" lang="en" dir="ltr" data-learn-lang-tag>\s*In English\s*<\/span>/);
    expect(tr.match(/data-learn-lang-tag/g)).toHaveLength(1);
  });

  it("with no published Article: the empty state with Home and Sources & Method links, no list", async () => {
    state.empty = true;
    const en = await render("en");
    expect(en).toContain("data-learn-empty");
    expect(en).toContain("<p>Articles are on the way.</p>");
    expect(en).toMatch(/<a class="home-links__link" href="\/en\/" data-learn-empty-link="home">\s*<span>Home<\/span>/);
    expect(en).toMatch(/<a class="home-links__link" href="\/en\/sources\/" data-learn-empty-link="sources">\s*<span>Sources &amp; Method<\/span>/);
    expect(en).not.toContain("data-learn-list");
    expect(en).not.toContain("<h2");
    // A thin page: noindex, no canonical (so out of the sitemap).
    expect(en).toMatch(/<meta name="robots" content="noindex/);
    expect(en).not.toContain('rel="canonical"');
    // An empty index is never advertised in the nav.
    expect(en).not.toContain('class="nav-bar__link" href="/en/learn/"');
    const tr = await render("tr");
    expect(tr).toContain("<p>Yazılar hazırlanıyor.</p>");
    // Sources & Method falls back to EN on /tr/: still a built page, so still linked.
    expect(tr).toMatch(/href="\/tr\/sources\/" data-learn-empty-link="sources"/);
  });

  it("empty state: no Sources & Method link while that page is not published (never a dead link)", async () => {
    state.empty = true;
    state.sources = false;
    const en = await render("en");
    expect(en).toContain('data-learn-empty-link="home"');
    expect(en).not.toContain('data-learn-empty-link="sources"');
    expect(en).not.toContain('href="/en/sources/"');
  });
});
