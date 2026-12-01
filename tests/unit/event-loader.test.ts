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

const { getEvent, getPublishedEvents, loadEvents } = await import("../../src/lib/content/events");

const meta = (date: string): EventMeta => ({
  type: "other",
  scope: "lira-wide",
  date,
  rateDate: date,
  causeUnclear: false,
  sources: [],
});
const text = (id: string, factChecked: boolean, languageReviewed: boolean) => ({
  id,
  data: { title: id, factChecked, languageReviewed },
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
});
