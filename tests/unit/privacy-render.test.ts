import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { footerErrors } from "../../scripts/check-dist.mjs";
import { siteConfig } from "../../site.config";
import { PREF_KEYS } from "../../src/lib/prefs";
import { PROCESSORS } from "../../src/lib/processors";

// These cases need a two-language site (or a disabled language).
vi.mock("../../site.config", async () => (await import("../helpers/two-locales")).twoLocales());

// Story 3.2: src/pages/[lang]/privacy.astro rendered with astro:content mocked. Privacy is
// legal-reviewed and published in TR only, so /en/privacy/ is a fallback page (I/O matrix "TR only");
// a second mock state (`state.enOnly`) publishes EN without TR, which must fail the build.

type Flags = { factChecked: boolean; languageReviewed: boolean };
const OK: Flags = { factChecked: true, languageReviewed: true };
const UNREVIEWED: Flags = { factChecked: true, languageReviewed: false };
const state = { enOnly: false, placeholder: false };

vi.mock("astro:content", () => ({
  getCollection: async (name: string) => {
    if (name === "fixed") return [{ id: "disclaimer/tr", data: OK, rendered: { html: "<p>tr disclaimer</p>" } }];
    if (name === "fixedMeta") return [{ id: "disclaimer", data: { required: true, requiresLegal: false, legalReviewed: false } }];
    if (name === "pages") {
      return [
        { id: "about/tr", data: OK, body: "tr", rendered: { html: "<p>Hakkında</p>" } },
        { id: "privacy/tr", data: state.enOnly ? UNREVIEWED : OK, body: "tr", rendered: { html: state.placeholder ? "<p>[Placeholder] süre</p>" : "<p>Gizlilik metni</p>" } },
        { id: "privacy/en", data: state.enOnly ? OK : UNREVIEWED, body: "en", rendered: { html: "<p>English draft</p>" } },
      ];
    }
    if (name === "pageMeta") {
      return [
        { id: "about", data: { requiresLegal: false, legalReviewed: false } },
        { id: "privacy", data: { requiresLegal: true, legalReviewed: true } },
      ];
    }
    return [];
  },
}));

const { default: Privacy, getStaticPaths } = await import("../../src/pages/[lang]/privacy.astro");
const SITE = siteConfig.siteUrl;

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

async function render(lang: "tr" | "en"): Promise<string> {
  const paths = await getStaticPaths();
  const path = paths.find((p) => p.params.lang === lang)!;
  return container.renderToString(Privacy, {
    props: path.props,
    params: { lang },
    request: new Request(`http://localhost/${lang}/privacy/`),
  });
}

describe("Privacy page, TR published, EN falling back to TR", () => {
  it("builds both locales; EN carries the TR text as a fallback and natives are TR only", async () => {
    const paths = await getStaticPaths();
    expect(paths.map((p) => p.params.lang)).toEqual(["tr", "en"]);
    const en = paths.find((p) => p.params.lang === "en")!;
    expect(en.props.page).toMatchObject({ shownLang: "tr", fallback: true, entry: { lang: "tr" } });
    expect(en.props.natives).toEqual(["tr"]);
  });

  it("TR: h1, title, body, the three sections, canonical and hreflang for TR only", async () => {
    const html = await render("tr");
    expect(html).toContain("<h1>Gizlilik ve Aydınlatma Metni</h1>");
    expect(html).toContain("<title>Gizlilik · Lira Lens</title>");
    expect(html).toContain("<p>Gizlilik metni</p>");
    expect(html).not.toContain("data-translation-notice");
    for (const id of ["controller", "device-storage", "processors"]) expect(html).toContain(`id="${id}"`);
    expect(html).toContain(`<link rel="canonical" href="${SITE}/tr/privacy/">`);
    expect(html).toContain(`hreflang="tr" href="${SITE}/tr/privacy/"`);
    expect(html).not.toContain(`hreflang="en" href="${SITE}/en/privacy/"`);
  });

  it("EN: the Translation notice, the body in lang=tr, canonical to /tr/privacy/ and no hreflang", async () => {
    const html = await render("en");
    expect(html).toContain("<h1>Privacy</h1>");
    expect(html).toContain("<title>Privacy · Lira Lens</title>");
    expect(html).toContain("data-translation-notice");
    expect(html).toMatch(/<div class="content-page__body" lang="tr" dir="ltr"><p>Gizlilik metni<\/p>/);
    expect(html).not.toContain("English draft");
    expect(html).toContain(`<link rel="canonical" href="${SITE}/tr/privacy/">`);
    expect(html).not.toContain(`rel="alternate" hreflang`);
  });

  it("the controller section shows the site.config.ts contact details", async () => {
    const html = await render("en");
    const controller = html.slice(html.indexOf('id="controller"'), html.indexOf('id="device-storage"'));
    const c = siteConfig.contact;
    const escape = (v: string) => v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll("'", "&#39;").replaceAll('"', "&quot;");
    for (const value of [c.name, c.residence, c.phone, c.hosting.name, c.hosting.address]) expect(controller).toContain(escape(value));
    expect(controller).toContain(`href="mailto:${c.email}"`);
  });

  it("lists every PREF_KEYS key in <code> with its label", async () => {
    const html = await render("en");
    const storage = html.slice(html.indexOf('id="device-storage"'), html.indexOf('id="processors"'));
    for (const key of Object.values(PREF_KEYS)) {
      expect(storage).toContain(`data-storage-key="${key}"`);
      expect(storage).toContain(`<code dir="ltr">${key}</code>`);
    }
    expect(storage).toContain("The language you chose for the site");
  });

  it("lists every processor with an external policy link: new tab, noopener noreferrer, icon and hidden text", async () => {
    for (const [lang, hidden] of [["en", "opens in a new tab"], ["tr", "yeni sekmede açılır"]] as const) {
      const html = await render(lang);
      const section = html.slice(html.indexOf('id="processors"'));
      for (const p of PROCESSORS) {
        expect(section).toContain(`data-processor="${p.id}"`);
        const link = new RegExp(`<a class="external-link" href="${p.policyUrl}" target="_blank" rel="noopener noreferrer"[^>]*>([\\s\\S]*?)</a>`).exec(section);
        expect(link, p.id).not.toBeNull();
        expect(link![1]).toContain("icon--external");
        expect(link![1]).toContain(`<span class="visually-hidden"> (${hidden})</span>`);
      }
    }
  });

  it("the footer links About then Privacy", async () => {
    const html = await render("en");
    const built = (f: string) => f === "en/about/index.html" || f === "en/privacy/index.html";
    expect(footerErrors(html, built)).toEqual([]);
    expect(html.indexOf('data-footer-link="about"')).toBeLessThan(html.indexOf('data-footer-link="privacy"'));
  });
});

describe("Privacy page, EN published without TR", () => {
  it("fails the build, naming privacy and tr", async () => {
    state.enOnly = true;
    try {
      await expect(getStaticPaths()).rejects.toThrow(/trust page "privacy" is published in \[en\] but not natively in "tr"/);
    } finally {
      state.enOnly = false;
    }
  });
});

describe("Privacy page, published text still holding [PLACEHOLDER]", () => {
  it("fails the build, naming the language file", async () => {
    state.placeholder = true;
    try {
      await expect(getStaticPaths()).rejects.toThrow(/src\/content\/pages\/privacy\/tr\.md is published but still holds \[PLACEHOLDER\] text/);
    } finally {
      state.placeholder = false;
    }
  });
});
