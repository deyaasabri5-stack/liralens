import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Story 5.8: src/pages/[lang]/currency/[code].astro rendered with astro:content mocked: the
// "See the outlook" row on a pair with an Outlook, the pointer line on any other pair, and neither
// while the Outlook pages are not built (the outlook-explanation text does not resolve).

const OK = { factChecked: true, languageReviewed: true };
const state = vi.hoisted(() => ({ explanation: false }));

vi.mock("astro:content", () => ({
  getCollection: async (name: string) => {
    if (name === "fixed") {
      return [
        { id: "disclaimer/tr", data: OK, rendered: { html: "<p>tr disclaimer</p>" } },
        ...(state.explanation ? [{ id: "outlook-explanation/en", data: OK, rendered: { html: "<p>x</p>" } }] : []),
      ];
    }
    if (name === "fixedMeta") {
      return [
        { id: "disclaimer", data: { required: true, requiresLegal: false, legalReviewed: false } },
        { id: "outlook-explanation", data: { required: false, requiresLegal: false, legalReviewed: false } },
      ];
    }
    return [];
  },
}));

const savedDataDir = process.env.LL_DATA_DIR;
process.env.LL_DATA_DIR = "tests/fixtures/site-data";
afterAll(() => {
  if (savedDataDir === undefined) delete process.env.LL_DATA_DIR;
  else process.env.LL_DATA_DIR = savedDataDir;
});

const { default: CurrencyPage } = await import("../../src/pages/[lang]/currency/[code].astro");

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});
beforeEach(() => {
  state.explanation = true;
});

// No Rate data (D2: the row and the line do not depend on it), so the page needs no history.
const render = (lang: "tr" | "en", code: string) =>
  container.renderToString(CurrencyPage, {
    props: { lang, code, pair: `${code}/TRY`, entry: null },
    params: { lang, code: code.toLowerCase() },
    request: new Request(`http://localhost/${lang}/currency/${code.toLowerCase()}/`),
  });

const hrefsIn = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);

describe("Currency page: ways into the Outlook", () => {
  it("USD: the 'See the outlook' row to the USD Outlook with a chevron, before 'Report an error'; no pointer", async () => {
    const html = await render("en", "USD");
    const row = /<a class="link-row__link" href="([^"]+)" data-outlook-link[^>]*>([\s\S]*?)<\/a>/.exec(html);
    expect(row?.[1]).toBe("/en/outlook/usd/");
    expect(row?.[2]).toContain("See the outlook");
    expect(row?.[2]).toContain("icon--chevron");
    expect(html.indexOf("data-outlook-link")).toBeLessThan(html.indexOf("data-report-error"));
    expect(html).not.toContain("data-outlook-pointer");
  });

  it("BASKET (TR): the row to the Basket Outlook", async () => {
    const html = await render("tr", "BASKET");
    expect(html).toMatch(/href="\/tr\/outlook\/basket\/" data-outlook-link/);
    expect(html).toContain("Görünüme bak");
  });

  it("SAR: the pointer line with four links in registry order; no row", async () => {
    const html = await render("en", "SAR");
    const line = /<p class="outlook-pointer" data-outlook-pointer>([\s\S]*?)<\/p>/.exec(html)?.[1] ?? "";
    expect(hrefsIn(line)).toEqual(["/en/outlook/usd/", "/en/outlook/eur/", "/en/outlook/gbp/", "/en/outlook/basket/"]);
    expect(line.replace(/<[^>]+>/g, "")).toBe("An Outlook is available for USD, EUR, GBP and the Lira Basket.");
    expect(html).not.toContain("data-outlook-link");
    expect(html.indexOf("data-outlook-pointer")).toBeLessThan(html.indexOf("data-report-error"));
  });

  it("SAR (TR): the Turkish line", async () => {
    const html = await render("tr", "SAR");
    const line = /data-outlook-pointer>([\s\S]*?)<\/p>/.exec(html)?.[1] ?? "";
    expect(line.replace(/<[^>]+>/g, "")).toBe("USD, EUR, GBP ve Lira Sepeti için Görünüm sayfası var.");
  });

  it("neither the row nor the line while the Outlook pages are not built", async () => {
    state.explanation = false;
    for (const code of ["USD", "SAR"]) {
      const html = await render("en", code);
      expect(html).not.toContain("data-outlook-link");
      expect(html).not.toContain("data-outlook-pointer");
      expect(html).not.toContain("/outlook/");
    }
  });
});
