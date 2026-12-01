import { describe, expect, it } from "vitest";
import { CALENDARS } from "../../src/lib/calendars";
import type { EventSource } from "../../src/lib/content/event-schemas";
import type { UpcomingEventEntry } from "../../src/lib/data/schemas";
import { currencyPath } from "../../src/lib/routes";
import {
  aheadPageExistsFor,
  compareUpcoming,
  rewriteCitations,
  upcomingRowId,
  upcomingRows,
  upcomingSourceId,
  type UpcomingNoteData,
} from "../../src/lib/upcoming-view";

// The What's Ahead rows (Story 4.3): the today boundary, the order, the fallback, entries without a
// publishable note left out, the D1 page gate and the per-row citation ids.

const TODAY = "2026-11-30";

const entry = (type: UpcomingEventEntry["type"], date: string): UpcomingEventEntry => ({
  id: `${type}-${date}`,
  type,
  date,
  officialUrl: CALENDARS[type].calendarUrl,
});

const src = (id: string, kind: EventSource["kind"]): EventSource => ({
  id,
  kind,
  title: `Title ${id}`,
  url: `https://example.org/${id}`,
  accessed: "2026-11-01",
});

const text = (publishable: boolean, title: string, body = `<p>${title} <a href="#src-official">x</a></p>`) => ({ publishable, title, body });

/** A note: news source listed first in meta.yaml (orderedSources puts the official one first). */
const note = (langs: Partial<Record<"tr" | "en", boolean>>): UpcomingNoteData => ({
  sources: [src("report", "news"), src("official", "official")],
  item: Object.fromEntries(Object.entries(langs).map(([l, p]) => [l, text(p, `${l} title`)])),
});

const PAST = entry("tcmb-decision", "2026-11-19");
const CPI_SAME_DAY = entry("cpi-release", "2026-12-10");
const TCMB_SAME_DAY = entry("tcmb-decision", "2026-12-10");
const CPI_TODAY = entry("cpi-release", TODAY);
const LATER = entry("tcmb-decision", "2027-01-21");

describe("upcomingRows", () => {
  const entries = [PAST, CPI_TODAY, CPI_SAME_DAY, TCMB_SAME_DAY, LATER];
  const notes = new Map<string, UpcomingNoteData>([
    [PAST.id, note({ tr: true, en: true })],
    [CPI_TODAY.id, note({ tr: true, en: true })],
    [CPI_SAME_DAY.id, note({ tr: true, en: true })],
    [TCMB_SAME_DAY.id, note({ tr: true, en: false })],
    [LATER.id, note({ tr: false, en: false })],
  ]);

  it("keeps entries dated today or later, date ascending, a rate decision first on the same day", () => {
    expect(upcomingRows(entries, notes, TODAY, "en").map((r) => r.id)).toEqual([CPI_TODAY.id, TCMB_SAME_DAY.id, CPI_SAME_DAY.id]);
    // The day after: today's entry has passed.
    expect(upcomingRows(entries, notes, "2026-12-01", "en").map((r) => r.id)).toEqual([TCMB_SAME_DAY.id, CPI_SAME_DAY.id]);
  });

  it("omits an entry with no publishable TR or EN note, and one with no note at all", () => {
    const ids = upcomingRows([...entries, entry("cpi-release", "2027-02-03")], notes, TODAY, "tr").map((r) => r.id);
    expect(ids).not.toContain(LATER.id);
    expect(ids).not.toContain("cpi-release-2027-02-03");
  });

  it("falls back to TR on the EN page, marked as a fallback", () => {
    const row = upcomingRows(entries, notes, TODAY, "en").find((r) => r.id === TCMB_SAME_DAY.id)!;
    expect(row).toMatchObject({ title: "tr title", shownLang: "tr", fallback: true });
    const native = upcomingRows(entries, notes, TODAY, "tr").find((r) => r.id === TCMB_SAME_DAY.id)!;
    expect(native).toMatchObject({ title: "tr title", shownLang: "tr", fallback: false });
    const en = upcomingRows(entries, notes, TODAY, "en").find((r) => r.id === CPI_SAME_DAY.id)!;
    expect(en).toMatchObject({ title: "en title", shownLang: "en", fallback: false });
  });

  it("carries the calendar facts, the official URL and the past-effects address", () => {
    const [tcmb, cpi] = upcomingRows([TCMB_SAME_DAY, CPI_SAME_DAY], notes, TODAY, "tr");
    expect(tcmb).toMatchObject({
      type: "tcmb-decision",
      date: "2026-12-10",
      officialUrl: TCMB_SAME_DAY.officialUrl,
      sourceLabelKey: "Calendar.sourceTcmb",
      pastEffectsLabelKey: "Calendar.pastTcmb",
      pastEffectsHref: "/tr/currency/usd/?range=all&type=tcmb-decision",
    });
    expect(cpi).toMatchObject({
      sourceLabelKey: "Calendar.sourceTuik",
      pastEffectsLabelKey: "Calendar.pastTuik",
      pastEffectsHref: currencyPath("tr", "USD", { range: "all", type: "cpi-release" }),
    });
  });

  it("lists the sources official first, each with a page-unique anchor, and rewrites the citations", () => {
    const row = upcomingRows([CPI_TODAY], notes, TODAY, "en")[0]!;
    expect(row.sources.map((s) => [s.id, s.anchorId])).toEqual([
      ["official", `upcoming-${CPI_TODAY.id}-src-official`],
      ["report", `upcoming-${CPI_TODAY.id}-src-report`],
    ]);
    expect(row.html).toBe(`<p>en title <a href="#upcoming-${CPI_TODAY.id}-src-official">x</a></p>`);
    expect(row.html).not.toContain('"#src-');
  });

  it("is empty with no entries", () => {
    expect(upcomingRows([], notes, TODAY, "en")).toEqual([]);
  });
});

describe("rewriteCitations and ids", () => {
  it("rewrites every #src- href in either quote style and leaves other links alone", () => {
    const html = `<a href="#src-a">1</a> <a href='#src-b-c'>2</a> <a href="https://x.org/#src-a">3</a> <a href="#other">4</a>`;
    expect(rewriteCitations(html, "cpi-release-2026-12-03")).toBe(
      `<a href="#upcoming-cpi-release-2026-12-03-src-a">1</a> <a href='#upcoming-cpi-release-2026-12-03-src-b-c'>2</a> <a href="https://x.org/#src-a">3</a> <a href="#other">4</a>`,
    );
  });

  it("builds the row and source ids", () => {
    expect(upcomingRowId("tcmb-decision-2026-12-10")).toBe("upcoming-tcmb-decision-2026-12-10");
    expect(upcomingSourceId("tcmb-decision-2026-12-10", "tcmb-page")).toBe("upcoming-tcmb-decision-2026-12-10-src-tcmb-page");
  });

  it("orders by date, then type, then id", () => {
    expect([CPI_SAME_DAY, LATER, TCMB_SAME_DAY, CPI_TODAY].sort(compareUpcoming)).toEqual([CPI_TODAY, TCMB_SAME_DAY, CPI_SAME_DAY, LATER]);
  });
});

describe("aheadPageExistsFor (D1)", () => {
  const drafts = new Map([[LATER.id, note({ tr: false, en: false })]]);

  it("is false while every future entry's notes are drafts (the real repository today)", () => {
    expect(aheadPageExistsFor([LATER], drafts, TODAY)).toBe(false);
    expect(aheadPageExistsFor([LATER], new Map(), TODAY)).toBe(false);
  });

  it("is true once one future entry has a publishable TR or EN note", () => {
    expect(aheadPageExistsFor([LATER, CPI_SAME_DAY], new Map([...drafts, [CPI_SAME_DAY.id, note({ en: true })]]), TODAY)).toBe(true);
    expect(aheadPageExistsFor([LATER], new Map([[LATER.id, note({ tr: true })]]), TODAY)).toBe(true);
  });

  it("ignores a published note of a passed entry", () => {
    expect(aheadPageExistsFor([PAST, LATER], new Map([[PAST.id, note({ tr: true, en: true })]]), TODAY)).toBe(false);
  });

  it("is true with no future entry at all (the empty state)", () => {
    expect(aheadPageExistsFor([], new Map(), TODAY)).toBe(true);
    expect(aheadPageExistsFor([PAST], new Map(), TODAY)).toBe(true);
  });
});
