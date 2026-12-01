import { fileURLToPath } from "node:url";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { supportedCurrencies } from "../../src/lib/currencies";
import { loadSiteData } from "../../src/lib/data/load";
import { inlineSlice, type InlineSlice } from "../../src/lib/data/slice";

// Render tests for Converter.astro (Story 1.14): the build-rendered default and no-rate states.

const FIXED: Record<string, Record<string, string>> = {
  "derived-peg": { en: "<p>Calculated from USD/TRY and the official USD peg.</p>", tr: "<p>USD/TRY peg tr</p>" },
  "derived-through-try": {
    en: "<p>Calculated through TRY from {inputA} and {inputB} ({caption}).</p>",
    tr: "<p>{inputA} ve {inputB} kurlarından TRY üzerinden hesaplanmıştır ({caption}).</p>",
  },
};

vi.mock("astro:content", () => ({
  getCollection: async (name: string) =>
    name === "fixed"
      ? Object.entries(FIXED).flatMap(([id, langs]) =>
          Object.entries(langs).map(([lang, html]) => ({
            id: `${id}/${lang}`,
            data: { factChecked: true, languageReviewed: true },
            rendered: { html },
          })),
        )
      : name === "fixedMeta"
        ? Object.keys(FIXED).map((id) => ({ id, data: { required: true, requiresLegal: false, legalReviewed: false } }))
        : [],
}));

const { default: Converter } = await import("../../src/components/Converter.astro");

const codes = supportedCurrencies().map((c) => c.code);
const fixtureSlice = inlineSlice(loadSiteData(fileURLToPath(new URL("../fixtures/site-data", import.meta.url))), codes);
const emptySlice: InlineSlice = inlineSlice({ latest: {}, meta: null }, codes);

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

const render = (lang: "tr" | "en", slice: InlineSlice) =>
  container.renderToString(Converter, { props: { lang, slice }, request: new Request(`http://localhost/${lang}/`) });

/** Text with tags removed and whitespace collapsed. */
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** `attr` as a whole attribute (a bare name or name="value") inside an opening tag. */
const attrRe = (attr: string) => `(?<=\\s)${esc(attr)}(?=[\\s>=/])`;
/** The opening tag of the first element carrying `attr`. */
const tagWith = (html: string, attr: string) => new RegExp(`<[a-z]+[^>]*${attrRe(attr)}[^>]*>`).exec(html)?.[0] ?? "";
/** The text inside the first element carrying `attr`. */
const inner = (html: string, attr: string) =>
  new RegExp(`<([a-z]+)[^>]*${attrRe(attr)}[^>]*>([\\s\\S]*?)</\\1>`).exec(html)?.[2]?.trim() ?? null;

describe("Converter.astro, default state (fixture data)", () => {
  it("EN: 1 USD → TRY with the result, caption and labels", async () => {
    const html = await render("en", fixtureSlice);
    expect(html).toMatch(/<h2 id="converter-title"[^>]*>Converter<\/h2>/);
    expect(html).toMatch(/<section[^>]*aria-labelledby="converter-title"/);
    expect(html).toMatch(/<label[^>]*for="converter-top"[^>]*>\s*Amount in USD\s*<\/label>/);
    expect(html).toMatch(/<label[^>]*for="converter-bottom"[^>]*>\s*Amount in TRY\s*<\/label>/);
    const top = tagWith(html, 'id="converter-top"');
    expect(top).toContain('inputmode="decimal"');
    expect(top).toContain('autocomplete="off"');
    expect(top).toContain('value="1.00"');
    expect(tagWith(html, 'id="converter-bottom"')).toContain('value="34.71"');
    expect(html).toContain('aria-label="Currency: US dollar, change"');
    expect(html).toContain('aria-label="Currency: Turkish lira, change"');
    expect(html).toContain('aria-label="Swap currencies"');
    expect(inner(html, "data-result")).toBe("1.00 USD = 34.71 TRY");
    expect(inner(html, "data-caption")).toBe("1 USD = 34.7140 TRY · TCMB EVDS · 27 Nov 2026");
    expect(tagWith(html, "data-no-rate")).toContain("hidden");
    expect(tagWith(html, "data-live")).toContain('aria-live="polite"');
  });

  it("the chip toggles a hidden select listing TRY and the 13 Launch Currencies", async () => {
    const html = await render("en", fixtureSlice);
    const chip = tagWith(html, "data-chip");
    expect(chip).toContain('aria-expanded="false"');
    expect(chip).toContain('aria-controls="converter-top-picker"');
    expect(tagWith(html, 'id="converter-top-picker"')).toContain("hidden");
    expect(html).toMatch(/<label[^>]*for="converter-top-select"[^>]*>\s*Currency\s*<\/label>/);
    const top = /<select id="converter-top-select"[\s\S]*?<\/select>/.exec(html)![0];
    expect([...top.matchAll(/<option value="([A-Z]{3})"/g)].map((m) => m[1])).toEqual(codes);
    expect(top).toMatch(/<option value="USD" selected>/);
  });

  it("the slice travels as non-executable JSON; the fixed texts as plain text", async () => {
    const html = await render("en", fixtureSlice);
    const m = /<script type="application\/json" data-converter-slice>([\s\S]*?)<\/script>/.exec(html);
    expect(m).not.toBeNull();
    expect(JSON.parse(m![1]!)).toEqual(fixtureSlice);
    expect(html).toContain('data-text-peg="Calculated from USD/TRY and the official USD peg."');
    expect(html).toContain('data-text-through-try="Calculated through TRY from {inputA} and {inputB} ({caption})."');
  });

  it("TR: Turkish labels and formats", async () => {
    const html = await render("tr", fixtureSlice);
    expect(html).toMatch(/<h2[^>]*>Çevirici<\/h2>/);
    expect(tagWith(html, 'id="converter-top"')).toContain('value="1,00"');
    expect(inner(html, "data-result")).toBe("1,00 USD = 34,71 TRY");
    expect(inner(html, "data-caption")).toBe("1 USD = 34,7140 TRY · TCMB EVDS · 27 Kasım 2026");
    expect(html).toContain('aria-label="Para birimi: ABD doları, değiştir"');
  });
});

describe("Converter.astro, no-rate state (today's real build)", () => {
  it.each([
    ["en", "No official rate for USD/TRY has been published yet."],
    ["tr", "USD/TRY için henüz resmî bir kur yayımlanmadı."],
  ] as const)("%s: — and Converter.noRate, no number", async (lang, message) => {
    const html = await render(lang, emptySlice);
    expect(inner(html, "data-result")).toBe("—");
    expect(inner(html, "data-no-rate")).toBe(message);
    expect(tagWith(html, "data-no-rate")).not.toContain("hidden");
    expect(tagWith(html, "data-caption")).toContain("hidden");
    expect(tagWith(html, 'id="converter-bottom"')).not.toMatch(/value="[^"]/);
    expect(text(html)).not.toMatch(/34[.,]71/);
  });
});
