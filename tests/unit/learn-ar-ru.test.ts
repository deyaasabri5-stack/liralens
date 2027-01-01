import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { lintEventText, stripLinkTargets } from "../../src/lib/content/editorial-lint";
import { SOURCE_LANG } from "../../src/lib/content/event-schemas";
import { learnMetaSchema, learnTextSchema } from "../../src/lib/content/learn-schemas";
import { lintStreetRates } from "../../src/lib/content/street-rate-lint";
import { externalUrls, sourceHash } from "../../src/lib/content/translation-checks";

// Story 7.11: the Arabic and Russian agent drafts of every real Learn Article (D1), the source `lang`
// of every real Learn source (D2) and the street-rates Article's own legal flags. The drafts stay
// unreviewed: both flags false and no reviewedAgainst. Articles come from the folders, so a new
// Article needs its ar.md and ru.md too. The header's hash is not compared with the current en.md:
// an edited source makes the draft stale, which the review pass handles.
const root = fileURLToPath(new URL("../..", import.meta.url));
const LEARN = join(root, "src/content/learn");
const LEGAL = "official-vs-street-rates";
const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/;
const HEADER =
  /^# Agent draft \(Story 7\.11\): translated from en\.md \(sha256 [0-9a-f]{12}\) of \d{4}-\d{2}-\d{2}\. The TR\/EN text is itself an unreviewed draft; redo or re-check this file if it changes\.$/;
const LEGAL_HEADER = /^# Pending legal review: a lawyer must review this translation itself /;

const ids = readdirSync(LEARN, { withFileTypes: true })
  .filter((d) => d.isDirectory() && !d.name.startsWith("."))
  .map((d) => d.name);

/** Each distinct `#src-`/`#page-` target, sorted. */
const targets = (body: string, kind: "src" | "page"): string[] =>
  [...new Set([...body.matchAll(new RegExp(`\\]\\(#${kind}-([a-z0-9-]+)\\)`, "g"))].map((m) => m[1]!))].sort();
const split = (path: string) => {
  const m = FRONTMATTER.exec(readFileSync(path, "utf8"));
  if (!m) throw new Error(`${path}: no frontmatter`);
  return { rawFm: m[1]!, data: parse(m[1]!) as Record<string, unknown>, body: m[2]! };
};

describe("Story 7.11 Arabic and Russian Learn drafts (real content)", () => {
  it("finds exactly the six Articles", () => {
    expect([...ids].sort()).toEqual([
      "how-tcmb-rates-affect-the-lira",
      "lira-in-2018-and-2021",
      "official-vs-street-rates",
      "what-is-inflation",
      "what-moves-a-currency",
      "why-cant-anyone-predict-the-dollar",
    ]);
  });

  for (const id of ids) {
    const en = () => split(join(LEARN, id, "en.md"));
    for (const lang of ["ar", "ru"] as const) {
      it(`${id}/${lang}.md: review state, same citations and page links as en.md, lint clean`, () => {
        const file = split(join(LEARN, id, `${lang}.md`));
        const lines = file.rawFm.split(/\r?\n/);
        // All but the legal-gated Article were reviewed on 2027-01-01 (docs/language-review.md).
        const reviewed = id !== LEGAL;
        if (!reviewed) expect(lines[0]!).toMatch(HEADER);
        expect(file.data.factChecked).toBe(reviewed);
        expect(file.data.languageReviewed).toBe(reviewed);
        expect(file.data.reviewedAgainst).toEqual(
          reviewed ? { lang: "en", sha256: sourceHash(en().data.title as string, en().body, { description: en().data.description as string }) } : undefined,
        );
        expect(learnTextSchema.safeParse(file.data).success).toBe(true);
        if (id === LEGAL) {
          expect(lines[1]!).toMatch(LEGAL_HEADER);
          expect(file.data.requiresLegal).toBe(true);
          expect(file.data.legalReviewed).toBe(false);
        } else {
          expect(file.data).not.toHaveProperty("requiresLegal");
          expect(file.data).not.toHaveProperty("legalReviewed");
        }
        const title = file.data.title as string;
        const description = file.data.description as string;
        const script = lang === "ar" ? /[؀-ۿ]{3}/ : /[А-яЁё]{4}/;
        for (const text of [title, description, file.body]) expect(text).toMatch(script);
        expect(targets(file.body, "src")).toEqual(targets(en().body, "src"));
        expect(targets(file.body, "page")).toEqual(targets(en().body, "page"));
        expect([...externalUrls(file.body)]).toEqual([]);
        const all = `${title}\n${description}\n${file.body}`;
        expect(all).not.toContain("!");
        expect(lintEventText(all, lang)).toEqual([]);
        expect(lintStreetRates(all)).toEqual([]);
        if (lang === "ar") {
          expect(all).not.toMatch(/[٠-٩۰-۹]/); // Western digits only
          // Every number in the body sits inside a <bdi> (7.9 pattern); link targets do not count.
          const outside = stripLinkTargets(file.body).replace(/<bdi>[^<]*<\/bdi>/g, "");
          expect(outside).not.toMatch(/\d/);
        } else {
          for (const text of [title, description, file.body]) {
            const prose = stripLinkTargets(text);
            expect(text).not.toMatch(/<bdi\b/i); // Russian is LTR
            expect(prose).not.toMatch(/\d\.\d/); // decimal comma
            expect(prose).not.toMatch(/(?<! )%/); // a no-break space (U+00A0) before %
          }
        }
      });
    }

    it(`${id}/meta.yaml: every source has a valid lang (D2)`, () => {
      const raw = parse(readFileSync(join(LEARN, id, "meta.yaml"), "utf8")) as { sources: Record<string, unknown>[] };
      expect(raw.sources.length).toBeGreaterThan(0);
      for (const s of raw.sources) {
        expect(typeof s.lang, String(s.id)).toBe("string");
        expect(s.lang).toMatch(SOURCE_LANG);
        // Resmî Gazete titles are Turkish; every other real Learn source title is English.
        expect(s.lang, String(s.id)).toBe(String(s.id).startsWith("resmi-gazete") ? "tr" : "en");
      }
      expect(learnMetaSchema.safeParse(raw).success).toBe(true);
    });
  }
});
