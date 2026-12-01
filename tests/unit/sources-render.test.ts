import { readFileSync } from "node:fs";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { footerErrors } from "../../scripts/check-dist.mjs";
import { formatRateDate } from "../../src/i18n/format";
import { SOURCES } from "../../src/lib/sources";

// Story 3.4: src/pages/[lang]/sources.astro rendered with astro:content mocked. Default state = the
// fixture build: the page intro is published in TR and EN, the Data Sources prose in neither (Cards
// only). Other states: TR prose only (EN falls back per section), both prose texts published, and the
// page intro published in TR only (EN intro falls back, Cards stay in EN).

type Flags = { factChecked: boolean; languageReviewed: boolean };
const OK: Flags = { factChecked: true, languageReviewed: true };
const UNREVIEWED: Flags = { factChecked: true, languageReviewed: false };
const state = { proseTr: false, proseEn: false, pageEn: true };

vi.mock("astro:content", () => ({
  getCollection: async (name: string) => {
    if (name === "fixed") {
      return [
        { id: "disclaimer/tr", data: OK, rendered: { html: "<p>tr disclaimer</p>" } },
        { id: "sources-data/tr", data: state.proseTr ? OK : UNREVIEWED, rendered: { html: "<p>Kaynak metni</p>" } },
        { id: "sources-data/en", data: state.proseEn ? OK : UNREVIEWED, rendered: { html: "<p>Sources prose</p>" } },
      ];
    }
    if (name === "fixedMeta") {
      return [
        { id: "disclaimer", data: { required: true, requiresLegal: false, legalReviewed: false } },
        { id: "sources-data", data: { required: false, requiresLegal: false, legalReviewed: false } },
      ];
    }
    if (name === "pages") {
      return [
        { id: "about/tr", data: OK, body: "tr", rendered: { html: "<p>Hakkında</p>" } },
        { id: "privacy/tr", data: OK, body: "tr", rendered: { html: "<p>Gizlilik</p>" } },
        { id: "terms/tr", data: OK, body: "tr", rendered: { html: "<p>Koşullar</p>" } },
        { id: "sources/tr", data: OK, body: "tr", rendered: { html: "<p>Kaynaklar girişi</p>" } },
        { id: "sources/en", data: state.pageEn ? OK : UNREVIEWED, body: "en", rendered: { html: "<p>Sources intro</p>" } },
      ];
    }
    if (name === "pageMeta") {
      return [
        { id: "about", data: { requiresLegal: false, legalReviewed: false } },
        { id: "privacy", data: { requiresLegal: true, legalReviewed: true } },
        { id: "terms", data: { requiresLegal: true, legalReviewed: true } },
        { id: "sources", data: { requiresLegal: false, legalReviewed: false } },
      ];
    }
    return [];
  },
}));

const { default: Sources, getStaticPaths } = await import("../../src/pages/[lang]/sources.astro");
const SITE = "https://lira-lens.workers.dev";

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

async function render(lang: "tr" | "en"): Promise<string> {
  const paths = await getStaticPaths();
  const path = paths.find((p) => p.params.lang === lang)!;
  return container.renderToString(Sources, {
    props: path.props,
    params: { lang },
    request: new Request(`http://localhost/${lang}/sources/`),
  });
}

/** Runs `fn` with `over` applied to the mock state, then restores it. */
async function withState(over: Partial<typeof state>, fn: () => Promise<void>): Promise<void> {
  const saved = { ...state };
  Object.assign(state, over);
  try {
    await fn();
  } finally {
    Object.assign(state, saved);
  }
}

/** The HTML of the #data-sources section. */
function section(html: string): string {
  const start = html.indexOf(`<section id="data-sources"`);
  expect(start).toBeGreaterThanOrEqual(0);
  return html.slice(start, html.indexOf("</section>", start) + "</section>".length);
}

/** Each Card's HTML, keyed by its source id. */
function cards(html: string): Map<string, string> {
  return new Map(
    [...html.matchAll(/<article class="source-card"[^>]*data-source-card="([^"]+)"[^>]*>([\s\S]*?)<\/article>/g)].map((m) => [m[1]!, m[2]!]),
  );
}

const unescape = (html: string) => html.replaceAll("&#39;", "'").replaceAll("&amp;", "&").replaceAll("&quot;", '"');

describe("Sources & Method page, fixture state (intro TR+EN, prose unpublished)", () => {
  it("builds TR and EN natively", async () => {
    const paths = await getStaticPaths();
    expect(paths.map((p) => p.params.lang)).toEqual(["tr", "en"]);
    for (const p of paths) {
      expect(p.props.page.fallback).toBe(false);
      expect(p.props.natives).toEqual(["tr", "en"]);
      expect(p.props.prose).toBeNull();
    }
  });

  it("h1, title, intro, canonical and hreflang in TR and EN", async () => {
    for (const [lang, h1, intro] of [
      ["tr", "Kaynaklar ve Yöntem", "Kaynaklar girişi"],
      ["en", "Sources &amp; Method", "Sources intro"],
    ] as const) {
      const html = await render(lang);
      expect(html).toContain(`<h1>${h1}</h1>`);
      expect(html).toContain(`<title>${h1} · Lira Lens</title>`);
      expect(html).toContain(`<p>${intro}</p>`);
      expect(html).not.toContain("data-translation-notice");
      expect(html).toContain(`<link rel="canonical" href="${SITE}/${lang}/sources/">`);
      for (const l of ["tr", "en"]) expect(html).toContain(`hreflang="${l}" href="${SITE}/${l}/sources/"`);
    }
  });

  it("has #data-sources as its only h2 and no unbuilt sections", async () => {
    const html = await render("en");
    expect([...html.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1])).toEqual(["data-sources-heading"]);
    expect(html).toMatch(/<h2 id="data-sources-heading">Data Sources<\/h2>/);
    for (const id of ["calculations", "editorial-rules", "corrections", "outlook-method"]) expect(html).not.toContain(`id="${id}"`);
    expect(html).not.toMatch(/coming soon|yakında/i);
  });

  it("shows no prose block while no prose text is publishable, and still every Card", async () => {
    const html = await render("tr");
    expect(html).not.toContain("data-sources-prose");
    expect(html).not.toContain("Kaynak metni");
    expect([...cards(section(html)).keys()]).toEqual(SOURCES.map((s) => s.id));
  });

  it("Cards equal SOURCES in TR and EN: label, use, attribution, license, terms date and terms link", async () => {
    for (const [lang, labels, hidden] of [
      ["en", ["Used for", "Attribution", "License", "Terms checked on"], "opens in a new tab"],
      ["tr", ["Kullanım amacı", "Kaynak gösterimi", "Lisans", "Koşulların kontrol edildiği tarih"], "yeni sekmede açılır"],
    ] as const) {
      const found = cards(section(await render(lang)));
      expect([...found.keys()]).toEqual(SOURCES.map((s) => s.id));
      for (const s of SOURCES) {
        const card = unescape(found.get(s.id)!);
        expect(card).toMatch(new RegExp(`<h3 id="source-[a-z-]+" class="source-card__title">${s.label}</h3>`));
        expect([...card.matchAll(/<dt>([^<]+)<\/dt>/g)].map((m) => m[1])).toEqual(labels);
        expect([...card.matchAll(/<dd>([^<]+)<\/dd>/g)].map((m) => m[1])).toEqual([s.usedFor[lang], s.attribution[lang], s.license[lang]]);
        expect(card).toContain(`<time datetime="${s.termsCheckedOn}">${formatRateDate(s.termsCheckedOn, lang)}</time>`);
        const link = new RegExp(`<a class="external-link" href="${s.termsUrl.replace(/[.?]/g, "\\$&")}" target="_blank" rel="noopener noreferrer" data-source-terms-link>([\\s\\S]*?)</a>`).exec(card);
        expect(link, s.id).not.toBeNull();
        const name = lang === "en" ? `Terms of use of ${s.label}` : `${s.label} kullanım koşulları`;
        expect(link![1]).toContain(`<span>${name}</span>`);
        expect(link![1]).toContain("icon--external");
        expect(link![1]).toContain(`<span class="visually-hidden"> (${hidden})</span>`);
      }
    }
  });

  it("the footer starts with Sources & Method, and the Disclaimer stays last", async () => {
    const html = await render("en");
    const built = (f: string) => ["en/sources/index.html", "en/about/index.html", "en/privacy/index.html", "en/terms/index.html"].includes(f);
    expect(footerErrors(html, built)).toEqual([]);
    const order = ["sources", "about", "privacy", "terms"].map((id) => html.indexOf(`data-footer-link="${id}"`));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).toMatch(/<a class="footer-nav__link" href="\/en\/sources\/" data-footer-link="sources">\s*Sources &amp; Method\s*<\/a>/);
    expect(html.indexOf('id="disclaimer"')).toBeGreaterThan(html.indexOf('data-footer-link="terms"'));
  });
});

describe("Sources & Method page, Data Sources prose", () => {
  it("native: each language shows its own prose with no notice", async () => {
    await withState({ proseTr: true, proseEn: true }, async () => {
      for (const [lang, text] of [["tr", "Kaynak metni"], ["en", "Sources prose"]] as const) {
        const prose = section(await render(lang));
        expect(prose).toContain("data-sources-prose");
        expect(prose).toContain(`<div class="fixed-text" lang="${lang}" dir="ltr"><p>${text}</p></div>`);
        expect(prose).not.toContain("data-translation-notice");
      }
    });
  });

  it("EN prose unreviewed: /en/ shows the TR prose in a lang=tr block with the notice; Cards stay in EN", async () => {
    await withState({ proseTr: true }, async () => {
      const html = await render("en");
      const prose = section(html);
      expect(prose).toContain("data-translation-notice");
      expect(prose).toContain(`<div class="fixed-text" lang="tr" dir="ltr"><p>Kaynak metni</p></div>`);
      expect(prose).not.toContain("Sources prose");
      // Only the section fell back: the page intro is native and has no notice of its own.
      expect(html.match(/data-translation-notice/g)).toHaveLength(1);
      expect(html.indexOf("data-translation-notice")).toBeGreaterThan(html.indexOf('id="data-sources"'));
      const card = unescape(cards(prose).get("ECB")!);
      expect(card).toContain(`<dd>${SOURCES[1].usedFor.en}</dd>`);
      expect(card).not.toContain(" lang=");
    });
  });
});

describe("Sources & Method page, intro published in TR only", () => {
  it("/en/ shows the TR intro as a fallback (canonical to TR), but the Cards in EN", async () => {
    await withState({ pageEn: false }, async () => {
      const paths = await getStaticPaths();
      expect(paths.find((p) => p.params.lang === "en")!.props.page).toMatchObject({ shownLang: "tr", fallback: true });
      const html = await render("en");
      expect(html).toContain("data-translation-notice");
      expect(html).toMatch(/<div class="content-page__body" lang="tr" dir="ltr"><p>Kaynaklar girişi<\/p>/);
      expect(html).toContain(`<link rel="canonical" href="${SITE}/tr/sources/">`);
      expect(html).toContain("<h1>Sources &amp; Method</h1>");
      expect(unescape(section(html))).toContain(`<dd>${SOURCES[0].license.en}</dd>`);
    });
  });
});

describe("Sources & Method texts (voice and review state)", () => {
  for (const dir of ["src/content/pages/sources", "tests/fixtures/site-pages/sources", "src/content/fixed/sources-data"]) {
    for (const lang of ["tr", "en"]) {
      it(`${dir}/${lang}.md has no exclamation mark and the real draft is unreviewed`, () => {
        const file = readFileSync(new URL(`../../${dir}/${lang}.md`, import.meta.url), "utf8");
        const body = file.split(/^---$/m).slice(2).join("---");
        expect(body.trim()).not.toBe("");
        expect(body).not.toContain("!");
        expect(body).not.toMatch(/^#/m);
        if (dir.startsWith("src/")) expect(file).toMatch(/factChecked: false\nlanguageReviewed: false/);
      });
    }
  }

  it("the Data Sources prose is optional and names the primary, backup and never-used sources", () => {
    const meta = readFileSync(new URL("../../src/content/fixed/sources-data/meta.yaml", import.meta.url), "utf8");
    expect(meta).toMatch(/^required: false$/m);
    const en = readFileSync(new URL("../../src/content/fixed/sources-data/en.md", import.meta.url), "utf8");
    expect(en).toContain("primary source");
    expect(en).toMatch(/ECB.*backup.*cross-check/s);
    expect(en).toContain("TÜİK via TCMB EVDS");
    expect(en).toMatch(/never uses the TCMB today\.xml file, the TCMB kurlar web pages or any API tier that allows only non-commercial use/);
  });
});
