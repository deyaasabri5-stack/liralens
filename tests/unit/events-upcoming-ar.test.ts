import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { eventSourceSchema, SOURCE_LANG } from "../../src/lib/content/event-schemas";
import { sourceLangAttrs } from "../../src/lib/content/event-view";
import { externalUrls } from "../../src/lib/content/translation-checks";

// Story 7.9: the Arabic agent drafts of every real Event Summary and Upcoming note, and the source
// `lang` field (D2). The drafts stay unreviewed: both flags false and no reviewedAgainst. Items come
// from the folders, so a new Event or note needs its ar.md too (a draft made after its TR/EN text was published says so in its header). The header's hash is not compared with
// the current en.md: an edited source makes the draft stale, which the review pass handles.
const root = fileURLToPath(new URL("../..", import.meta.url));
const COLLECTIONS = [
  { name: "events", dir: join(root, "src/content/events") },
  { name: "upcoming", dir: join(root, "src/content/upcoming") },
] as const;
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/;
const HEADER =
  /^# Agent draft \(Story \d+\.\d+\): translated from en\.md \(sha256 [0-9a-f]{12}\) of \d{4}-\d{2}-\d{2}\. The TR\/EN text (?:is itself an unreviewed draft|was published on \d{4}-\d{2}-\d{2}); redo or re-check this file if it changes\.$/;

const items = COLLECTIONS.flatMap(({ name, dir }) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .map((d) => ({ collection: name, id: d.name, dir: join(dir, d.name) })),
);

const cited = (body: string): string[] => [...new Set([...body.matchAll(/\]\(#src-([a-z0-9-]+)\)/g)].map((m) => m[1]!))].sort();
const split = (path: string) => {
  const m = FRONTMATTER.exec(readFileSync(path, "utf8"));
  if (!m) throw new Error(`${path}: no frontmatter`);
  return { rawFm: m[1]!, data: parse(m[1]!) as Record<string, unknown>, body: m[2]! };
};

describe("Story 7.9 Arabic drafts (real content)", () => {
  it("finds Events and Upcoming notes", () => {
    expect(items.filter((i) => i.collection === "events").length).toBeGreaterThan(0);
    expect(items.filter((i) => i.collection === "upcoming").length).toBeGreaterThan(0);
  });

  for (const item of items) {
    it(`${item.collection}/${item.id}/ar.md: D1 header, flags false, same citations as en.md`, () => {
      const ar = split(join(item.dir, "ar.md"));
      const en = split(join(item.dir, "en.md"));
      expect(ar.rawFm.split(/\r?\n/)[0]!).toMatch(HEADER);
      expect(ar.data.factChecked).toBe(false);
      expect(ar.data.languageReviewed).toBe(false);
      expect(ar.data).not.toHaveProperty("reviewedAgainst");
      expect(typeof ar.data.title).toBe("string");
      expect(ar.data.title).toMatch(/[؀-ۿ]/);
      expect(cited(ar.body)).toEqual(cited(en.body));
      expect([...externalUrls(ar.body)]).toEqual([]);
      for (const text of [ar.data.title as string, ar.body]) {
        expect(text).not.toMatch(/[٠-٩۰-۹]/); // Western digits only
        expect(text).not.toContain("!");
      }
    });

    it(`${item.collection}/${item.id}/meta.yaml: every source has a valid lang`, () => {
      const meta = parse(readFileSync(join(item.dir, "meta.yaml"), "utf8")) as { sources: Record<string, unknown>[] };
      expect(meta.sources.length).toBeGreaterThan(0);
      for (const s of meta.sources) {
        expect(typeof s.lang, String(s.id)).toBe("string");
        expect(s.lang).toMatch(SOURCE_LANG);
        expect(eventSourceSchema.safeParse(s).success).toBe(true);
      }
    });
  }
});

describe("eventSourceSchema lang (D2)", () => {
  const base = { id: "x", kind: "news", title: "T", url: "https://example.org/", accessed: "2026-12-01" };
  it("accepts BCP 47 codes and an absent lang", () => {
    for (const lang of ["en", "tr", "ar", "fil", "zh-Hant", "en-GB"]) expect(eventSourceSchema.safeParse({ ...base, lang }).success, lang).toBe(true);
    expect(eventSourceSchema.safeParse(base).success).toBe(true);
  });
  it("rejects malformed codes", () => {
    for (const lang of ["", "EN", "english", "e", "en_GB", "en-"]) expect(eventSourceSchema.safeParse({ ...base, lang }).success, lang).toBe(false);
  });
});

describe("sourceLangAttrs() (D2)", () => {
  it("adds nothing without a lang or in the page language", () => {
    expect(sourceLangAttrs(undefined, "ar")).toEqual({});
    expect(sourceLangAttrs("en", "en")).toEqual({});
  });
  it("adds lang, and dir only when the direction differs from the page's", () => {
    expect(sourceLangAttrs("en", "ar")).toEqual({ lang: "en", dir: "ltr" });
    expect(sourceLangAttrs("tr", "ar")).toEqual({ lang: "tr", dir: "ltr" });
    expect(sourceLangAttrs("tr", "en")).toEqual({ lang: "tr" });
    expect(sourceLangAttrs("ar", "en")).toEqual({ lang: "ar", dir: "rtl" });
    expect(sourceLangAttrs("ar-EG", "tr")).toEqual({ lang: "ar-EG", dir: "rtl" });
  });
  it("reads RTL languages outside the locale table as rtl", () => {
    for (const code of ["fa", "he", "ur", "ps", "ckb", "yi", "dv", "fa-IR"]) expect(sourceLangAttrs(code, "en"), code).toEqual({ lang: code, dir: "rtl" });
    expect(sourceLangAttrs("he", "ar")).toEqual({ lang: "he" });
  });
  it("reads an unknown code as ltr", () => {
    expect(sourceLangAttrs("de", "ar")).toEqual({ lang: "de", dir: "ltr" });
    expect(sourceLangAttrs("de", "en")).toEqual({ lang: "de" });
  });
});
