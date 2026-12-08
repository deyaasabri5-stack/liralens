import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { externalUrls } from "../../src/lib/content/translation-checks";
import { stripLinkTargets } from "../../src/lib/content/editorial-lint";

// Story 7.10: the Russian agent drafts of every real Event Summary and Upcoming note (the twin of
// events-upcoming-ar.test.ts). The drafts stay unreviewed: both flags false and no reviewedAgainst.
// Items come from the folders, so a new Event or note needs its ru.md too. The header's hash is not
// compared with the current en.md: an edited source makes the draft stale, which the review pass handles.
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

describe("Story 7.10 Russian drafts (real content)", () => {
  it("finds Events and Upcoming notes", () => {
    expect(items.filter((i) => i.collection === "events").length).toBeGreaterThan(0);
    expect(items.filter((i) => i.collection === "upcoming").length).toBeGreaterThan(0);
  });

  for (const item of items) {
    it(`${item.collection}/${item.id}/ru.md: D1 header, flags false, same citations as en.md`, () => {
      const ru = split(join(item.dir, "ru.md"));
      const en = split(join(item.dir, "en.md"));
      expect(ru.rawFm.split(/\r?\n/)[0]!).toMatch(HEADER);
      expect(ru.data.factChecked).toBe(false);
      expect(ru.data.languageReviewed).toBe(false);
      expect(ru.data).not.toHaveProperty("reviewedAgainst");
      expect(typeof ru.data.title).toBe("string");
      expect(ru.data.title).toMatch(/[А-яЁё]/);
      expect(ru.body).toMatch(/[А-яЁё]{4}/); // the body is Russian too, not pasted English
      expect(cited(ru.body)).toEqual(cited(en.body));
      expect([...externalUrls(ru.body)]).toEqual([]);
      for (const text of [ru.data.title as string, ru.body]) {
        const prose = stripLinkTargets(text);
        expect(text).not.toContain("!");
        expect(text).not.toMatch(/<bdi\b/i); // Russian is LTR
        expect(prose).not.toMatch(/\d\.\d/); // decimal comma
        expect(prose).not.toMatch(/(?<!\u00A0)%/); // a no-break space (U+00A0) before %
      }
    });
  }
});
