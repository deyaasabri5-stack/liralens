import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EventMeta, EventText } from "../../src/lib/content/event-schemas";

// The Event loader (Story 2.4) with astro:content mocked: the gate, the fallback, and Events with
// no publishable language left out.

const store = vi.hoisted(() => ({
  texts: [] as { id: string; data: EventText; body: string; rendered: { html: string } }[],
  metas: [] as { id: string; data: EventMeta }[],
}));

vi.mock("astro:content", () => ({
  getCollection: async (name: string) => (name === "events" ? store.texts : name === "eventMeta" ? store.metas : []),
}));

const { buildEventItems, getEvent, getPublishedEvents, loadEvents } = await import("../../src/lib/content/events");

const meta = (date: string): EventMeta => ({
  type: "other",
  scope: "lira-wide",
  date,
  rateDate: date,
  causeUnclear: false,
  sources: [],
  corrections: [],
});
const text = (id: string, factChecked: boolean, languageReviewed: boolean) => ({
  id,
  data: { title: id, factChecked, languageReviewed, corrections: [] as EventText["corrections"] },
  body: "Body.",
  rendered: { html: `<p>${id}</p>` },
});

describe("Event loader", () => {
  beforeEach(() => {
    store.metas = [{ id: "ev", data: meta("2026-11-27") }];
    store.texts = [];
  });

  it.each([
    [true, false, false],
    [false, true, false],
    [false, false, false],
    [true, true, true],
  ])("flags factChecked=%s languageReviewed=%s → published %s", async (fc, lr, published) => {
    store.texts = [text("ev/en", fc, lr)];
    expect((await getPublishedEvents("en")).map((e) => e.id)).toEqual(published ? ["ev"] : []);
    expect(await getEvent("ev", "en")).toEqual(
      published ? expect.objectContaining({ id: "ev", resolved: expect.objectContaining({ fallback: false }) }) : null,
    );
  });

  it("falls back to tr when en is unpublishable", async () => {
    store.texts = [text("ev/en", true, false), text("ev/tr", true, true)];
    const ev = await getEvent("ev", "en");
    expect(ev?.resolved).toMatchObject({ shownLang: "tr", fallback: true, value: { title: "ev/tr" } });
  });

  it("leaves out an Event with no publishable language", async () => {
    store.metas.push({ id: "other", data: meta("2026-01-05") });
    store.texts = [text("ev/en", false, false), text("ev/tr", true, false), text("other/tr", true, true)];
    expect((await loadEvents()).map((e) => e.id)).toEqual(["other"]);
    expect((await getPublishedEvents("tr")).map((e) => e.id)).toEqual(["other"]);
    expect(await getEvent("ev", "tr")).toBeNull();
  });

  it("orders by date and throws for a text without meta", async () => {
    store.metas.push({ id: "older", data: meta("2020-01-02") });
    store.texts = [text("ev/en", true, true), text("older/en", true, true)];
    expect((await getPublishedEvents("en")).map((e) => e.id)).toEqual(["older", "ev"]);
    store.texts = [text("orphan/en", true, true)];
    await expect(loadEvents()).rejects.toThrow(/"orphan\/en" has no .*meta\.yaml/);
  });

  describe("corrections (Story 3.8)", () => {
    const CORR = [
      { id: "fix-a", date: "2026-10-12" },
      { id: "fix-b", date: "2026-11-20" },
    ];
    const withNotes = (id: string, published: boolean, ids: string[]) => {
      const t = text(id, published, published);
      return { ...t, data: { ...t.data, corrections: ids.map((c) => ({ id: c, note: `${id} ${c}` })) } };
    };
    const metas = (corrections = CORR) => [{ id: "ev", data: { ...meta("2023-06-22"), corrections } }];

    it("each language carries its notes, newest first; the fallback carries the shown language's", () => {
      const items = buildEventItems(metas(), [withNotes("ev/en", false, []), withNotes("ev/tr", true, ["fix-a", "fix-b"])], "2026-11-30");
      const tr = items[0]!.item.tr!;
      expect(tr.corrections).toEqual([
        { id: "fix-b", date: "2026-11-20", note: "ev/tr fix-b" },
        { id: "fix-a", date: "2026-10-12", note: "ev/tr fix-a" },
      ]);
      expect(items[0]!.item.en!.corrections).toEqual([]);
    });

    it("no corrections: an empty list", () => {
      expect(buildEventItems(metas([]), [text("ev/en", true, true)], "2026-11-30")[0]!.item.en!.corrections).toEqual([]);
    });

    it("throws for a future date, a missing note in a published file and an unknown note id", () => {
      expect(() => buildEventItems(metas(), [withNotes("ev/en", true, ["fix-a", "fix-b"])], "2026-11-19")).toThrow(
        /Event text "ev\/en": correction "fix-b": date 2026-11-20 is in the future/,
      );
      expect(() => buildEventItems(metas(), [withNotes("ev/en", true, ["fix-a"])], "2026-11-30")).toThrow(
        /"ev\/en": correction "fix-b": missing note/,
      );
      expect(() => buildEventItems(metas([]), [withNotes("ev/en", false, ["fix-x"])], "2026-11-30")).toThrow(
        /"ev\/en": correction "fix-x": unknown correction id/,
      );
    });

    it("an unpublished language file may lack notes", () => {
      expect(() => buildEventItems(metas(), [withNotes("ev/en", false, [])], "2026-11-30")).not.toThrow();
    });

    it("defaults today to the build clock (LL_BUILD_NOW, Istanbul)", () => {
      const before = process.env.LL_BUILD_NOW;
      try {
        process.env.LL_BUILD_NOW = "2026-11-19T22:30:00Z"; // 20 Nov 01:30 in Istanbul
        expect(() => buildEventItems(metas(), [withNotes("ev/en", true, ["fix-a", "fix-b"])])).not.toThrow();
        process.env.LL_BUILD_NOW = "2026-11-19T20:00:00Z"; // 19 Nov 23:00 in Istanbul
        expect(() => buildEventItems(metas(), [withNotes("ev/en", true, ["fix-a", "fix-b"])])).toThrow(/future/);
      } finally {
        if (before === undefined) delete process.env.LL_BUILD_NOW;
        else process.env.LL_BUILD_NOW = before;
      }
    });
  });
});
