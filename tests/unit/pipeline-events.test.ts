import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readPublishedEvents } from "../../pipeline/events";
import { tempDir } from "./pipeline-helpers";

// Story 2.5: the published Events the marker-owed alerts match against.
const FIXTURES = fileURLToPath(new URL("../fixtures/pipeline-events/", import.meta.url));

describe("readPublishedEvents", () => {
  it("keeps Events with at least one publishable language and reports invalid ones", () => {
    const { events, problems } = readPublishedEvents(FIXTURES);
    expect(events).toEqual([
      { id: "eur-pairs-published", rateDate: "2026-11-27", scope: "pairs", pairs: ["EUR/TRY"] },
      { id: "lira-wide-published", rateDate: "2026-11-26", scope: "lira-wide" },
      { id: "mixed-languages", rateDate: "2026-11-25", scope: "lira-wide" },
    ]);
    expect(problems).toHaveLength(4);
    expect(problems[0]).toMatch(/^invalid-frontmatter\/en\.md: frontmatter/);
    expect(problems[1]).toMatch(/^invalid-meta\/meta\.yaml: causeUnclear/);
    expect(problems[2]).toMatch(/^mixed-languages\/tr\.md: frontmatter/);
    expect(problems[3]).toBe("no-meta/meta.yaml: missing");
  });

  it("keeps an Event with one published language even when another language file is invalid (problem still listed)", () => {
    const { events, problems } = readPublishedEvents(FIXTURES);
    expect(events.map((e) => e.id)).toContain("mixed-languages");
    expect(problems.some((p) => p.startsWith("mixed-languages/tr.md"))).toBe(true);
  });

  it("ignores an Event with no publishable language (factChecked and languageReviewed both needed)", () => {
    const { events } = readPublishedEvents(FIXTURES);
    expect(events.map((e) => e.id)).not.toContain("unpublished");
  });

  it("gives no Events for a missing or empty directory", () => {
    expect(readPublishedEvents(join(tempDir(), "nope"))).toEqual({ events: [], problems: [] });
    expect(readPublishedEvents(tempDir())).toEqual({ events: [], problems: [] });
  });

  it("reports unreadable YAML and skips stray files and hidden entries", () => {
    const dir = tempDir();
    mkdirSync(join(dir, "bad-yaml"));
    writeFileSync(join(dir, "bad-yaml", "meta.yaml"), "type: [unclosed\n");
    writeFileSync(join(dir, "stray.txt"), "x");
    mkdirSync(join(dir, ".hidden"));
    const { events, problems } = readPublishedEvents(dir);
    expect(events).toEqual([]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^bad-yaml: unreadable/);
  });

  it("reads the real src/content/events without problems", () => {
    const real = fileURLToPath(new URL("../../src/content/events/", import.meta.url));
    expect(readPublishedEvents(real).problems).toEqual([]);
  });
});
