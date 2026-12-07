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
const text = (
  id: string,
  ok: boolean,
  corrections: LearnText["corrections"] = [],
  legal: Pick<LearnText, "requiresLegal" | "legalReviewed"> = { requiresLegal: false, legalReviewed: false },
) => ({
  id,
  data: { title: `${id} title`, description: `${id} description`, factChecked: ok, languageReviewed: ok, ...legal, corrections },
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

  // Story 6.8: the legal gate on the street-rates Article.
  it("official-vs-street-rates: legal pending is not built, legal reviewed is built, no requiresLegal throws", async () => {
    const ID = "official-vs-street-rates";
    store.texts = [text(`${ID}/tr`, true), text(`${ID}/en`, true)];
    store.metas = [{ id: ID, data: meta(6, { requiresLegal: true }) }];
    expect(await loadLearn()).toEqual([]);
    expect(await getPublishedLearn("tr")).toEqual([]);
    store.metas = [{ id: ID, data: meta(6, { requiresLegal: true, legalReviewed: true }) }];
    expect((await getPublishedLearn("tr")).map((a) => [a.id, a.resolved.shownLang])).toEqual([[ID, "tr"]]);
    store.metas = [{ id: ID, data: meta(6) }];
    await expect(loadLearn()).rejects.toThrow(/src\/content\/learn\/official-vs-street-rates\/meta\.yaml: Article "official-vs-street-rates" must set requiresLegal: true/);
    // Even with no text at all, the meta alone fails the build.
    expect(() => buildLearnItems([{ id: ID, data: meta(6) }], [], "2026-12-01")).toThrow(/must set requiresLegal: true/);
  });

  // Story 7.11 (D3): an ar/ru file of a legal Article carries its own legal flag (as fixed/pages, 7.7).
  it("throws, naming the file, for an ar/ru file of a legal Article without its own requiresLegal", () => {
    const m = meta(6, { requiresLegal: true, legalReviewed: true });
    for (const lang of ["ar", "ru"]) {
      expect(() => buildLearnItems([{ id: "street", data: m }], [text("street/en", true), text(`street/${lang}`, true)], "2026-12-01")).toThrow(
        new RegExp(`src/content/learn/street/${lang}\\.md: .*must declare requiresLegal: true`),
      );
    }
    // TR/EN files need no own flag; an Article without requiresLegal needs none in any language.
    expect(() => buildLearnItems([{ id: "street", data: m }], [text("street/en", true), text("street/tr", true)], "2026-12-01")).not.toThrow();
    expect(() => buildLearnItems([{ id: "plain", data: meta(1) }], [text("plain/en", true), text("plain/ar", true)], "2026-12-01")).not.toThrow();
  });

  it("a lawyer's review of TR/EN (meta legalReviewed) does not publish an ar/ru file whose own legalReviewed is false", async () => {
    store.metas = [{ id: "street", data: meta(6, { requiresLegal: true, legalReviewed: true }) }];
    store.texts = [
      text("street/en", true),
      text("street/tr", true),
      text("street/ar", true, [], { requiresLegal: true, legalReviewed: false }),
      text("street/ru", true, [], { requiresLegal: true, legalReviewed: true }),
    ];
    const items = await loadLearn();
    expect(items[0]!.item.ar!.publishable).toBe(false);
    expect(items[0]!.item.ru!.publishable).toBe(true);
    const ar = await getPublishedLearn("ar");
    expect(ar.map((a) => [a.id, a.resolved.shownLang, a.resolved.fallback])).toEqual([["street", "en", true]]);
    const ru = await getPublishedLearn("ru");
    expect(ru.map((a) => [a.id, a.resolved.shownLang, a.resolved.fallback])).toEqual([["street", "ru", false]]);
    // Without the meta's legal review, nothing publishes, the file's own flags notwithstanding.
    store.metas = [{ id: "street", data: meta(6, { requiresLegal: true }) }];
    expect(await loadLearn()).toEqual([]);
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
