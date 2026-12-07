import { fileURLToPath } from "node:url";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { phase2Currencies, convertibleCurrencies } from "../../src/lib/currencies";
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

const codes = convertibleCurrencies().map((c) => c.code);
const fixtureSlice = inlineSlice(loadSiteData(fileURLToPath(new URL("../fixtures/site-data", import.meta.url))), codes);
const emptySlice: InlineSlice = inlineSlice({ latest: {}, meta: null, calendars: null }, codes);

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
    // Built busy (Story 1.17): the script clears it when ready; the build-time result is still in the HTML.
    expect(tagWith(html, "data-converter")).toContain('aria-busy="true"');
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

  it("the chip toggles a hidden picker: combobox search over 14 rows, no Phase-2 row", async () => {
    const html = await render("en", fixtureSlice);
    const chip = tagWith(html, "data-chip");
    expect(chip).toContain('aria-expanded="false"');
    expect(chip).toContain('aria-controls="converter-top-picker"');
    expect(tagWith(html, 'id="converter-top-picker"')).toMatch(new RegExp(attrRe("hidden")));
    expect(html).not.toContain("<select");
    expect(html).toMatch(/<label[^>]*for="converter-top-search"[^>]*>\s*Search currencies\s*<\/label>/);
    const search = tagWith(html, 'id="converter-top-search"');
    expect(search).toContain('role="combobox"');
    expect(search).toContain('aria-autocomplete="list"');
    expect(search).toContain('aria-expanded="false"');
    expect(search).toContain('aria-controls="converter-top-list"');
    expect(tagWith(html, 'id="converter-top-list"')).toContain('role="listbox"');
    expect(html).toContain('aria-label="Close"');

    const list = /<ul id="converter-top-list"[\s\S]*?<\/ul>/.exec(html)![0];
    const rows = [...list.matchAll(/<li[^>]*role="option"[^>]*data-code="([A-Z]{3})"/g)].map((m) => m[1]);
    expect(rows).toEqual(codes);
    expect(rows).toHaveLength(14);
    for (const later of phase2Currencies()) expect(list).not.toContain(`data-code="${later.code}"`);
    const selected = [...list.matchAll(/<li[^>]*aria-selected="true"[^>]*data-code="([A-Z]{3})"/g)].map((m) => m[1]);
    expect(selected).toEqual(["USD"]);
    const bottomList = /<ul id="converter-bottom-list"[\s\S]*?<\/ul>/.exec(html)![0];
    expect([...bottomList.matchAll(/<li[^>]*aria-selected="true"[^>]*data-code="([A-Z]{3})"/g)].map((m) => m[1])).toEqual(["TRY"]);
    // Code, native name (lang when it differs from the page) and the English name.
    expect(list).toMatch(/<span class="picker__native" lang="ar" dir="auto">\s*ريال سعودي\s*<\/span>/);
    expect(list).toMatch(/<span class="picker__native" lang="tr" dir="auto">\s*Türk lirası\s*<\/span>/);
    expect(list).toMatch(/<span class="picker__english">\s*Saudi riyal\s*<\/span>/);
    // Message (Phase-2 / no match) with a link to the Currencies list, hidden until needed.
    expect(tagWith(html, "data-picker-message")).toMatch(new RegExp(attrRe("hidden")));
    expect(html).toMatch(/<a class="picker__see-list" href="\/en\/currencies\/">See the list of currencies<\/a>/);
    expect(tagWith(html, "data-picker-live")).toContain('aria-live="polite"');
  });

  it("TR picker: Turkish labels; English names marked lang=en", async () => {
    const html = await render("tr", fixtureSlice);
    expect(html).toMatch(/<label[^>]*for="converter-top-search"[^>]*>\s*Para birimi ara\s*<\/label>/);
    expect(html).toContain('aria-label="Kapat"');
    expect(html).toMatch(/<span class="picker__english" lang="en">\s*Saudi riyal\s*<\/span>/);
    expect(html).toMatch(/<span class="picker__native" lang="en" dir="auto">\s*US dollar\s*<\/span>/);
    expect(html).toMatch(/<span class="picker__native" dir="auto">\s*Türk lirası\s*<\/span>/);
    expect(html).toContain('href="/tr/currencies/"');
  });

  it("inlines no slice of its own (the page does, once); the fixed texts travel as plain text", async () => {
    const html = await render("en", fixtureSlice);
    expect(html).not.toContain('type="application/json"');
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
