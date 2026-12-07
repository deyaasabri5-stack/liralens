import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
const savedBuildNow = process.env.LL_BUILD_NOW;
process.env.LL_DATA_DIR = FIXTURES;
// The fixture build's clock (playwright.config.ts): before the fixture survey's 2026-12-31 target.
process.env.LL_BUILD_NOW = "2026-11-30T12:00:00Z";
afterAll(() => {
  if (savedDataDir === undefined) delete process.env.LL_DATA_DIR;
  else process.env.LL_DATA_DIR = savedDataDir;
  if (savedBuildNow === undefined) delete process.env.LL_BUILD_NOW;
  else process.env.LL_BUILD_NOW = savedBuildNow;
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

const allHeldText = (shownLang: "tr" | "en", fallback: boolean): ResolvedFixedText => ({
  value: { publishable: true, lang: shownLang, html: "<p>No range of {pair} passed the test.</p>" },
  shownLang,
  fallback,
});

const render = (lang: "tr" | "en", file: OutlookFile, text: ResolvedFixedText, code = "USD", allHeldExplanation: ResolvedFixedText | null = null) =>
  container.renderToString(OutlookPage, {
    props: { lang, code, file, explanation: text, allHeldExplanation },
    params: { lang, code: code.toLowerCase() },
    request: new Request(`http://localhost/${lang}/outlook/${code.toLowerCase()}/`),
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

  it("all held without the all-held text: the all-held line before the normal explanation (default horizon); no table", async () => {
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

  it("all held with the all-held text (user decision 2026-12-07): it replaces the normal explanation, after the all-held line", async () => {
    const file = usd();
    const allHeld: OutlookFile = { ...file, horizons: file.horizons.map((h) => ({ ...h, status: "held" })) };
    const html = await render("en", allHeld, explanation("en", false), "USD", allHeldText("en", false));
    const b = bodies(html);
    expect(b).toHaveLength(1);
    expect(b[0]).not.toMatch(/\shidden/);
    expect(b[0]).toContain("data-outlook-explanation-all-held");
    expect(b[0]).not.toContain("data-outlook-explanation-days");
    expect(html).toContain("No range of USD/TRY passed the test.");
    expect(html).not.toContain("Range of USD/TRY over");
    expect(html.indexOf("data-outlook-all-held")).toBeLessThan(html.indexOf('class="fixed-text"'));
    expect(html).not.toContain("data-translation-notice");
  });

  it("all held with the all-held text only in another language: its Translation notice and its language", async () => {
    const file = usd();
    const allHeld: OutlookFile = { ...file, horizons: file.horizons.map((h) => ({ ...h, status: "held" })) };
    const html = await render("en", allHeld, explanation("en", false), "USD", allHeldText("tr", true));
    expect([...html.matchAll(/data-translation-notice/g)]).toHaveLength(1);
    expect(bodies(html)[0]).toContain('lang="tr"');
  });

  it("not all held: the all-held text is never used", async () => {
    const html = await render("en", usd(), explanation("en", false), "USD", allHeldText("en", false));
    expect(html).not.toContain("No range of USD/TRY passed the test.");
    expect(html).not.toContain("data-outlook-explanation-all-held");
    expect(bodies(html)).toHaveLength(3);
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

describe("Outlook page: 'See the full history' (Story 5.8)", () => {
  it("a link row to the pair's Currency page, directly after the explanation", async () => {
    const html = await render("en", usd(), explanation("en", false));
    const row = /<a class="link-row__link" href="([^"]+)" data-history-link[^>]*>([\s\S]*?)<\/a>/.exec(html);
    expect(row?.[1]).toBe("/en/currency/usd/");
    expect(row?.[2]).toContain("See the full history");
    expect(row?.[2]).toContain("icon--chevron");
    expect(html.indexOf("data-history-link")).toBeGreaterThan(html.indexOf("data-outlook-explanation"));
  });

  it("the Basket (TR) links back to its own Currency page", async () => {
    const basket = loadOutlookFile("BASKET", FIXTURES);
    if (basket === null) throw new Error("no fixture BASKET Outlook file");
    const html = await render("tr", basket, explanation("tr", false), "BASKET");
    expect(html).toMatch(/href="\/tr\/currency\/basket\/" data-history-link/);
    expect(html).toContain("Geçmişin tamamını gör");
  });
});

describe("Outlook page: Survey Marker panel (Story 5.7)", () => {
  const withDataDir = async <T>(dir: string, fn: () => Promise<T>): Promise<T> => {
    process.env.LL_DATA_DIR = dir;
    try {
      return await fn();
    } finally {
      process.env.LL_DATA_DIR = FIXTURES;
    }
  };

  it("USD with the fixture survey: the panel between the chart and the explanation, labelled by its h2", async () => {
    const html = await render("en", usd(), explanation("en", false));
    expect([...html.matchAll(/data-survey-marker/g)]).toHaveLength(1);
    expect(html).toMatch(/<section class="survey-marker" aria-labelledby="survey-marker-title" data-survey-marker>/);
    expect(html).toMatch(/<h2 class="survey-marker__title" id="survey-marker-title">What surveyed professionals expect<\/h2>/);
    expect(html).toContain("Professionals surveyed by TCMB expect 42.50 by year-end (median of the answers, survey of 13 Nov 2026).");
    expect(html).toContain("Target date: 31 Dec 2026");
    expect(html).toContain("This survey is shown separately and is not used for the shaded ranges.");
    expect(html).toMatch(/data-survey-caption><bdi>TCMB Survey of Market Participants<\/bdi><\/p>/);
    const panel = html.indexOf("data-survey-marker");
    expect(html.lastIndexOf("data-outlook-chart", panel)).toBeGreaterThan(-1);
    expect(panel).toBeLessThan(html.indexOf("data-outlook-explanation"));
  });

  it("USD with no survey file: no panel element", async () => {
    const empty = mkdtempSync(join(tmpdir(), "ll-no-survey-"));
    try {
      const html = await withDataDir(empty, () => render("en", usd(), explanation("en", false)));
      expect(html).not.toContain("data-survey-marker");
      expect(html).not.toContain("survey-marker");
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });

  it("USD with an expired survey: no panel element", async () => {
    process.env.LL_BUILD_NOW = "2027-01-02T12:00:00Z";
    try {
      const html = await render("en", usd(), explanation("en", false));
      expect(html).not.toContain("survey-marker");
    } finally {
      process.env.LL_BUILD_NOW = "2026-11-30T12:00:00Z";
    }
  });

  it("expiry uses the Istanbul build day: 2026-12-31T22:00Z is already 1 Jan in Istanbul, so no panel", async () => {
    process.env.LL_BUILD_NOW = "2026-12-31T22:00:00Z";
    try {
      const html = await render("en", usd(), explanation("en", false));
      expect(html).not.toContain("data-survey-marker");
    } finally {
      process.env.LL_BUILD_NOW = "2026-11-30T12:00:00Z";
    }
  });

  it("EUR: no panel even with the survey file present", async () => {
    const eur = loadOutlookFile("EUR", FIXTURES);
    if (eur === null) throw new Error("no fixture EUR Outlook file");
    const html = await render("en", eur, explanation("en", false), "EUR");
    expect(html).not.toContain("survey-marker");
  });
});
