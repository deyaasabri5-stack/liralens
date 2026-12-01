import { describe, expect, it } from "vitest";
import {
  NO_DATE_MESSAGE,
  upcomingMetaId,
  upcomingMetaSchema,
  upcomingTextId,
  upcomingTextSchema,
} from "../../src/lib/content/upcoming-schemas";

// Story 4.2: the strict schemas and id rule of src/content/upcoming/{id}/meta.yaml + {lang}.md.

const SOURCE = { id: "tcmb-press", kind: "official", title: "Press release", url: "https://www.tcmb.gov.tr/x", accessed: "2026-12-01" };
const TEXT = { title: "TCMB rate decision", factChecked: false, languageReviewed: false };
const messages = (r: { success: boolean; error?: { issues: { message: string }[] } }) => r.error?.issues.map((i) => i.message) ?? [];

describe("upcomingTextSchema", () => {
  it("accepts {title, factChecked, languageReviewed}", () => {
    expect(upcomingTextSchema.safeParse(TEXT).success).toBe(true);
  });

  it("rejects a date key, pointing to the calendar file", () => {
    const r = upcomingTextSchema.safeParse({ ...TEXT, date: "2026-12-10" });
    expect(messages(r)).toEqual([NO_DATE_MESSAGE]);
    expect(NO_DATE_MESSAGE).toContain("data/calendar/events.json");
  });

  it("rejects unknown keys and missing flags", () => {
    expect(upcomingTextSchema.safeParse({ ...TEXT, excerpt: "x" }).success).toBe(false);
    expect(upcomingTextSchema.safeParse({ title: "x", factChecked: true }).success).toBe(false);
    expect(upcomingTextSchema.safeParse({ ...TEXT, title: " " }).success).toBe(false);
  });
});

describe("upcomingMetaSchema", () => {
  it("accepts {sources}", () => {
    expect(upcomingMetaSchema.safeParse({ sources: [SOURCE] }).success).toBe(true);
  });

  it("rejects a date key, pointing to the calendar file", () => {
    expect(messages(upcomingMetaSchema.safeParse({ sources: [SOURCE], date: "2026-12-10" }))).toEqual([NO_DATE_MESSAGE]);
  });

  it("rejects duplicate source ids, no sources, and unknown keys", () => {
    expect(messages(upcomingMetaSchema.safeParse({ sources: [SOURCE, SOURCE] }))).toEqual(['Duplicate source id "tcmb-press"']);
    expect(upcomingMetaSchema.safeParse({ sources: [] }).success).toBe(false);
    expect(upcomingMetaSchema.safeParse({ sources: [SOURCE], type: "tcmb-decision" }).success).toBe(false);
    expect(upcomingMetaSchema.safeParse({ sources: [{ ...SOURCE, url: "http://x.org" }] }).success).toBe(false);
  });
});

describe("upcoming ids", () => {
  it("maps {id}/{lang}.md and {id}/meta.yaml", () => {
    expect(upcomingTextId({ entry: "tcmb-decision-2026-12-10/en.md" })).toBe("tcmb-decision-2026-12-10/en");
    expect(upcomingMetaId({ entry: "cpi-release-2026-12-03/meta.yaml" })).toBe("cpi-release-2026-12-03");
  });

  it("throws for a bad id or language", () => {
    expect(() => upcomingTextId({ entry: "Tcmb_Decision/en.md" })).toThrow(/kebab-case/);
    expect(() => upcomingTextId({ entry: "tcmb-decision-2026-12-10/de.md" })).toThrow(/not a content language/);
    expect(() => upcomingMetaId({ entry: "Bad Id/meta.yaml" })).toThrow(/kebab-case/);
  });
});
