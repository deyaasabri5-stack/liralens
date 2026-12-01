import { describe, expect, it } from "vitest";
import { eventMetaId, eventMetaSchema, eventTextId, eventTextSchema } from "../../src/lib/content/event-schemas";

// Strict Event schemas and the entry-id rule (Story 2.4).

const OFFICIAL = { id: "off", kind: "official", title: "Official", url: "https://example.org/a", accessed: "2026-12-01" };
const NEWS = { id: "news", kind: "news", title: "News", outlet: "Example", url: "https://example.org/b", accessed: "2026-12-01" };
const META = {
  type: "tcmb-decision",
  scope: "lira-wide",
  date: "2026-11-27",
  time: "16:00",
  rateDate: "2026-11-30",
  causeUnclear: false,
  sources: [OFFICIAL, NEWS],
};
const ok = (v: unknown) => eventMetaSchema.safeParse(v).success;

describe("eventMetaSchema", () => {
  it("accepts a valid lira-wide meta and a valid pairs meta", () => {
    expect(ok(META)).toBe(true);
    expect(ok({ ...META, scope: "pairs", pairs: ["USD/TRY", "EUR/TRY"] })).toBe(true);
  });

  it.each([
    ["scope pairs without pairs", { ...META, scope: "pairs" }],
    ["scope pairs with empty pairs", { ...META, scope: "pairs", pairs: [] }],
    ["pairs with scope lira-wide", { ...META, pairs: ["USD/TRY"] }],
    ["unknown currency XXX/TRY", { ...META, scope: "pairs", pairs: ["XXX/TRY"] }],
    ["TRY/TRY", { ...META, scope: "pairs", pairs: ["TRY/TRY"] }],
    ["lower-case usd/TRY", { ...META, scope: "pairs", pairs: ["usd/TRY"] }],
    ["duplicate pair", { ...META, scope: "pairs", pairs: ["USD/TRY", "USD/TRY"] }],
    ["extra excerpt key", { ...META, excerpt: "copied" }],
    ["extra image key", { ...META, image: "a.png" }],
    ["unknown type", { ...META, type: "rumour" }],
    ["bad time", { ...META, time: "4pm" }],
    ["bad date", { ...META, date: "2026-02-30" }],
    ["a timestamp, not a string", { ...META, date: new Date(Date.UTC(2026, 10, 27)) }],
    ["no sources", { ...META, sources: [] }],
    ["http source url", { ...META, sources: [{ ...OFFICIAL, url: "http://example.org" }, NEWS] }],
    ["extra quote key in a source", { ...META, sources: [{ ...OFFICIAL, quote: "x" }, NEWS] }],
    ["bad source kind", { ...META, sources: [{ ...OFFICIAL, kind: "blog" }, NEWS] }],
    ["non-kebab source id", { ...META, sources: [{ ...OFFICIAL, id: "Off_1" }, NEWS] }],
    ["duplicate source id", { ...META, sources: [OFFICIAL, { ...NEWS, id: "off" }] }],
  ])("rejects %s", (_name, value) => {
    expect(ok(value)).toBe(false);
  });
});

describe("eventTextSchema", () => {
  it("needs title and both flags, nothing else", () => {
    expect(eventTextSchema.safeParse({ title: "T", factChecked: false, languageReviewed: false }).success).toBe(true);
    expect(eventTextSchema.safeParse({ title: "", factChecked: false, languageReviewed: false }).success).toBe(false);
    expect(eventTextSchema.safeParse({ title: "T", factChecked: false }).success).toBe(false);
    expect(eventTextSchema.safeParse({ title: "T", factChecked: true, languageReviewed: true, image: "x" }).success).toBe(false);
  });
});

describe("eventTextId / eventMetaId", () => {
  it("maps entries to ids", () => {
    expect(eventTextId({ entry: "2018-08-currency-crisis/tr.md" })).toBe("2018-08-currency-crisis/tr");
    expect(eventMetaId({ entry: "2018-08-currency-crisis/meta.yaml" })).toBe("2018-08-currency-crisis");
  });
  it("throws for a bad id or language, naming the entry", () => {
    expect(() => eventMetaId({ entry: "Foo_Bar/meta.yaml" })).toThrow(/Foo_Bar/);
    expect(() => eventTextId({ entry: "Foo_Bar/en.md" })).toThrow(/Foo_Bar/);
    expect(() => eventTextId({ entry: "ok-id/de.md" })).toThrow(/"de" is not a content language/);
  });
});
