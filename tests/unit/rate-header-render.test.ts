import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Rate } from "../../src/lib/data/schemas";

// Render tests for RateHeader.astro and ChangeBadge.astro (Story 1.13), with astro:content mocked.
// `state.sources` publishes the Sources & Method page (Story 3.4): the caption's source name links to it.

const state = { sources: false };
const SOURCES_PAGE = { id: "sources/tr", data: { factChecked: true, languageReviewed: true }, body: "tr", rendered: { html: "<p>x</p>" } };

vi.mock("astro:content", () => ({
  getCollection: async (name: string) =>
    name === "pages"
      ? state.sources
        ? [SOURCES_PAGE]
        : []
      : name === "pageMeta"
        ? state.sources
          ? [{ id: "sources", data: { requiresLegal: false, legalReviewed: false } }]
          : []
        : name === "fixed"
      ? ["tr", "en"].map((lang) => ({
          id: `derived-peg/${lang}`,
          data: { factChecked: true, languageReviewed: true },
          rendered: { html: `<p>${lang} peg text</p>` },
        }))
      : name === "fixedMeta"
        ? [{ id: "derived-peg", data: { required: true, requiresLegal: false, legalReviewed: false } }]
        : [],
}));

const { default: RateHeader } = await import("../../src/components/RateHeader.astro");
const { default: BasketCaption } = await import("../../src/components/BasketCaption.astro");

const r = (over: Partial<Rate> & Pick<Rate, "pair" | "date" | "value">): Rate => ({
  source: "TCMB_EVDS",
  method: "direct",
  ...over,
});

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

const render = (lang: "tr" | "en", latest: Rate, previous: Rate | null, pairAs?: "h1" | "p", href?: string) =>
  container.renderToString(RateHeader, {
    props: { lang, latest, previous, ...(pairAs ? { pairAs } : {}), ...(href ? { href } : {}) },
    request: new Request(`http://localhost/${lang}/currency/x/`),
  });

/** Text with tags removed and whitespace collapsed. */
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("RateHeader.astro", () => {
  it("USD direct, up: pair, value, badge and caption; no derived caption", async () => {
    const html = await render(
      "en",
      r({ pair: "USD/TRY", date: "2026-11-27", value: 34.714 }),
      r({ pair: "USD/TRY", date: "2026-11-26", value: 34 }),
      "h1",
    );
    expect(html).toMatch(/<h1 class="rate-header__pair"[^>]*><bdi>USD\/TRY<\/bdi><\/h1>/);
    expect(html).toMatch(/class="rate-header__value"[^>]*><bdi>34\.7140</);
    expect(html).toMatch(/role="img" aria-label="USD\/TRY rose 2\.1% since 26 Nov 2026"/);
    expect(html).toContain("change-badge--up");
    expect(html).toMatch(/<span class="change-badge__arrow"[^>]*aria-hidden="true"[^>]*>▲<\/span>/);
    expect(text(html)).toContain("▲ +2.1% vs 26 Nov 2026");
    // Story 7.6 (D4): arrow and percent form one left-to-right unit.
    expect(html).toMatch(/<bdi class="change-badge__move" dir="ltr"><span class="change-badge__arrow"[^>]*>▲<\/span><span class="change-badge__percent">\+2\.1%<\/span><\/bdi>/);
    expect(text(html)).toContain("TCMB EVDS · 27 Nov 2026");
    expect(html).not.toContain("data-derived");
  });

  it("EUR flat: neutral badge, no arrow, 0.0%", async () => {
    const html = await render(
      "en",
      r({ pair: "EUR/TRY", date: "2026-11-27", value: 37.5 }),
      r({ pair: "EUR/TRY", date: "2026-11-26", value: 37.5 }),
    );
    expect(html).toContain("change-badge--flat");
    expect(html).not.toContain("change-badge__arrow");
    expect(text(html)).toContain("0.0% vs 26 Nov 2026");
    expect(html).toContain('aria-label="EUR/TRY unchanged since 26 Nov 2026"');
    expect(html).toMatch(/<p class="rate-header__pair"[^>]*><bdi>EUR\/TRY<\/bdi><\/p>/);
  });

  it("JOD peg-derived: the derived-peg fixed text", async () => {
    const jod = (date: string, value: number) =>
      r({ pair: "JOD/TRY", date, value, method: "derived", inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"] });
    const html = await render("tr", jod("2026-11-27", 48.96), jod("2026-11-26", 47.95));
    expect(html).toContain('data-derived="peg"');
    expect(html).toMatch(/lang="tr"[^>]*><p>tr peg text<\/p>/);
    expect(html).not.toContain("hesaplanmıştır");
  });

  it("GBP ECB-derived, down: ECB caption and the inputs", async () => {
    const gbp = (date: string, value: number) =>
      r({ pair: "GBP/TRY", date, value, source: "ECB", method: "derived", inputs: ["ECB:EUR/GBP", "ECB:EUR/TRY"] });
    const html = await render("en", gbp("2026-11-27", 43), gbp("2026-11-26", 44));
    expect(html).toContain("change-badge--down");
    expect(text(html)).toContain("ECB · 27 Nov 2026");
    expect(text(html)).toContain("Calculated from ECB EUR/GBP and ECB EUR/TRY.");
    expect(html).toContain('aria-label="GBP/TRY fell 2.3% since 26 Nov 2026"');
  });

  it("previous Rate from another source: header without a badge", async () => {
    const html = await render(
      "en",
      r({ pair: "USD/TRY", date: "2026-11-27", value: 34.714, source: "ECB", method: "derived", inputs: ["ECB:EUR/TRY", "ECB:EUR/USD"] }),
      r({ pair: "USD/TRY", date: "2026-11-26", value: 34 }),
    );
    expect(html).not.toContain("change-badge");
    expect(text(html)).toContain("ECB · 27 Nov 2026");
  });

  it("AZN with no previous Rate: header without a badge", async () => {
    const html = await render("en", r({ pair: "AZN/TRY", date: "2026-11-27", value: 20.42 }), null);
    expect(html).not.toContain("change-badge");
    expect(text(html)).toContain("20.4200");
    expect(text(html)).toContain("TCMB EVDS · 27 Nov 2026");
  });

  it("without href: no link and no chevron (Currency pages)", async () => {
    const html = await render("en", r({ pair: "USD/TRY", date: "2026-11-27", value: 34.714 }), null, "h1");
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("icon--chevron");
  });

  it("with href (Home): the whole header is one link with a trailing chevron; the pair is a p", async () => {
    const html = await render(
      "en",
      r({ pair: "USD/TRY", date: "2026-11-27", value: 34.714 }),
      r({ pair: "USD/TRY", date: "2026-11-26", value: 34 }),
      "h1",
      "/en/currency/usd/",
    );
    expect(html.match(/<a\b/g)).toHaveLength(1);
    const link = /<a [^>]*href="\/en\/currency\/usd\/"[^>]*>([\s\S]*)<\/a>/.exec(html);
    expect(link).not.toBeNull();
    const inside = link![1]!;
    expect(inside).toMatch(/<p class="rate-header__pair"[^>]*><bdi>USD\/TRY<\/bdi><\/p>/);
    expect(inside).toMatch(/class="rate-header__value"[^>]*><bdi>34\.7140</);
    expect(inside).toContain("change-badge--up");
    expect(text(inside)).toContain("TCMB EVDS · 27 Nov 2026");
    // The chevron is the link's last element and decorative.
    expect(inside).toMatch(/<svg class="icon icon--chevron rate-header__chevron"[^>]*aria-hidden="true"[^>]*>[\s\S]*<\/svg>\s*$/);
    expect(html).not.toMatch(/<h1/);
  });

  it("with href, a pegged Rate keeps the reviewed peg text outside the link", async () => {
    const jod = (date: string, value: number) =>
      r({ pair: "JOD/TRY", date, value, method: "derived", inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"] });
    const html = await render("en", jod("2026-11-27", 48.96), null, undefined, "/en/currency/jod/");
    expect(html).toMatch(/<\/a>\s*<div class="rate-header__derived" data-derived="peg"/);
  });
});

describe("RateHeader.astro, caption source link (Story 3.4)", () => {
  const usd = r({ pair: "USD/TRY", date: "2026-11-27", value: 34.714 });
  const usdPrev = r({ pair: "USD/TRY", date: "2026-11-26", value: 34 });

  async function withSources(fn: () => Promise<void>): Promise<void> {
    state.sources = true;
    try {
      await fn();
    } finally {
      state.sources = false;
    }
  }

  it("while Sources & Method is unpublished, the source name is plain text", async () => {
    for (const href of [undefined, "/en/currency/usd/"]) {
      const html = await render("en", usd, usdPrev, "h1", href);
      expect(html).not.toContain("data-rate-source-link");
      expect(html).not.toContain("/sources/");
    }
  });

  it("while it is published, the source name links to /{lang}/sources/#data-sources (Currency pages)", async () => {
    await withSources(async () => {
      for (const [lang, caption] of [["en", "TCMB EVDS · 27 Nov 2026"], ["tr", "TCMB EVDS · 27 Kasım 2026"]] as const) {
        const html = await render(lang, usd, usdPrev, "h1");
        expect(html).toMatch(
          new RegExp(`<p class="rate-header__caption" data-rate-caption>\\s*<a class="rate-header__source-link" href="/${lang}/sources/#data-sources" data-rate-source-link><bdi>TCMB EVDS</bdi></a> · `),
        );
        expect(text(html)).toContain(caption);
      }
      const ecb = await render("en", r({ pair: "GBP/TRY", date: "2026-11-27", value: 44, source: "ECB" }), null, "h1");
      expect(ecb).toMatch(/href="\/en\/sources\/#data-sources" data-rate-source-link><bdi>ECB<\/bdi><\/a>/);
    });
  });

  it("with href (Home): the linked caption follows the header link, so links never nest", async () => {
    await withSources(async () => {
      const html = await render("en", usd, usdPrev, "h1", "/en/currency/usd/");
      expect(html.match(/<a\b/g)).toHaveLength(2);
      const header = /<a class="rate-header__link"[^>]*>([\s\S]*?)<\/a>/.exec(html)![1]!;
      expect(header).not.toContain("data-rate-caption");
      expect(header).not.toContain("<a ");
      expect(html).toMatch(/<\/a>\s*<p class="rate-header__caption" data-rate-caption>\s*<a class="rate-header__source-link" href="\/en\/sources\/#data-sources"/);
      expect(html.match(/data-rate-caption/g)).toHaveLength(1);
    });
  });

  it("with href, a calculated note follows the outside caption, in the same order as without href", async () => {
    await withSources(async () => {
      const gbp = r({ pair: "GBP/TRY", date: "2026-11-27", value: 43, source: "ECB", method: "derived", inputs: ["ECB:EUR/GBP", "ECB:EUR/TRY"] });
      for (const href of [undefined, "/en/currency/gbp/"]) {
        const html = await render("en", gbp, null, undefined, href);
        const caption = html.indexOf("data-rate-caption");
        const note = html.indexOf('data-derived="calculated"');
        expect(caption, String(href)).toBeGreaterThan(0);
        expect(note, String(href)).toBeGreaterThan(caption);
        expect(html.match(/data-derived="calculated"/g)).toHaveLength(1);
        if (href) expect(html.indexOf("</a>")).toBeLessThan(caption);
      }
    });
  });
});

describe("the Lira Basket header and caption (Story 5.1)", () => {
  const basket = (date: string, value: number) =>
    r({ pair: "BASKET/TRY", date, value, method: "derived", inputs: ["TCMB_EVDS:USD/TRY", "TCMB_EVDS:EUR/TRY"] });

  it("RateHeader: h1 BASKET/TRY with the normal source · Rate Date caption and no derived note", async () => {
    const html = await render("en", basket("2026-11-27", 36.107), basket("2026-11-26", 35.75), "h1");
    expect(html).toMatch(/<h1 class="rate-header__pair"[^>]*><bdi>BASKET\/TRY<\/bdi><\/h1>/);
    expect(text(html)).toContain("TCMB EVDS · 27 Nov 2026");
    expect(html).not.toContain("data-derived");
  });

  it("BasketCaption: the weights in EN and TR, from the registry", async () => {
    const en = await container.renderToString(BasketCaption, { props: { lang: "en" } });
    expect(en).toMatch(/<p class="basket-caption" data-basket-caption>Lira Basket = 50% USD \+ 50% EUR<\/p>/);
    const tr = await container.renderToString(BasketCaption, { props: { lang: "tr" } });
    expect(tr).toMatch(/<p class="basket-caption" data-basket-caption>Lira Sepeti = %50 USD \+ %50 EUR<\/p>/);
  });
});
