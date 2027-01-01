import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parse as parseYaml } from "yaml";
import { fixedTextSchema, pageTextSchema } from "../../src/lib/content/schemas";
import { sourceHash } from "../../src/lib/content/translation-checks";

// Story 7.7: the agent-drafted Arabic and Russian fixed texts and trust pages. Each is an unreviewed
// draft (Epic 7 rule: an agent never marks its own text reviewed), carries the file's own legal gate
// where its item needs a legal review (D1), and keeps every placeholder, marker, heading, list, number
// and [PLACEHOLDER] mark of en.md, with the registered Data Source names isolated in <bdi>.

const FIXED_IDS = [
  "disclaimer",
  "derived-peg",
  "derived-through-try",
  "outlook-explanation",
  "outlook-explanation-all-held",
  "sources-calculations",
  "sources-corrections",
  "sources-data",
  "sources-editorial",
  "sources-outlook-backtest",
  "sources-outlook-method",
] as const;
const PAGE_IDS = ["about", "privacy", "sources", "terms"] as const;
/** The items whose AR/RU files need their own legal review (D1). */
const LEGAL = new Set(["fixed/disclaimer", "pages/privacy", "pages/terms"]);
/** Language-Reviewed on 2027-01-01 (docs/language-review.md); the others are still drafts. */
const REVIEWED_ITEMS = new Set([
  "fixed/derived-peg",
  "fixed/derived-through-try",
  "fixed/sources-calculations",
  "fixed/sources-corrections",
  "fixed/sources-data",
  "fixed/sources-editorial",
  "pages/sources",
]);
const LANGS = ["ar", "ru"] as const;

const ITEMS = [...FIXED_IDS.map((id) => `fixed/${id}`), ...PAGE_IDS.map((id) => `pages/${id}`)];

const read = (path: string) => readFileSync(new URL(`../../src/content/${path}`, import.meta.url), "utf8");
const split = (file: string) => {
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(file);
  if (!match) throw new Error("no frontmatter");
  return { front: match[1] ?? "", body: (match[2] ?? "").trim() };
};

const placeholders = (body: string) => [...new Set([...body.matchAll(/\{([^}]*)\}/g)].map((m) => m[1]))].sort();
const headings = (body: string) => [...body.matchAll(/^(#{1,6}) /gm)].map((m) => m[1]);
const listItems = (body: string) => body.match(/^\s*(?:[-*]|\d+\.) /gm)?.length ?? 0;
const marks = (body: string) => body.match(/\[PLACEHOLDER\]/g)?.length ?? 0;
const digits = (body: string) => (body.match(/[0-9]+/g) ?? []).sort();
/** Placeholders that must stand alone in their own paragraph (table/split markers). */
const loneMarkers = (body: string) =>
  body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => /^\{[A-Za-z]+\}$/.test(p));
const REGISTERED = /TCMB|EVDS|ECB|TÜİK/;
const outsideBdi = (body: string) => body.replace(/<bdi>[\s\S]*?<\/bdi>/g, "");

describe.each(ITEMS)("src/content/%s", (item) => {
  const en = split(read(`${item}/en.md`)).body;

  describe.each(LANGS)("%s.md", (lang) => {
    const file = read(`${item}/${lang}.md`);
    const { front, body } = split(file);
    const data = parseYaml(front) as Record<string, unknown>;

    it("has the expected review state; a draft says what it was translated from", () => {
      const schema = item.startsWith("fixed/") ? fixedTextSchema : pageTextSchema;
      const flags = schema.parse(data);
      const reviewed = REVIEWED_ITEMS.has(item);
      expect(flags.factChecked).toBe(reviewed);
      expect(flags.languageReviewed).toBe(reviewed);
      if (reviewed) expect(data.reviewedAgainst).toEqual({ lang: "en", sha256: sourceHash(undefined, en) });
      else expect(data).not.toHaveProperty("reviewedAgainst");
      expect(flags.legalReviewed).toBe(false);
      if (!reviewed) expect(front).toMatch(/^# Agent draft .*translated from the TR\/EN drafts of 2026-12-08.*re-checked if they change/m);
      expect(body).not.toBe("");
    });

    it(LEGAL.has(item) ? "declares its own legal gate (requiresLegal: true)" : "needs no legal gate of its own", () => {
      expect(data.requiresLegal === true).toBe(LEGAL.has(item));
    });

    it("keeps every placeholder, lone marker, heading, list item, number and [PLACEHOLDER] mark of en.md", () => {
      expect(placeholders(body), `${item}/${lang}.md placeholders`).toEqual(placeholders(en));
      expect(loneMarkers(body), `${item}/${lang}.md lone markers`).toEqual(loneMarkers(en));
      expect(headings(body), `${item}/${lang}.md headings`).toEqual(headings(en));
      expect(listItems(body), `${item}/${lang}.md list items`).toBe(listItems(en));
      expect(marks(body), `${item}/${lang}.md [PLACEHOLDER] marks`).toBe(marks(en));
      expect(digits(body), `${item}/${lang}.md numbers`).toEqual(digits(en));
    });

    it("wraps every registered Data Source name or code in <bdi>, and no placeholder in one", () => {
      expect(outsideBdi(body), `${item}/${lang}.md`).not.toMatch(REGISTERED);
      for (const [, inner] of body.matchAll(/<bdi>([\s\S]*?)<\/bdi>/g)) expect(inner).not.toMatch(/[{}]/);
    });

    it("has no exclamation mark", () => {
      expect(body).not.toMatch(/[!！]/);
    });
  });
});

describe("the legal items' meta.yaml (Story 7.7, D1)", () => {
  it.each([...LEGAL])("%s/meta.yaml makes its translations need their own legal review", (item) => {
    const meta = parseYaml(read(`${item}/meta.yaml`)) as Record<string, unknown>;
    expect(meta.requiresLegal === true || meta.translationsRequireLegal === true).toBe(true);
  });
});

describe("the TR/EN texts stay as they were", () => {
  it("TR/EN legal files declare no file-level legal flag (the item's meta.yaml carries it)", () => {
    for (const item of LEGAL) {
      for (const lang of ["tr", "en"]) expect(split(read(`${item}/${lang}.md`)).front).not.toMatch(/^(?:requiresLegal|legalReviewed):/m);
    }
  });
});

describe("the fixture copies (Story 7.7, D4)", () => {
  const readFixture = (path: string) => readFileSync(new URL(`../fixtures/${path}`, import.meta.url), "utf8");
  /** fixture path → [draft path, expected flags]. Bodies equal the draft's ([PLACEHOLDER] → "(fixture)"). */
  const REVIEWED = { factChecked: true, languageReviewed: true };
  const DRAFT = { factChecked: false, languageReviewed: false };
  const LEGAL_DONE = { requiresLegal: true, legalReviewed: true };
  const LEGAL_OPEN = { requiresLegal: true, legalReviewed: false };
  const COPIES: Record<string, [string, Record<string, boolean>]> = {
    "site-pages/about/ar.md": ["pages/about/ar.md", REVIEWED],
    "site-pages/about/ru.md": ["pages/about/ru.md", REVIEWED],
    "site-pages/sources/ar.md": ["pages/sources/ar.md", REVIEWED],
    "site-pages/sources/ru.md": ["pages/sources/ru.md", REVIEWED],
    "site-pages/privacy/ar.md": ["pages/privacy/ar.md", { ...REVIEWED, ...LEGAL_DONE }],
    "site-pages/privacy/ru.md": ["pages/privacy/ru.md", { ...REVIEWED, ...LEGAL_OPEN }],
    "site-pages/terms/ru.md": ["pages/terms/ru.md", { ...REVIEWED, ...LEGAL_DONE }],
    "site-pages/terms/ar.md": ["pages/terms/ar.md", { ...DRAFT, ...LEGAL_OPEN }],
    "site-fixed/disclaimer/tr.md": ["fixed/disclaimer/tr.md", REVIEWED],
    "site-fixed/disclaimer/en.md": ["fixed/disclaimer/en.md", REVIEWED],
    "site-fixed/disclaimer/ar.md": ["fixed/disclaimer/ar.md", { ...REVIEWED, ...LEGAL_DONE }],
    "site-fixed/disclaimer/ru.md": ["fixed/disclaimer/ru.md", { ...REVIEWED, ...LEGAL_DONE }],
    "site-fixed/outlook-explanation/ar.md": ["fixed/outlook-explanation/ar.md", REVIEWED],
    "site-fixed/outlook-explanation/ru.md": ["fixed/outlook-explanation/ru.md", DRAFT],
    "site-fixed/sources-outlook-method/tr.md": ["fixed/sources-outlook-method/tr.md", REVIEWED],
    "site-fixed/sources-outlook-method/en.md": ["fixed/sources-outlook-method/en.md", REVIEWED],
    "site-fixed/sources-outlook-method/ar.md": ["fixed/sources-outlook-method/ar.md", REVIEWED],
  };

  it.each(Object.entries(COPIES))("%s: the draft's body, with the intended fixture flags", (fixture, [draft, flags]) => {
    const copy = split(readFixture(fixture));
    expect(copy.body).toBe(split(read(draft)).body.replaceAll("[PLACEHOLDER]", "(fixture)"));
    const { reviewedAgainst, ...front } = parseYaml(copy.front) as Record<string, unknown>;
    expect(front).toEqual(flags);
    // Story 7.8 (D2): a publishable AR/RU copy records the source it is treated as reviewed against
    // (check-translations verifies the hash); drafts and TR/EN copies carry none.
    const publishable = flags.factChecked && flags.languageReviewed && (flags.requiresLegal !== true || flags.legalReviewed === true);
    const translation = /\/(?:ar|ru)\.md$/.test(fixture);
    expect(reviewedAgainst === undefined ? undefined : (reviewedAgainst as { lang: string }).lang).toBe(publishable && translation ? "en" : undefined);
  });

  it("the Disclaimer overlay keeps the real meta.yaml (required)", () => {
    expect(parseYaml(readFixture("site-fixed/disclaimer/meta.yaml"))).toEqual(parseYaml(read("fixed/disclaimer/meta.yaml")));
  });

  it("each fixture README names the Story 7.7 copies as fixtures", () => {
    const fixedReadme = readFixture("site-fixed/README.md");
    for (const id of ["disclaimer", "outlook-explanation", "sources-outlook-method"]) expect(fixedReadme).toContain(`\`${id}\``);
    expect(fixedReadme).toMatch(/Story 7\.7/);
    expect(readFixture("site-pages/README.md")).toMatch(/Story 7\.7/);
  });
});
