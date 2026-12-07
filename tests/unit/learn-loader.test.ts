import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LearnMeta, LearnText } from "../../src/lib/content/learn-schemas";

// The Learn loader (Story 6.1) with astro:content mocked: the review gate, the legal gate, the
// fallback, the order, corrections, and Articles with no publishable language left out.

const store = vi.hoisted(() => ({
  texts: [] as { id: string; data: LearnText; body: string; rendered: { html: string } }[],
  metas: [] as { id: string; data: LearnMeta }[],
}));

vi.mock("astro:content", () => ({
  getCollection: async (name: string) => (name === "learn" ? store.texts : name === "learnMeta" ? store.metas : []),
}));

const { buildLearnItems, getPublishedLearn, loadLearn } = await import("../../src/lib/content/learn");

const meta = (order: number, extra: Partial<LearnMeta> = {}): LearnMeta => ({
  order,
  sources: [{ id: "a", kind: "official", title: "A", url: "https://example.org/a", accessed: "2026-11-01" }],
  requiresLegal: false,
  legalReviewed: false,
  corrections: [],
  ...extra,
});
const text = (id: string, ok: boolean, corrections: LearnText["corrections"] = []) => ({
  id,
  data: { title: `${id} title`, description: `${id} description`, factChecked: ok, languageReviewed: ok, corrections },
  body: "Body.",
  rendered: { html: `<p>${id}</p>` },
});

describe("Learn loader", () => {
  beforeEach(() => {
    store.metas = [];
    store.texts = [];
  });

  it("publishes both languages, falls back EN → TR and TR → EN, sorted by order", async () => {
    store.metas = [
      { id: "second", data: meta(2) },
      { id: "first", data: meta(1) },
    ];
    store.texts = [text("first/tr", true), text("first/en", true), text("second/en", true), text("second/tr", false)];
    const tr = await getPublishedLearn("tr");
    expect(tr.map((a) => [a.id, a.resolved.shownLang, a.resolved.fallback])).toEqual([
      ["first", "tr", false],
      ["second", "en", true],
    ]);
    expect(tr[0]!.resolved.value).toMatchObject({ title: "first/tr title", description: "first/tr description", html: "<p>first/tr</p>" });
    const en = await getPublishedLearn("en");
    expect(en.map((a) => [a.id, a.resolved.shownLang, a.resolved.fallback])).toEqual([
      ["first", "en", false],
      ["second", "en", false],
    ]);
  });

  it("leaves out an Article with no reviewed language", async () => {
    store.metas = [{ id: "draft", data: meta(1) }];
    store.texts = [text("draft/tr", false), text("draft/en", false)];
    expect(await loadLearn()).toEqual([]);
    expect(await getPublishedLearn("tr")).toEqual([]);
  });

  it("requiresLegal without legalReviewed publishes nothing; with it, the reviewed languages publish", async () => {
    store.metas = [{ id: "street", data: meta(6, { requiresLegal: true }) }];
    store.texts = [text("street/tr", true), text("street/en", true)];
    expect(await getPublishedLearn("en")).toEqual([]);
    store.metas = [{ id: "street", data: meta(6, { requiresLegal: true, legalReviewed: true }) }];
    expect((await getPublishedLearn("en")).map((a) => a.id)).toEqual(["street"]);
  });

  it("joins corrections newest first and throws on a published language missing a note", () => {
    const m = meta(1, {
      corrections: [
        { id: "old", date: "2026-10-01" },
        { id: "new", date: "2026-11-01" },
      ],
    });
    const items = buildLearnItems(
      [{ id: "x", data: m }],
      [text("x/en", true, [{ id: "old", note: "Old." }, { id: "new", note: "New." }])],
      "2026-12-01",
    );
    expect(items[0]!.item.en!.corrections.map((c) => c.id)).toEqual(["new", "old"]);
    expect(() => buildLearnItems([{ id: "x", data: m }], [text("x/en", true, [{ id: "old", note: "Old." }])], "2026-12-01")).toThrow(
      /Learn text "x\/en": correction "new": missing note/,
    );
  });

  it("throws for a text with no meta.yaml or an empty body", () => {
    expect(() => buildLearnItems([], [text("ghost/en", true)], "2026-12-01")).toThrow(/has no src\/content\/learn\/ghost\/meta\.yaml/);
    expect(() => buildLearnItems([{ id: "x", data: meta(1) }], [{ ...text("x/en", true), body: " " }], "2026-12-01")).toThrow(
      /empty body/,
    );
  });
});
