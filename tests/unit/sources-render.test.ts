import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { footerErrors } from "../../scripts/check-dist.mjs";
import { formatRateDate, formatWholeNumber } from "../../src/i18n/format";
import { CALCULATION_PLACEHOLDERS, calculationVars, ecbRows, escapeHtml, pegRows } from "../../src/lib/calculations-view";
import { quotedCurrencies } from "../../src/lib/currencies";
import { MARKER_TARGET_DAYS } from "../../src/lib/data/constants";
import { t } from "../../src/i18n/t";
import { SOURCES } from "../../src/lib/sources";
import { methodSettingsRows, outlookCodes } from "../../src/lib/outlook-method-view";
import { siteConfig } from "../../site.config";

// These cases need a two-language site (or a disabled language).
vi.mock("../../site.config", async () => (await import("../helpers/two-locales")).twoLocales());

// Story 3.4: src/pages/[lang]/sources.astro rendered with astro:content mocked. Default state = the
// fixture build: the page intro is published in TR and EN, the Data Sources prose in neither (Cards
// only). Other states: TR prose only (EN falls back per section), both prose texts published, and the
// page intro published in TR only (EN intro falls back, Cards stay in EN).

type Flags = { factChecked: boolean; languageReviewed: boolean };
const OK: Flags = { factChecked: true, languageReviewed: true };
const UNREVIEWED: Flags = { factChecked: true, languageReviewed: false };
const state = {
  proseTr: false,
  proseEn: false,
  pageEn: true,
  calcTr: false,
  calcEn: false,
  editorialTr: false,
  editorialEn: false,
  correctionsTr: false,
  correctionsEn: false,
  outlookMethodTr: false,
  outlookMethodEn: false,
  outlookBacktestTr: false,
  outlookBacktestEn: false,
  // The Outlook pages are built (outlook-explanation publishable), as in the fixture build; false = the
  // real build while the Outlook is held, where both Outlook sections are absent.
  outlookExplanation: true,
};

// Story 5.4: the page reads the fixture Outlook files (the backtest gate runs in getStaticPaths).
const savedDataDir = process.env.LL_DATA_DIR;
process.env.LL_DATA_DIR = "tests/fixtures/site-data";
afterAll(() => {
  if (savedDataDir === undefined) delete process.env.LL_DATA_DIR;
  else process.env.LL_DATA_DIR = savedDataDir;
});

/** The real sources-calculations draft body rendered (see `fixedHtml`). */
function calcHtml(lang: "tr" | "en"): string {
  return fixedHtml("sources-calculations", lang);
}

/**
 * A real fixed-text draft body rendered the way Markdown renders it here: `### ` lines become h3,
 * every other block a paragraph (the drafts hold nothing else).
 */
function fixedHtml(id: string, lang: "tr" | "en"): string {
  const file = readFileSync(new URL(`../../src/content/fixed/${id}/${lang}.md`, import.meta.url), "utf8");
  const body = file.split(/^---$/m).slice(2).join("---").trim();
  return body
    .split(/\n\s*\n/)
    .map((block) => (block.startsWith("### ") ? `<h3>${block.slice(4)}</h3>` : `<p>${block.replace(/\s*\n\s*/g, " ")}</p>`))
    .join("\n");
}

vi.mock("astro:content", () => ({
  getCollection: async (name: string) => {
    if (name === "fixed") {
      return [
        { id: "disclaimer/tr", data: OK, rendered: { html: "<p>tr disclaimer</p>" } },
        { id: "sources-data/tr", data: state.proseTr ? OK : UNREVIEWED, rendered: { html: "<p>Kaynak metni</p>" } },
        { id: "sources-data/en", data: state.proseEn ? OK : UNREVIEWED, rendered: { html: "<p>Sources prose</p>" } },
        { id: "sources-calculations/tr", data: state.calcTr ? OK : UNREVIEWED, rendered: { html: calcHtml("tr") } },
        { id: "sources-calculations/en", data: state.calcEn ? OK : UNREVIEWED, rendered: { html: calcHtml("en") } },
        { id: "sources-editorial/tr", data: state.editorialTr ? OK : UNREVIEWED, rendered: { html: fixedHtml("sources-editorial", "tr") } },
        { id: "sources-editorial/en", data: state.editorialEn ? OK : UNREVIEWED, rendered: { html: fixedHtml("sources-editorial", "en") } },
        { id: "sources-corrections/tr", data: state.correctionsTr ? OK : UNREVIEWED, rendered: { html: fixedHtml("sources-corrections", "tr") } },
        { id: "sources-corrections/en", data: state.correctionsEn ? OK : UNREVIEWED, rendered: { html: fixedHtml("sources-corrections", "en") } },
        { id: "sources-outlook-method/tr", data: state.outlookMethodTr ? OK : UNREVIEWED, rendered: { html: fixedHtml("sources-outlook-method", "tr") } },
        { id: "sources-outlook-method/en", data: state.outlookMethodEn ? OK : UNREVIEWED, rendered: { html: fixedHtml("sources-outlook-method", "en") } },
        { id: "sources-outlook-backtest/tr", data: state.outlookBacktestTr ? OK : UNREVIEWED, rendered: { html: fixedHtml("sources-outlook-backtest", "tr") } },
        { id: "sources-outlook-backtest/en", data: state.outlookBacktestEn ? OK : UNREVIEWED, rendered: { html: fixedHtml("sources-outlook-backtest", "en") } },
        { id: "outlook-explanation/tr", data: state.outlookExplanation ? OK : UNREVIEWED, rendered: { html: "<p>Görünüm</p>" } },
        { id: "outlook-explanation/en", data: state.outlookExplanation ? OK : UNREVIEWED, rendered: { html: "<p>Outlook</p>" } },
        { id: "derived-peg/tr", data: OK, rendered: { html: "<p>USD/TRY kuru ve resmî USD sabit kurundan hesaplanmıştır.</p>" } },
        { id: "derived-peg/en", data: OK, rendered: { html: "<p>Calculated from USD/TRY and the official USD peg.</p>" } },
      ];
    }
    if (name === "fixedMeta") {
      return [
        { id: "disclaimer", data: { required: true, requiresLegal: false, legalReviewed: false } },
        { id: "sources-data", data: { required: false, requiresLegal: false, legalReviewed: false } },
        { id: "sources-calculations", data: { required: false, requiresLegal: false, legalReviewed: false } },
        { id: "sources-editorial", data: { required: false, requiresLegal: false, legalReviewed: false } },
        { id: "sources-corrections", data: { required: false, requiresLegal: false, legalReviewed: false } },
        { id: "sources-outlook-method", data: { required: false, requiresLegal: false, legalReviewed: false } },
        { id: "sources-outlook-backtest", data: { required: false, requiresLegal: false, legalReviewed: false } },
        { id: "derived-peg", data: { required: true, requiresLegal: false, legalReviewed: false } },
        { id: "outlook-explanation", data: { required: false, requiresLegal: false, legalReviewed: false } },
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
const SITE = siteConfig.siteUrl;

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

  it("has #data-sources, #calculations, #outlook-method and #outlook-backtest as its only h2s, and no unbuilt sections", async () => {
    const html = await render("en");
    expect([...html.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1])).toEqual([
      "data-sources-heading",
      "calculations-heading",
      "outlook-method-heading",
      "outlook-backtest-heading",
    ]);
    expect(html).toMatch(/<h2 id="data-sources-heading">Data Sources<\/h2>/);
    expect(html).toMatch(/<h2 id="calculations-heading">How the numbers are calculated<\/h2>/);
    expect(html.indexOf('id="calculations"')).toBeGreaterThan(html.indexOf('id="data-sources"'));
    for (const id of ["editorial-rules", "corrections"]) expect(html).not.toContain(`id="${id}"`);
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
        const label = s.label[lang];
        expect(card).toContain(`class="source-card__title">${label}</h3>`);
        expect(card).toMatch(/<h3 id="source-[a-z-]+" class="source-card__title">/);
        expect([...card.matchAll(/<dt>([^<]+)<\/dt>/g)].map((m) => m[1])).toEqual(labels);
        expect([...card.matchAll(/<dd>([^<]+)<\/dd>/g)].map((m) => m[1])).toEqual([s.usedFor[lang], s.attribution[lang], s.license[lang]]);
        expect(card).toContain(`<time datetime="${s.termsCheckedOn}">${formatRateDate(s.termsCheckedOn, lang)}</time>`);
        const link = new RegExp(`<a class="external-link" href="${s.termsUrl.replace(/[.?]/g, "\\$&")}" target="_blank" rel="noopener noreferrer" data-source-terms-link>([\\s\\S]*?)</a>`).exec(card);
        expect(link, s.id).not.toBeNull();
        const name = lang === "en" ? `Terms of use of ${label}` : `${label} kullanım koşulları`;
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
  for (const dir of [
    "src/content/pages/sources",
    "tests/fixtures/site-pages/sources",
    "src/content/fixed/sources-data",
    "src/content/fixed/sources-editorial",
    "src/content/fixed/sources-corrections",
  ]) {
    for (const lang of ["tr", "en"]) {
      it(`${dir}/${lang}.md has no exclamation mark and the real text is published (fact-check of 2026-12-08)`, () => {
        const file = readFileSync(new URL(`../../${dir}/${lang}.md`, import.meta.url), "utf8");
        const body = file.split(/^---$/m).slice(2).join("---");
        expect(body.trim()).not.toBe("");
        expect(body).not.toContain("!");
        expect(body).not.toMatch(/^#/m);
        if (dir.startsWith("src/")) expect(file).toMatch(/factChecked: true\nlanguageReviewed: true/);
      });
    }
  }

  it("the Data Sources prose is optional and names the primary, backup and never-used sources", () => {
    const meta = readFileSync(new URL("../../src/content/fixed/sources-data/meta.yaml", import.meta.url), "utf8");
    expect(meta).toMatch(/^required: false$/m);
    const en = readFileSync(new URL("../../src/content/fixed/sources-data/en.md", import.meta.url), "utf8");
    expect(en).toContain("primary source");
    expect(en).toMatch(/ECB.*only as a backup/s);
    // No code compares EVDS with the ECB, so the text claims no cross-check (fact-check 2026-12-08).
    expect(en).not.toMatch(/cross-check/);
    expect(en).toContain("TÜİK via TCMB EVDS");
    const tr = readFileSync(new URL("../../src/content/fixed/sources-data/tr.md", import.meta.url), "utf8");
    expect(tr).toContain('"TÜİK (TCMB EVDS üzerinden)"');
    expect(en).toMatch(/never takes data from the TCMB today\.xml file, the TCMB kurlar web pages or any API tier that allows only non-commercial use/);
  });
});

/** The HTML of the #calculations section. */
function calcSection(html: string): string {
  const start = html.indexOf(`<section id="calculations"`);
  expect(start).toBeGreaterThanOrEqual(0);
  return html.slice(start, html.indexOf("</section>", start) + "</section>".length);
}

/** The text of each table row's cells, keyed by the row's code, in document order. */
function rows(html: string, attr: "data-peg-row" | "data-ecb-row"): [string, string[]][] {
  return [...html.matchAll(new RegExp(`<tr ${attr}="([^"]+)"[^>]*>([\\s\\S]*?)</tr>`, "g"))].map((m) => [
    m[1]!,
    [...m[2]!.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => unescape(c[1]!.replace(/<[^>]+>/g, ""))),
  ]);
}

const PEGGED = quotedCurrencies().filter((c) => c.peg !== null);

describe("Sources & Method page, #calculations (Story 3.5)", () => {
  it("fixture state (prose unpublished): h2 and the two tables alone, no prose block", async () => {
    for (const lang of ["tr", "en"] as const) {
      const paths = await getStaticPaths();
      expect(paths.find((p) => p.params.lang === lang)!.props.calculations).toBeNull();
      const calc = calcSection(await render(lang));
      expect(calc).toContain(`<h2 id="calculations-heading">${lang === "en" ? "How the numbers are calculated" : "Rakamlar nasıl hesaplanıyor"}</h2>`);
      expect(calc).not.toContain("data-calculations-prose");
      expect(calc).not.toContain("data-translation-notice");
      expect(calc.indexOf("data-peg-table")).toBeLessThan(calc.indexOf("data-ecb-table"));
      expect(calc).not.toMatch(/[{}]/);
    }
  });

  it("the peg table equals the registry: caption, header cells, one row per pegged currency", async () => {
    for (const lang of ["tr", "en"] as const) {
      const calc = calcSection(await render(lang));
      const caption = lang === "en" ? "Pegged currencies" : "Sabit kura bağlı para birimleri";
      expect(calc).toMatch(new RegExp(`<div class="table-scroll" tabindex="0" role="region" aria-labelledby="peg-table-caption" data-peg-table>`));
      expect(calc).toContain(`<caption id="peg-table-caption">${caption}</caption>`);
      expect(calc.match(/<th scope="col">/g)!.length).toBe(6);
      const found = rows(calc, "data-peg-row");
      expect(found.map(([code]) => code)).toEqual(PEGGED.map((c) => c.code));
      expect(found).toEqual(pegRows(lang).map((r) => [r.code, [r.code, r.formula, r.value, r.verifiedText]]));
      for (const r of pegRows(lang)) {
        if (r.verifiedOn !== null) expect(calc).toContain(`<time datetime="${r.verifiedOn}">${r.verifiedText}</time>`);
      }
    }
    // OMR's peg is not confirmed yet today.
    const en = rows(calcSection(await render("en")), "data-peg-row");
    expect(en.find(([code]) => code === "OMR")![1]).toEqual(["OMR", "USD/TRY ÷ 0.3845", "0.3845", "Not confirmed yet"]);
  });

  it("the ECB table: one row per Launch Currency with its backup", async () => {
    for (const lang of ["tr", "en"] as const) {
      const calc = calcSection(await render(lang));
      expect(calc).toContain(`<caption id="ecb-table-caption">${lang === "en" ? "Backup when TCMB has not published" : "TCMB yayımlamadığında yedek"}</caption>`);
      const found = rows(calc, "data-ecb-row");
      expect(found.map(([code]) => code)).toEqual(quotedCurrencies().map((c) => c.code));
      expect(found).toEqual(ecbRows(lang).map((r) => [r.code, [r.code, r.text]]));
    }
  });

  it("prose published (TR and EN): every placeholder filled with its formatted constant, tables at the markers", async () => {
    await withState({ calcTr: true, calcEn: true }, async () => {
      for (const lang of ["tr", "en"] as const) {
        const calc = calcSection(await render(lang));
        expect(calc).not.toContain("data-translation-notice");
        expect(calc).not.toMatch(/[{}]/);
        const pegCaption = lang === "en" ? "Calculated from USD/TRY and the official USD peg." : "USD/TRY kuru ve resmî USD sabit kurundan hesaplanmıştır.";
        const vars = calculationVars(lang, { pegCaption });
        for (const name of CALCULATION_PLACEHOLDERS) expect(calc, name).toContain(escapeHtml(vars[name]));
        // Five subsections (the fifth, the lira strength index, since 2026-12-08); the peg table sits in
        // Derived Rates, the ECB table in the out-of-date part.
        const h3 = [...calc.matchAll(/<h3>([^<]+)<\/h3>/g)].map((m) => m.index!);
        expect(h3).toHaveLength(5);
        const peg = calc.indexOf("data-peg-table");
        const ecb = calc.indexOf("data-ecb-table");
        expect(peg).toBeGreaterThan(h3[1]!);
        expect(peg).toBeLessThan(h3[2]!);
        expect(ecb).toBeGreaterThan(h3[2]!);
        expect(ecb).toBeLessThan(h3[3]!);
        // Each prose piece is marked with its language; the tables are outside them.
        const pieces = [...calc.matchAll(/<div class="fixed-text sources-prose" lang="([a-z]+)" dir="ltr" data-calculations-prose>/g)];
        expect(pieces.length).toBe(3);
        expect(pieces.every((m) => m[1] === lang)).toBe(true);
      }
      const en = calcSection(await render("en"));
      for (const text of ["1 Jan 2005", "16:30", "95%", "No explanation recorded yet for this move."]) expect(unescape(en)).toContain(text);
      expect(calcSection(await render("tr"))).toContain("%95");
    });
  });

  it("EN prose unreviewed: TR prose with the notice and lang=tr (TR numbers); tables and labels in EN", async () => {
    await withState({ calcTr: true }, async () => {
      const html = await render("en");
      const calc = calcSection(html);
      expect(calc).toContain("data-translation-notice");
      expect(calc).toContain('lang="tr" dir="ltr" data-calculations-prose');
      expect(calc).not.toContain('lang="en" dir="ltr" data-calculations-prose');
      expect(calc).toContain("%95");
      expect(calc).toContain("1 Ocak 2005");
      expect(calc).toContain("USD/TRY kuru ve resmî USD sabit kurundan hesaplanmıştır.");
      expect(calc).toContain(`<caption id="peg-table-caption">Pegged currencies</caption>`);
      expect(calc).toContain("<h2 id=\"calculations-heading\">How the numbers are calculated</h2>");
      expect(rows(calc, "data-ecb-row")[0]![1][1]).toBe(ecbRows("en")[0]!.text);
      // Only this section fell back.
      expect(html.match(/data-translation-notice/g)).toHaveLength(1);
    });
  });
});

/** The HTML of the section with `id`, or `null` when the page has none. */
function sectionById(html: string, id: string): string | null {
  const start = html.indexOf(`<section id="${id}"`);
  if (start < 0) return null;
  return html.slice(start, html.indexOf("</section>", start) + "</section>".length);
}

const ALL_POLICY = { editorialTr: true, editorialEn: true, correctionsTr: true, correctionsEn: true };

describe("Sources & Method page, #editorial-rules and #corrections (Story 3.6)", () => {
  it("fixture state (prose unpublished): both sections absent, no empty h2", async () => {
    for (const lang of ["tr", "en"] as const) {
      const paths = await getStaticPaths();
      const props = paths.find((p) => p.params.lang === lang)!.props;
      expect(props.editorial).toBeNull();
      expect(props.corrections).toBeNull();
      const html = await render(lang);
      expect(sectionById(html, "editorial-rules")).toBeNull();
      expect(sectionById(html, "corrections")).toBeNull();
      expect(html).not.toContain("editorial-rules-heading");
      expect(html).not.toContain("corrections-heading");
    }
  });

  it("published (TR and EN): both sections after #calculations, in order, placeholders filled with the formatted constants", async () => {
    await withState(ALL_POLICY, async () => {
      for (const [lang, editorialH2, correctionsH2] of [
        ["tr", "Yayın ilkeleri", "Düzeltmeler"],
        ["en", "Editorial rules", "Corrections"],
      ] as const) {
        const html = await render(lang);
        expect([...html.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1])).toEqual([
          "data-sources-heading",
          "calculations-heading",
          "outlook-method-heading",
          "outlook-backtest-heading",
          "editorial-rules-heading",
          "corrections-heading",
        ]);
        const editorial = sectionById(html, "editorial-rules")!;
        const corrections = sectionById(html, "corrections")!;
        expect(editorial).toContain(`<h2 id="editorial-rules-heading">${editorialH2}</h2>`);
        expect(corrections).toContain(`<h2 id="corrections-heading">${correctionsH2}</h2>`);
        for (const sec of [editorial, corrections]) {
          expect(sec).toContain(`<div class="fixed-text" lang="${lang}" dir="ltr">`);
          expect(sec).not.toContain("data-translation-notice");
          expect(sec).not.toMatch(/[{}]/);
        }
        const days = formatWholeNumber(MARKER_TARGET_DAYS, lang);
        expect(editorial).toContain(lang === "en" ? `within ${days} calendar days` : `${days} takvim günü içinde`);
        expect(unescape(editorial)).toContain(t(lang, "Chart.noExplanation"));
        expect(unescape(editorial)).toContain(`"${t(lang, "Events.causeUnclear")}"`);
        expect(html).not.toMatch(/coming soon|yakında/i);
        expect(html.indexOf('id="outlook-backtest"')).toBeLessThan(html.indexOf('id="editorial-rules"'));
      }
      // Fact-Checked and Language-Reviewed are defined on first use, in the editorial rules.
      const en = sectionById(await render("en"), "editorial-rules")!;
      expect(en).toContain("A text is Fact-Checked when");
      expect(en).toContain("A language version is Language-Reviewed once");
    });
  });

  it("only one published: only that section renders", async () => {
    await withState({ correctionsTr: true, correctionsEn: true }, async () => {
      const html = await render("en");
      expect(sectionById(html, "editorial-rules")).toBeNull();
      expect(sectionById(html, "corrections")).toContain("Anyone can report an error.");
    });
  });

  it("EN unreviewed: /en/ shows the TR prose in lang=tr with the notice, TR numbers; h2 and other sections in EN", async () => {
    await withState({ editorialTr: true, correctionsTr: true, correctionsEn: true }, async () => {
      const html = await render("en");
      const editorial = sectionById(html, "editorial-rules")!;
      expect(editorial).toContain(`<h2 id="editorial-rules-heading">Editorial rules</h2>`);
      expect(editorial).toContain("data-translation-notice");
      expect(editorial).toContain(`<div class="fixed-text" lang="tr" dir="ltr">`);
      expect(editorial).toContain(`${formatWholeNumber(MARKER_TARGET_DAYS, "tr")} takvim günü içinde`);
      expect(unescape(editorial)).toContain(t("tr", "Chart.noExplanation"));
      const corrections = sectionById(html, "corrections")!;
      expect(corrections).not.toContain("data-translation-notice");
      expect(corrections).toContain(`<div class="fixed-text" lang="en" dir="ltr">`);
      // Only this section fell back.
      expect(html.match(/data-translation-notice/g)).toHaveLength(1);
    });
  });
});

describe("Sources & Method page, #outlook-method and #outlook-backtest (Story 5.4)", () => {
  it("fixture state (prose unpublished): both sections render their tables only, in TR and EN", async () => {
    for (const [lang, methodH2, backtestH2] of [
      ["tr", "Görünüm bantları", "Geriye dönük test sonuçları"],
      ["en", "Outlook bands", "Backtest results"],
    ] as const) {
      const html = await render(lang);
      const method = sectionById(html, "outlook-method")!;
      const backtest = sectionById(html, "outlook-backtest")!;
      expect(method).toContain(`<h2 id="outlook-method-heading">${methodH2}</h2>`);
      expect(backtest).toContain(`<h2 id="outlook-backtest-heading">${backtestH2}</h2>`);
      expect(method).not.toContain("data-outlook-method-prose");
      expect(backtest).not.toContain("data-outlook-backtest-prose");
      expect(html.indexOf('id="outlook-method"')).toBeGreaterThan(html.indexOf('id="calculations"'));
      expect(html.indexOf('id="outlook-backtest"')).toBeGreaterThan(html.indexOf('id="outlook-method"'));
      // The settings table: one row header per setting, values from BAND_CONFIG and the registry.
      const settings = [...method.matchAll(/<tr data-outlook-setting="([^"]+)"[^>]*>\s*<th scope="row">([^<]+)<\/th>\s*<td[^>]*>([^<]+)<\/td>/g)];
      expect(settings.map((m) => [m[1], unescape(m[2]!), unescape(m[3]!)])).toEqual(methodSettingsRows(lang).map((r) => [r.key, r.label, r.value]));
      expect(method).toContain('<td dir="ltr">');
      // One backtest table per Outlook pair, registry order, each captioned and scrollable.
      const tables = [...backtest.matchAll(/data-backtest-table="([^"]+)"/g)].map((m) => m[1]);
      expect(tables).toEqual(outlookCodes());
      for (const code of outlookCodes()) {
        expect(backtest).toContain(`aria-labelledby="backtest-${code.toLowerCase()}-caption" data-backtest-table="${code}"`);
        expect(backtest).toContain(`<caption id="backtest-${code.toLowerCase()}-caption">${code}/TRY`);
      }
      expect(backtest.match(/<th scope="col">/g)).toHaveLength(7 * outlookCodes().length);
      expect(backtest.match(/<th scope="rowgroup" rowspan="\d+">/g)).toHaveLength(3 * outlookCodes().length);
      expect(backtest).not.toMatch(/[{}]/);
    }
  });

  it("while the Outlook is held (no Outlook page built): neither section, no settings or backtest table, in TR and EN", async () => {
    await withState({ outlookExplanation: false, outlookMethodTr: true, outlookMethodEn: true, outlookBacktestTr: true, outlookBacktestEn: true }, async () => {
      for (const lang of ["tr", "en"] as const) {
        const html = await render(lang);
        expect(sectionById(html, "outlook-method")).toBeNull();
        expect(sectionById(html, "outlook-backtest")).toBeNull();
        expect(html).not.toContain("data-outlook-settings-table");
        expect(html).not.toContain("data-backtest-table");
        expect(html).not.toContain("data-outlook-method-prose");
        expect(html).not.toContain("data-outlook-backtest-prose");
        // The other sections are unaffected.
        expect(html).toContain('<section id="data-sources"');
        expect(html).toContain('<section id="calculations"');
      }
    });
  });

  it("GBP: statuses in words, the held horizon's 2021 row out of range, untested retry rows", async () => {
    const backtest = sectionById(await render("en"), "outlook-backtest")!;
    const gbp = backtest.slice(backtest.indexOf('data-backtest-table="GBP"'), backtest.indexOf('data-backtest-table="BASKET"'));
    expect([...gbp.matchAll(/data-backtest-status-cell>\s*([^<]+?)\s*</g)].map((m) => m[1])).toEqual(["Passed", "Shown with a caution", "Held back"]);
    const held = gbp.slice(gbp.indexOf('data-backtest-horizon="60"'));
    expect(held).toMatch(/<th scope="row">2021<\/th>\s*<td>[^<]+<\/td>\s*<td>[^<]+<\/td>\s*<td data-backtest-result-cell="out">Outside pass range<\/td>/);
    expect(held).toMatch(/<td>Not tested<\/td>\s*<td>0<\/td>\s*<td data-backtest-result-cell="untested">Not tested<\/td>/);
    expect(held).toContain("Recent (504 trading days), not used for the band");
    expect(gbp).toContain("Recent (504 trading days)");
  });

  it("prose published: placeholders filled in the prose's language; EN falls back to TR with the notice", async () => {
    await withState({ outlookMethodTr: true, outlookMethodEn: true, outlookBacktestTr: true, outlookBacktestEn: true }, async () => {
      const en = await render("en");
      const method = sectionById(en, "outlook-method")!;
      expect(method).toContain("data-outlook-method-prose");
      expect(unescape(method)).toContain("Nobody can reliably predict exchange rates.");
      expect(unescape(method)).toContain("0.5 × USD/TRY + 0.5 × EUR/TRY");
      expect(method).not.toMatch(/[{}]/);
      const backtest = sectionById(en, "outlook-backtest")!;
      expect(unescape(backtest)).toContain("between 70% and 90%");
      expect(backtest.indexOf("data-outlook-backtest-prose")).toBeLessThan(backtest.indexOf("data-backtest-table"));
      expect(backtest).not.toMatch(/[{}]/);
    });
    await withState({ outlookMethodTr: true }, async () => {
      const method = sectionById(await render("en"), "outlook-method")!;
      expect(method).toContain("data-translation-notice");
      expect(method).toContain('<div class="fixed-text" lang="tr" dir="ltr">');
      expect(unescape(method)).toContain("0,5 × USD/TRY");
      expect(method).toContain("<caption id=\"outlook-settings-caption\">Outlook band settings</caption>");
    });
  });

  it("the backtest gate: a missing Outlook file fails the build, naming the pair and the file", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sources-outlook-"));
    try {
      cpSync("tests/fixtures/site-data", dir, { recursive: true });
      rmSync(join(dir, "derived", "outlook-gbp.json"));
      process.env.LL_DATA_DIR = dir;
      await expect(getStaticPaths()).rejects.toThrow(/GBP\/TRY.*derived\/outlook-gbp\.json/);
    } finally {
      process.env.LL_DATA_DIR = "tests/fixtures/site-data";
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
