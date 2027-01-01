import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { HYPE_WORDS, PREDICTION_PHRASES, lintEventText } from "../../src/lib/content/editorial-lint";
import {
  checkCitations,
  checkNoH1,
  checkPageLinks,
  checkRawLinks,
  checkUnusedSources,
  legalRequirementError,
  linkedEventIds,
} from "../../src/lib/content/learn-checks";
import { lintStreetRates } from "../../src/lib/content/street-rate-lint";
import { learnMetaSchema, learnTextSchema } from "../../src/lib/content/learn-schemas";

// Story 6.3 (and 6.6, 6.7, 6.8): the six real, agent-written Learn Articles. Five were fact-checked and
// reviewed on 2027-01-01; the street-rates one waits for a lawyer. All pass every check-learn rule; their reviewed copies in the fixture build
// (tests/fixtures/site-learn/learn) are the same meta.yaml and text, marked reviewed. Story 6.8: the
// street-rates Article carries `requiresLegal: true` (never `legalReviewed` in src/content); its
// copy's meta.yaml adds `legalReviewed: true`.

const ARTICLES = [
  { id: "what-moves-a-currency", order: 1, charted: false },
  { id: "why-cant-anyone-predict-the-dollar", order: 2, charted: false },
  { id: "what-is-inflation", order: 3, charted: true },
  { id: "how-tcmb-rates-affect-the-lira", order: 4, charted: true },
  { id: "lira-in-2018-and-2021", order: 5, charted: false },
  { id: "official-vs-street-rates", order: 6, charted: false },
] as const;

/** Story 6.8: the one Article behind the legal gate. */
const LEGAL = "official-vs-street-rates";

/**
 * Story 6.7 (D1): the fixture copy of lira-in-2018-and-2021 links fixture Events (the real ones are
 * unreviewed) in place of the real Event ids, by this fixed map. Every other Article's copy is identical.
 */
const EVENT_MAP: Readonly<Record<string, string>> = {
  "2018-08-currency-crisis": "2022-03-fixture-euro-move",
  "2018-09-tcmb-rate-decision": "2023-06-fixture-rate-decision",
  "2021-11-tcmb-rate-cut": "2025-03-fixture-rate-decision",
  "2021-12-fx-protected-deposits": "2025-03-fixture-other",
};
const applyEventMap = (body: string): string =>
  body.replace(/#page-event-([a-z0-9-]+)(?![a-z0-9-])/g, (whole, id: string) => (Object.hasOwn(EVENT_MAP, id) ? `#page-event-${EVENT_MAP[id]}` : whole));
const LANGS = ["en", "tr"] as const;

const realUrl = (id: string, f: string) => new URL(`../../src/content/learn/${id}/${f}`, import.meta.url);
const fixtureUrl = (id: string, f: string) => new URL(`../fixtures/site-learn/learn/${id}/${f}`, import.meta.url);
const read = (url: URL) => readFileSync(url, "utf8");

/** Frontmatter (parsed) and body of a `{lang}.md`. */
function split(file: string): { fm: Record<string, unknown>; body: string; fmLines: number } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(file);
  if (!m) throw new Error("no frontmatter");
  const body = m[2] ?? "";
  return { fm: parse(m[1] ?? "") as Record<string, unknown>, body, fmLines: file.slice(0, file.length - body.length).split(/\r?\n/).length - 1 };
}

describe.each(ARTICLES)("src/content/learn/$id (the real Article)", ({ id, order, charted }) => {
  const meta = learnMetaSchema.parse(parse(read(realUrl(id, "meta.yaml"))));

  it(`has meta.yaml, tr.md and en.md; order ${order}; ${charted ? "charts declared" : "no charts"}; no legal flags`, () => {
    for (const f of ["meta.yaml", "tr.md", "en.md"]) expect(existsSync(realUrl(id, f)), f).toBe(true);
    expect(meta.order).toBe(order);
    if (charted) expect(meta.charts?.length ?? 0).toBeGreaterThan(0);
    else expect(meta.charts ?? []).toEqual([]);
    const raw = parse(read(realUrl(id, "meta.yaml"))) as Record<string, unknown>;
    expect(raw).not.toHaveProperty("legalReviewed");
    if (id === LEGAL) expect(raw.requiresLegal).toBe(true);
    else expect(raw).not.toHaveProperty("requiresLegal");
    expect(raw).not.toHaveProperty("streetPremiums");
    expect(legalRequirementError(id, meta)).toBeNull();
  });

  for (const lang of LANGS) {
    it(`${lang}.md: reviewed (except the legal-gated Article), and every check-learn rule passes`, () => {
      const { fm, body, fmLines } = split(read(realUrl(id, `${lang}.md`)));
      expect(fm.factChecked).toBe(id !== LEGAL);
      expect(fm.languageReviewed).toBe(id !== LEGAL);
      expect(learnTextSchema.safeParse(fm).success).toBe(true);
      expect(body.trim()).not.toBe("");
      expect(checkCitations(body, meta)).toEqual([]);
      expect(checkUnusedSources(body, meta)).toEqual([]);
      expect(checkRawLinks(body)).toEqual([]);
      expect(checkPageLinks(body)).toEqual([]);
      expect(checkNoH1(body, fmLines)).toEqual([]);
    });

    it(`${lang}.md: no "!", no hype words or prediction phrases in the title or body`, () => {
      const { fm, body } = split(read(realUrl(id, `${lang}.md`)));
      const text = `${String(fm.title)}\n${String(fm.description)}\n${body}`;
      expect(text).not.toContain("!");
      // HYPE_WORDS and PREDICTION_PHRASES matched at a word start, as the editorial lint does
      // (a substring match would flag e.g. TR "gösteriyor" for the hype stem "eriyor").
      expect(HYPE_WORDS[lang]!.length).toBeGreaterThan(0);
      expect(PREDICTION_PHRASES[lang]!.length).toBeGreaterThan(0);
      expect(lintEventText(text, lang)).toEqual([]);
      // Story 6.8: no street-rate figure for a restricted currency, in any real Article.
      expect(lintStreetRates(text)).toEqual([]);
    });

    it(`${lang}.md: the fixture copy is the same title, description and body, marked reviewed`, () => {
      const real = split(read(realUrl(id, `${lang}.md`)));
      const copy = split(read(fixtureUrl(id, `${lang}.md`)));
      expect(copy.fm).toEqual({ ...real.fm, factChecked: true, languageReviewed: true });
      expect(copy.body).toBe(applyEventMap(real.body));
    });
  }

  it(`the fixture copy has the same meta.yaml${id === LEGAL ? ", plus legalReviewed: true" : ""}`, () => {
    const real = parse(read(realUrl(id, "meta.yaml"))) as Record<string, unknown>;
    expect(parse(read(fixtureUrl(id, "meta.yaml")))).toEqual(id === LEGAL ? { ...real, legalReviewed: true } : real);
  });
});

describe("why-cant-anyone-predict-the-dollar", () => {
  const body = (lang: string) => split(read(realUrl("why-cant-anyone-predict-the-dollar", `${lang}.md`))).body;

  it("states that nobody can reliably predict exchange rates", () => {
    expect(body("en")).toContain("Nobody can reliably predict exchange rates.");
    expect(body("tr")).toContain("Kimse döviz kurlarını güvenilir biçimde tahmin edemez.");
  });

  for (const lang of LANGS) {
    it(`${lang}.md links to the USD/TRY Outlook and Sources & Method through #page- links`, () => {
      expect(body(lang)).toContain("](#page-outlook-usd-try)");
      expect(body(lang)).toContain("](#page-sources)");
    });
  }
});

// Story 6.6: the charts and site links of the inflation and interest-rate Articles.
describe("what-is-inflation", () => {
  it("charts the CPI series over its whole range", () => {
    const meta = learnMetaSchema.parse(parse(read(realUrl("what-is-inflation", "meta.yaml"))));
    expect(meta.charts).toEqual([{ series: "cpi-yoy", range: "all" }]);
  });
});

describe("how-tcmb-rates-affect-the-lira", () => {
  const body = (lang: string) => split(read(realUrl("how-tcmb-rates-affect-the-lira", `${lang}.md`))).body;

  it("charts the policy rate, then CPI, each over its whole range", () => {
    const meta = learnMetaSchema.parse(parse(read(realUrl("how-tcmb-rates-affect-the-lira", "meta.yaml"))));
    expect(meta.charts).toEqual([
      { series: "policy-rate", range: "all" },
      { series: "cpi-yoy", range: "all" },
    ]);
  });

  for (const lang of LANGS) {
    it(`${lang}.md links to past TCMB decisions and What's Ahead through #page- links`, () => {
      expect(body(lang)).toContain("](#page-events-tcmb-decision)");
      expect(body(lang)).toContain("](#page-ahead)");
    });
  }
});

// Story 6.7: the 2018 and 2021 Article links four Event Summaries and the USD/TRY Currency page.
describe("lira-in-2018-and-2021", () => {
  const ID = "lira-in-2018-and-2021";
  const realBody = (lang: string) => split(read(realUrl(ID, `${lang}.md`))).body;
  const copyBody = (lang: string) => split(read(fixtureUrl(ID, `${lang}.md`))).body;

  it("has no charts", () => {
    const meta = learnMetaSchema.parse(parse(read(realUrl(ID, "meta.yaml"))));
    expect(meta.charts ?? []).toEqual([]);
  });

  for (const lang of LANGS) {
    it(`${lang}.md links exactly the four real Events and the USD/TRY Currency page; each Event directory exists`, () => {
      const body = realBody(lang);
      expect(linkedEventIds(body)).toEqual(Object.keys(EVENT_MAP));
      expect(body).toContain("](#page-currency-usd)");
      for (const id of Object.keys(EVENT_MAP)) {
        expect(existsSync(new URL(`../../src/content/events/${id}/`, import.meta.url)), id).toBe(true);
      }
    });

    it(`${lang}.md: the fixture copy links the mapped fixture Events, which exist in the fixture build`, () => {
      const body = copyBody(lang);
      expect(linkedEventIds(body)).toEqual(Object.values(EVENT_MAP));
      expect(body).toContain("](#page-currency-usd)");
      expect(body).not.toBe(realBody(lang));
      for (const id of Object.values(EVENT_MAP)) {
        expect(existsSync(new URL(`../fixtures/site-events/events/${id}/`, import.meta.url)), id).toBe(true);
      }
    });
  }
});

// Story 6.8: the street-rates Article, behind the legal gate.
describe("official-vs-street-rates", () => {
  const realMeta = () => learnMetaSchema.parse(parse(read(realUrl(LEGAL, "meta.yaml"))));
  const body = (lang: string) => split(read(realUrl(LEGAL, `${lang}.md`))).body;

  it("requires the legal review, has none, no charts and no streetPremiums", () => {
    const meta = realMeta();
    expect(meta.requiresLegal).toBe(true);
    expect(meta.legalReviewed).toBe(false);
    expect(meta.charts ?? []).toEqual([]);
    expect(meta.streetPremiums).toBeUndefined();
  });

  it("the fixture copy is legally reviewed (so the fixture build publishes it)", () => {
    const copy = learnMetaSchema.parse(parse(read(fixtureUrl(LEGAL, "meta.yaml"))));
    expect(copy).toMatchObject({ requiresLegal: true, legalReviewed: true });
    expect(copy.streetPremiums).toBeUndefined();
  });

  for (const lang of LANGS) {
    it(`${lang}.md: no figure at all in the text (no street figure for any currency), and it links Sources & Method`, () => {
      const { fm } = split(read(realUrl(LEGAL, `${lang}.md`)));
      // Link targets (source ids) may hold digits; the prose may not.
      const prose = `${String(fm.title)}\n${String(fm.description)}\n${body(lang).replace(/\]\([^)]*\)/g, "]")}`;
      expect(prose).not.toMatch(/\p{Nd}/u);
      expect(body(lang)).toContain("](#page-sources)");
    });
  }

  it("states that nobody can reliably predict exchange rates", () => {
    expect(body("en")).toContain("Nobody can reliably predict exchange rates");
    expect(body("tr")).toContain("Hiç kimse döviz kurlarını, resmî ya da sokak kuru olsun, güvenilir biçimde tahmin edemez.");
  });
});
