import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ResolvedFixedText } from "../../src/lib/content/fixed";
import { loadOutlookFile } from "../../src/lib/data/load";
import type { OutlookFile } from "../../src/lib/data/schemas";

// Story 5.6: src/pages/[lang]/outlook/[code].astro rendered with props (astro:content mocked, the
// fixture data dir): one visible explanation per selection, the all-held line, and the hand-built
// Translation notice with the explanation marked in the shown language on a fallback.

const OK = { factChecked: true, languageReviewed: true };

vi.mock("astro:content", () => ({
  getCollection: async (name: string) => {
    if (name === "fixed") return [{ id: "disclaimer/tr", data: OK, rendered: { html: "<p>tr disclaimer</p>" } }];
    if (name === "fixedMeta") return [{ id: "disclaimer", data: { required: true, requiresLegal: false, legalReviewed: false } }];
    return [];
  },
}));

const FIXTURES = "tests/fixtures/site-data";
const savedDataDir = process.env.LL_DATA_DIR;
process.env.LL_DATA_DIR = FIXTURES;
afterAll(() => {
  if (savedDataDir === undefined) delete process.env.LL_DATA_DIR;
  else process.env.LL_DATA_DIR = savedDataDir;
});

const { default: OutlookPage } = await import("../../src/pages/[lang]/outlook/[code].astro");

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

const usd = (): OutlookFile => {
  const file = loadOutlookFile("USD", FIXTURES);
  if (file === null) throw new Error("no fixture USD Outlook file");
  return file;
};
const explanation = (shownLang: "tr" | "en", fallback: boolean): ResolvedFixedText => ({
  value: { publishable: true, lang: shownLang, html: "<p>Range of {pair} over {days} trading days.</p>" },
  shownLang,
  fallback,
});

const render = (lang: "tr" | "en", file: OutlookFile, text: ResolvedFixedText) =>
  container.renderToString(OutlookPage, {
    props: { lang, code: "USD", file, explanation: text },
    params: { lang, code: "usd" },
    request: new Request(`http://localhost/${lang}/outlook/usd/`),
  });

/** The opening tags of the explanation bodies. */
const bodies = (html: string) => [...html.matchAll(/<div class="fixed-text"[^>]*>/g)].map((m) => m[0]);

describe("Outlook page", () => {
  it("all pass: one explanation body per horizon, only the selected (20) not hidden; no all-held line", async () => {
    const html = await render("en", usd(), explanation("en", false));
    const b = bodies(html);
    expect(b).toHaveLength(3);
    const shown = b.filter((tag) => !/\shidden/.test(tag));
    expect(shown).toHaveLength(1);
    expect(shown[0]).toContain('data-outlook-explanation-days="20"');
    expect(html).toContain("Range of USD/TRY over 60 trading days.");
    expect(html).not.toContain("data-outlook-all-held");
    expect(html).not.toContain("data-translation-notice");
  });

  it("all held: the all-held line before the one shown explanation; no table", async () => {
    const file = usd();
    const allHeld: OutlookFile = { ...file, horizons: file.horizons.map((h) => ({ ...h, status: "held" })) };
    const html = await render("en", allHeld, explanation("en", false));
    expect(html).toMatch(
      /<p data-outlook-all-held>No shaded area is shown for USD\/TRY right now: none of the ranges passed our accuracy check\.<\/p>/,
    );
    const b = bodies(html);
    expect(b).toHaveLength(1);
    expect(b[0]).not.toMatch(/\shidden/);
    expect(html).toContain("Range of USD/TRY over 20 trading days.");
    expect(html.indexOf("data-outlook-all-held")).toBeLessThan(html.indexOf('class="fixed-text"'));
    expect(html).not.toContain("data-outlook-table");
  });

  it("a fallback explanation: one Translation notice; every body in the shown language and its direction", async () => {
    const html = await render("en", usd(), explanation("tr", true));
    expect([...html.matchAll(/data-translation-notice/g)]).toHaveLength(1);
    const b = bodies(html);
    expect(b).toHaveLength(3);
    for (const tag of b) {
      expect(tag).toContain('lang="tr"');
      expect(tag).toContain('dir="ltr"');
    }
  });
});
