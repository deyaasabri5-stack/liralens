import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UpcomingMeta, UpcomingText } from "../../src/lib/content/upcoming-schemas";

// The What's Ahead loader (Story 4.3) with astro:content mocked: the gate per language file, the
// join to the calendar file (LL_DATA_DIR) and the build clock (LL_BUILD_NOW), and the D1 page gate.

const store = vi.hoisted(() => ({
  texts: [] as { id: string; data: UpcomingText; body: string; rendered?: { html: string } }[],
  metas: [] as { id: string; data: UpcomingMeta }[],
}));

vi.mock("astro:content", () => ({
  getCollection: async (name: string) => (name === "upcoming" ? store.texts : name === "upcomingMeta" ? store.metas : []),
}));

const { aheadPageExists, buildUpcomingNotes, getAheadPage, resetUpcomingCache } = await import("../../src/lib/content/upcoming-load");

const meta = (id: string) => ({
  id,
  data: { sources: [{ id: "official", kind: "official" as const, title: "Official", url: "https://www.tcmb.gov.tr/x", accessed: "2026-11-01" }] },
});
const text = (id: string, published: boolean) => ({
  id,
  data: { title: `title ${id}`, factChecked: published, languageReviewed: published },
  body: "Body.",
  rendered: { html: `<p>${id} <a href="#src-official">o</a></p>` },
});

const TCMB_URL = "https://www.tcmb.gov.tr/wps/wcm/connect/tr/tcmb+tr/main+menu/duyurular/takvim";
let dir: string;
const writeCalendar = (entries: unknown[]) => {
  mkdirSync(join(dir, "calendar"), { recursive: true });
  writeFileSync(join(dir, "calendar", "events.json"), JSON.stringify(entries));
};
const tcmb = (date: string) => ({ id: `tcmb-decision-${date}`, type: "tcmb-decision", date, officialUrl: TCMB_URL });

beforeEach(() => {
  resetUpcomingCache();
  dir = mkdtempSync(join(tmpdir(), "ll-upcoming-"));
  vi.stubEnv("LL_DATA_DIR", dir);
  vi.stubEnv("LL_BUILD_NOW", "2026-11-30T09:00:00+03:00");
  store.texts = [];
  store.metas = [];
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

describe("buildUpcomingNotes", () => {
  it("gates each language and carries the rendered HTML as the body", () => {
    const notes = buildUpcomingNotes([meta("a")], [text("a/en", true), text("a/tr", false)]);
    expect(notes.get("a")?.item.en).toEqual({ publishable: true, title: "title a/en", body: '<p>a/en <a href="#src-official">o</a></p>' });
    expect(notes.get("a")?.item.tr?.publishable).toBe(false);
    expect(notes.get("a")?.sources).toHaveLength(1);
  });

  it("throws for a text without meta.yaml, an unknown language or no rendered body", () => {
    expect(() => buildUpcomingNotes([], [text("a/en", true)])).toThrow(/has no src\/content\/upcoming\/a\/meta\.yaml/);
    expect(() => buildUpcomingNotes([meta("a")], [text("a/de", true)])).toThrow(/not a content language/);
    expect(() => buildUpcomingNotes([meta("a")], [{ ...text("a/en", true), rendered: undefined }])).toThrow(/no rendered body/);
  });
});

describe("aheadPageExists and getAheadPage", () => {
  it("builds no page while every future note is a draft", async () => {
    writeCalendar([tcmb("2026-12-10")]);
    store.metas = [meta("tcmb-decision-2026-12-10")];
    store.texts = [text("tcmb-decision-2026-12-10/en", false), text("tcmb-decision-2026-12-10/tr", false)];
    expect(await aheadPageExists()).toBe(false);
    expect(await getAheadPage("en")).toBeNull();
    expect(await getAheadPage("tr")).toBeNull();
  });

  it("builds the rows once a note is published, using the build's Istanbul today", async () => {
    writeCalendar([tcmb("2026-11-19"), tcmb("2026-11-30"), tcmb("2026-12-10")]);
    store.metas = ["2026-11-19", "2026-11-30", "2026-12-10"].map((d) => meta(`tcmb-decision-${d}`));
    store.texts = ["2026-11-19", "2026-11-30", "2026-12-10"].map((d) => text(`tcmb-decision-${d}/tr`, true));
    expect(await aheadPageExists()).toBe(true);
    const page = await getAheadPage("en");
    expect(page?.noFutureEntries).toBe(false);
    expect(page?.rows.map((r) => [r.id, r.shownLang, r.fallback])).toEqual([
      ["tcmb-decision-2026-11-30", "tr", true],
      ["tcmb-decision-2026-12-10", "tr", true],
    ]);
  });

  it("shows the empty state with no future entry, or no calendar file", async () => {
    writeCalendar([tcmb("2026-11-19")]);
    expect(await aheadPageExists()).toBe(true);
    expect(await getAheadPage("tr")).toEqual({ rows: [], noFutureEntries: true });
    rmSync(join(dir, "calendar"), { recursive: true });
    resetUpcomingCache();
    expect(await getAheadPage("en")).toEqual({ rows: [], noFutureEntries: true });
  });
});
