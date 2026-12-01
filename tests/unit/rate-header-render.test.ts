import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { Rate } from "../../src/lib/data/schemas";

// Render tests for RateHeader.astro and ChangeBadge.astro (Story 1.13), with astro:content mocked.

vi.mock("astro:content", () => ({
  getCollection: async (name: string) =>
    name === "fixed"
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
    expect(html).toMatch(/<h1 class="rate-header__pair"[^>]*>USD\/TRY<\/h1>/);
    expect(html).toMatch(/class="rate-header__value"[^>]*>34\.7140</);
    expect(html).toMatch(/role="img" aria-label="USD\/TRY rose 2\.1% since 26 Nov 2026"/);
    expect(html).toContain("change-badge--up");
    expect(html).toMatch(/<span class="change-badge__arrow"[^>]*aria-hidden="true"[^>]*>▲<\/span>/);
    expect(text(html)).toContain("▲ +2.1% vs 26 Nov 2026");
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
    expect(html).toMatch(/<p class="rate-header__pair"[^>]*>EUR\/TRY<\/p>/);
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
    expect(inside).toMatch(/<p class="rate-header__pair"[^>]*>USD\/TRY<\/p>/);
    expect(inside).toMatch(/class="rate-header__value"[^>]*>34\.7140</);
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
