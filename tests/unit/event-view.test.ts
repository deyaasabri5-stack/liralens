import { describe, expect, it } from "vitest";
import type { EventSource } from "../../src/lib/content/event-schemas";
import { chartPairOf, nativeLanguages, orderedSources } from "../../src/lib/content/event-view";

// Pure helpers of the Event Summary (Story 2.6).

const src = (id: string, kind: EventSource["kind"]): EventSource => ({
  id,
  kind,
  title: id,
  url: `https://example.org/${id}`,
  accessed: "2026-12-01",
});

describe("orderedSources", () => {
  it("lists official, then news, then data, stable within a kind", () => {
    const sources = [src("o1", "official"), src("d1", "data"), src("n1", "news"), src("o2", "official"), src("n2", "news")];
    expect(orderedSources(sources).map((s) => s.id)).toEqual(["o1", "o2", "n1", "n2", "d1"]);
    expect(sources.map((s) => s.id)).toEqual(["o1", "d1", "n1", "o2", "n2"]);
  });
});

describe("chartPairOf", () => {
  it("USD/TRY for a lira-wide Event", () => {
    expect(chartPairOf({ scope: "lira-wide" })).toEqual({ code: "USD", pair: "USD/TRY" });
  });

  it("the first listed pair otherwise", () => {
    expect(chartPairOf({ scope: "pairs", pairs: ["EUR/TRY", "GBP/TRY"] })).toEqual({ code: "EUR", pair: "EUR/TRY" });
  });

  it("throws without a pair", () => {
    expect(() => chartPairOf({ scope: "pairs", pairs: [] })).toThrow(/no chart pair/);
  });
});

describe("nativeLanguages", () => {
  it("only the publishable languages, in locale-table order", () => {
    expect(nativeLanguages({ en: { publishable: true }, tr: { publishable: true } })).toEqual(["tr", "en"]);
    expect(nativeLanguages({ en: { publishable: false }, tr: { publishable: true } })).toEqual(["tr"]);
    expect(nativeLanguages({})).toEqual([]);
  });
});
