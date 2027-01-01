import { readFileSync } from "node:fs";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { footerErrors } from "../../scripts/check-dist.mjs";
import { REQUIRED_NATIVE } from "../../src/lib/content/page-items";
import { SOURCES } from "../../src/lib/sources";
import en from "../../src/i18n/en.json";
import tr from "../../src/i18n/tr.json";
import { siteConfig } from "../../site.config";

// These cases need a two-language site (or a disabled language).
vi.mock("../../site.config", async () => (await import("../helpers/two-locales")).twoLocales());

// Story 3.3: src/pages/[lang]/terms.astro rendered with astro:content mocked. Terms is
// legal-reviewed and published in TR only, so /en/terms/ is a fallback page (I/O matrix "TR only").
// Other mock states: EN only (TR falls back to EN, no build failure: Terms is not in REQUIRED_NATIVE),
// a published `sources` page (the Sources & Method link appears), and a [PLACEHOLDER] text.

type Flags = { factChecked: boolean; languageReviewed: boolean };
const OK: Flags = { factChecked: true, languageReviewed: true };
const UNREVIEWED: Flags = { factChecked: true, languageReviewed: false };
const state = { enOnly: false, sources: false, placeholder: false };

vi.mock("astro:content", () => ({
  getCollection: async (name: string) => {
    if (name === "fixed") return [{ id: "disclaimer/tr", data: OK, rendered: { html: "<p>tr disclaimer</p>" } }];
    if (name === "fixedMeta") return [{ id: "disclaimer", data: { required: true, requiresLegal: false, legalReviewed: false } }];
    if (name === "pages") {
      return [
        { id: "about/tr", data: OK, body: "tr", rendered: { html: "<p>Hakkında</p>" } },
        { id: "privacy/tr", data: OK, body: "tr", rendered: { html: "<p>Gizlilik</p>" } },
        {
          id: "terms/tr",
          data: state.enOnly ? UNREVIEWED : OK,
          body: "tr",
          rendered: { html: state.placeholder ? "<p>[PLACEHOLDER] mahkeme</p>" : "<p>Koşullar metni</p>" },
        },
        { id: "terms/en", data: state.enOnly ? OK : UNREVIEWED, body: "en", rendered: { html: "<p>English terms</p>" } },
        ...(state.sources ? [{ id: "sources/tr", data: OK, body: "tr", rendered: { html: "<p>Kaynaklar</p>" } }] : []),
      ];
    }
    if (name === "pageMeta") {
      return [
        { id: "about", data: { requiresLegal: false, legalReviewed: false } },
        { id: "privacy", data: { requiresLegal: true, legalReviewed: true } },
        { id: "terms", data: { requiresLegal: true, legalReviewed: true } },
        ...(state.sources ? [{ id: "sources", data: { requiresLegal: false, legalReviewed: false } }] : []),
      ];
    }
    return [];
  },
}));

const { default: Terms, getStaticPaths } = await import("../../src/pages/[lang]/terms.astro");
const SITE = siteConfig.siteUrl;

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

async function render(lang: "tr" | "en"): Promise<string> {
  const paths = await getStaticPaths();
  const path = paths.find((p) => p.params.lang === lang)!;
  return container.renderToString(Terms, {
    props: path.props,
    params: { lang },
    request: new Request(`http://localhost/${lang}/terms/`),
  });
}

/** The HTML of `<section id="{id}" …>…</section>`. */
function section(html: string, id: string): string {
  const start = html.indexOf(`<section id="${id}"`);
  expect(start, id).toBeGreaterThanOrEqual(0);
  return html.slice(start, html.indexOf("</section>", start) + "</section>".length);
}

describe("Terms page, TR published, EN falling back to TR", () => {
  it("builds both locales; EN carries the TR text as a fallback and natives are TR only", async () => {
    const paths = await getStaticPaths();
    expect(paths.map((p) => p.params.lang)).toEqual(["tr", "en"]);
    const en = paths.find((p) => p.params.lang === "en")!;
    expect(en.props.page).toMatchObject({ shownLang: "tr", fallback: true, entry: { lang: "tr" } });
    expect(en.props.natives).toEqual(["tr"]);
  });

  it("TR: h1, title, body, both sections, canonical and hreflang for TR only", async () => {
    const html = await render("tr");
    expect(html).toContain("<h1>Kullanım Koşulları</h1>");
    expect(html).toContain("<title>Kullanım Koşulları · Lira Lens</title>");
    expect(html).toContain("<p>Koşullar metni</p>");
    expect(html).not.toContain("data-translation-notice");
    for (const id of ["not-advice", "data-sources"]) expect(html).toContain(`id="${id}"`);
    expect(html).toContain(`<link rel="canonical" href="${SITE}/tr/terms/">`);
    expect(html).toContain(`hreflang="tr" href="${SITE}/tr/terms/"`);
    expect(html).not.toContain(`hreflang="en" href="${SITE}/en/terms/"`);
  });

  it("EN: the Translation notice, the body in lang=tr, canonical to /tr/terms/ and no hreflang", async () => {
    const html = await render("en");
    expect(html).toContain("<h1>Terms of use</h1>");
    expect(html).toContain("<title>Terms of use · Lira Lens</title>");
    expect(html).toContain("data-translation-notice");
    expect(html).toMatch(/<div class="content-page__body" lang="tr" dir="ltr"><p>Koşullar metni<\/p>/);
    expect(html).not.toContain("English terms");
    expect(html).toContain(`<link rel="canonical" href="${SITE}/tr/terms/">`);
    expect(html).not.toContain(`rel="alternate" hreflang`);
  });

  it("#not-advice links to the page's own Disclaimer (#disclaimer, the last element) without copying it", async () => {
    for (const [lang, sentence] of [
      ["en", "Nothing on Lira Lens is investment advice, and the full wording is in the "],
      ["tr", "Lira Lens'teki hiçbir içerik yatırım danışmanlığı değildir; tam metin bu sayfanın sonundaki "],
    ] as const) {
      const html = await render(lang);
      const notAdvice = section(html, "not-advice");
      expect(notAdvice).toMatch(/<h2 id="not-advice-heading">/);
      const links = [...notAdvice.matchAll(/<a [^>]*href="([^"]*)"/g)].map((m) => m[1]);
      expect(links).toEqual(["#disclaimer"]);
      expect(notAdvice.replaceAll("&#39;", "'")).toContain(sentence);
      expect(notAdvice).not.toContain("tr disclaimer");
      // The target exists once and is the last element of the footer, after the terms sections.
      expect(html.match(/id="disclaimer"/g)).toHaveLength(1);
      expect(html.indexOf('id="disclaimer"')).toBeGreaterThan(html.indexOf('id="data-sources"'));
      expect(html.slice(html.indexOf('id="disclaimer"'))).toMatch(/^[^]*<\/section>\s*<\/footer>/);
    }
  });

  it("#data-sources lists exactly SOURCES, in order, each an external link with icon and hidden text", async () => {
    for (const [lang, hidden] of [["en", "opens in a new tab"], ["tr", "yeni sekmede açılır"]] as const) {
      const sources = section(await render(lang), "data-sources");
      const ids = [...sources.matchAll(/data-source="([^"]+)"/g)].map((m) => m[1]);
      expect(ids).toEqual(SOURCES.map((s) => s.id));
      for (const s of SOURCES) {
        // Matched inside the source's own item: TCMB_SURVEY shares the EVDS url (Story 5.7).
        const link = new RegExp(
          `<li data-source="${s.id}"[^>]*>\\s*<a class="external-link" href="${s.url}" target="_blank" rel="noopener noreferrer"[^>]*>([\\s\\S]*?)</a>`,
        ).exec(sources);
        expect(link, s.id).not.toBeNull();
        expect(link![1]).toContain(`<span>${s.label[lang]}</span>`);
        expect(link![1]).toContain("icon--external");
        expect(link![1]).toContain(`<span class="visually-hidden"> (${hidden})</span>`);
      }
    }
  });

  it("renders no Sources & Method link while no sources page is published", async () => {
    for (const lang of ["tr", "en"] as const) {
      const html = await render(lang);
      expect(html).not.toContain("data-sources-page-link");
      expect(html).not.toContain(`/${lang}/sources/`);
    }
  });

  it("the footer links About, Privacy, then Terms, and the Disclaimer stays last", async () => {
    const html = await render("en");
    const built = (f: string) => ["en/about/index.html", "en/privacy/index.html", "en/terms/index.html"].includes(f);
    expect(footerErrors(html, built)).toEqual([]);
    const order = ["about", "privacy", "terms"].map((id) => html.indexOf(`data-footer-link="${id}"`));
    expect(order.every((i) => i > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
});

describe("Terms page, Sources & Method published (Story 3.4 turns this on)", () => {
  it("links /{lang}/sources/#data-sources from #data-sources", async () => {
    state.sources = true;
    try {
      for (const lang of ["tr", "en"] as const) {
        const sources = section(await render(lang), "data-sources");
        expect(sources).toMatch(new RegExp(`<a class="trust-section__link" href="/${lang}/sources/#data-sources" data-sources-page-link>`));
      }
    } finally {
      state.sources = false;
    }
  });
});

describe("Terms page, EN published without TR", () => {
  it("builds; /tr/terms/ falls back to EN (Terms is not a required-native page)", async () => {
    expect(REQUIRED_NATIVE).not.toHaveProperty("terms");
    state.enOnly = true;
    try {
      const paths = await getStaticPaths();
      expect(paths.map((p) => p.params.lang)).toEqual(["tr", "en"]);
      const tr = paths.find((p) => p.params.lang === "tr")!;
      expect(tr.props.page).toMatchObject({ shownLang: "en", fallback: true });
      const html = await render("tr");
      expect(html).toContain("data-translation-notice");
      expect(html).toMatch(/<div class="content-page__body" lang="en" dir="ltr"><p>English terms<\/p>/);
    } finally {
      state.enOnly = false;
    }
  });
});

describe("Terms page, published text still holding [PLACEHOLDER]", () => {
  it("fails the build, naming the language file", async () => {
    state.placeholder = true;
    try {
      await expect(getStaticPaths()).rejects.toThrow(/src\/content\/pages\/terms\/tr\.md is published but still holds \[PLACEHOLDER\] text/);
    } finally {
      state.placeholder = false;
    }
  });
});

describe("Terms.notAdvice label", () => {
  it("holds exactly one {link} placeholder in every locale", () => {
    for (const [lang, dict] of Object.entries({ en, tr })) {
      expect(dict["Terms.notAdvice"].split("{link}"), lang).toHaveLength(2);
    }
  });
});

describe("Terms texts (voice)", () => {
  for (const dir of ["src/content/pages/terms", "tests/fixtures/site-pages/terms"]) {
    for (const lang of ["tr", "en"]) {
      it(`${dir}/${lang}.md has no exclamation mark and no placeholder, and the real draft is unreviewed`, () => {
        const file = readFileSync(new URL(`../../${dir}/${lang}.md`, import.meta.url), "utf8");
        const body = file.split(/^---$/m).slice(2).join("---");
        expect(body.trim()).not.toBe("");
        expect(body).not.toContain("!");
        expect(body).not.toMatch(/\[placeholder\]/i);
        if (dir.startsWith("src/")) expect(file).toMatch(/factChecked: false\nlanguageReviewed: false/);
      });
    }
  }

  it("the real meta.yaml needs a legal review that has not happened", () => {
    const meta = readFileSync(new URL("../../src/content/pages/terms/meta.yaml", import.meta.url), "utf8");
    expect(meta).toMatch(/^requiresLegal: true$/m);
    expect(meta).toMatch(/^legalReviewed: false$/m);
  });
});
