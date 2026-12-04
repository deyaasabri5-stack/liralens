import { describe, expect, it } from "vitest";
import { homeTeasers, homeUpcomingItems, type HomeUpcomingItem, type TeaserEvent } from "../../src/lib/home";
import type { EventMeta } from "../../src/lib/content/event-schemas";

// Story 2.11: the Home "Latest event" teaser.

const source = (id: string, outlet?: string) => ({
  id,
  kind: "official" as const,
  title: `${id} title`,
  ...(outlet === undefined ? {} : { outlet }),
  url: "https://example.org/x",
  accessed: "2026-12-01",
});

const ev = (id: string, rateDate: string, meta: Partial<EventMeta> = {}, title = `Title ${id}`): TeaserEvent => ({
  id,
  meta: {
    type: "other",
    scope: "lira-wide",
    date: rateDate,
    rateDate,
    causeUnclear: false,
    sources: [source("a", "Outlet A"), source("b", "Outlet B")],
    ...meta,
  } as EventMeta,
  resolved: { value: { publishable: true, lang: "en", title, html: "", corrections: [] }, shownLang: "en", fallback: false },
});

describe("homeTeasers", () => {
  it("is empty with no Event", () => {
    expect(homeTeasers("en", [])).toEqual([]);
  });

  it("one latest teaser for the greatest Rate Date, linking to USD/TRY with the Event open", () => {
    const events = [ev("2023-06-x", "2023-06-22"), ev("2025-03-y", "2025-03-24", { date: "2025-03-22" }), ev("2024-08-z", "2024-08-05")];
    expect(homeTeasers("en", events)).toEqual([
      { variant: "latest", title: "Title 2025-03-y", date: "2025-03-22", sourceLabel: "Outlet A", href: "/en/currency/usd/?event=2025-03-y" },
    ]);
    expect(homeTeasers("tr", events)[0]!.href).toBe("/tr/currency/usd/?event=2025-03-y");
  });

  it("breaks a Rate Date tie by id, descending, whatever the input order", () => {
    const a = ev("2025-03-a", "2025-03-24");
    const b = ev("2025-03-b", "2025-03-24");
    expect(homeTeasers("en", [a, b])[0]!.title).toBe("Title 2025-03-b");
    expect(homeTeasers("en", [b, a])[0]!.title).toBe("Title 2025-03-b");
  });

  it("the source label is the first source's outlet, else its title", () => {
    const noOutlet = ev("x", "2025-01-02", { sources: [source("first"), source("second", "Outlet")] });
    expect(homeTeasers("en", [noOutlet])[0]!.sourceLabel).toBe("first title");
  });

  it("uses the resolved (fallback) title", () => {
    const fallback: TeaserEvent = {
      ...ev("x", "2025-01-02"),
      resolved: { value: { publishable: true, lang: "tr", title: "Türkçe başlık", html: "", corrections: [] }, shownLang: "tr", fallback: true },
    };
    expect(homeTeasers("en", [fallback])[0]!.title).toBe("Türkçe başlık");
    expect(homeTeasers("en", [fallback])[0]!.titleLang).toBe("tr");
    expect(homeTeasers("en", [ev("y", "2025-01-02")])[0]).not.toHaveProperty("titleLang");
  });
});

// Story 4.6: the Home "Coming up" teaser, from the What's Ahead rows (D1: only when that page is built).
describe("homeTeasers: Coming up", () => {
  const item = (type: HomeUpcomingItem["type"], date: string, extra: Partial<HomeUpcomingItem> = {}): HomeUpcomingItem => ({
    id: `${type}-${date}`,
    type,
    date,
    title: `Title ${type} ${date}`,
    ...extra,
  });
  const ITEMS = [item("cpi-release", "2026-12-03"), item("tcmb-decision", "2026-12-10")];

  it("no card when the What's Ahead page is not built (null), whatever the Events", () => {
    expect(homeTeasers("en", [], null)).toEqual([]);
    expect(homeTeasers("en", [])).toEqual([]);
    expect(homeTeasers("en", [ev("x", "2025-01-02")], null).map((t) => t.variant)).toEqual(["latest"]);
  });

  it("the first row, linking to its What's Ahead anchor, after the Latest event card", () => {
    const teasers = homeTeasers("en", [ev("x", "2025-01-02")], ITEMS);
    expect(teasers.map((t) => t.variant)).toEqual(["latest", "upcoming"]);
    expect(teasers[1]).toEqual({
      variant: "upcoming",
      title: "Title cpi-release 2026-12-03",
      href: "/en/ahead/#upcoming-cpi-release-2026-12-03",
      date: "2026-12-03",
      sourceLabel: "TÜİK",
      upcomingId: "cpi-release-2026-12-03",
    });
    expect(homeTeasers("tr", [], ITEMS.slice(1))[0]).toMatchObject({ href: "/tr/ahead/#upcoming-tcmb-decision-2026-12-10", sourceLabel: "TCMB" });
  });

  it("the empty state when no row is left: the empty text, linking to What's Ahead without a fragment", () => {
    expect(homeTeasers("en", [], [])).toEqual([{ variant: "upcoming", title: "The next dates haven't been announced yet", href: "/en/ahead/" }]);
    expect(homeTeasers("tr", [], [])[0]!.href).toBe("/tr/ahead/");
  });

  it("a fallback title carries its language", () => {
    const fallback = item("tcmb-decision", "2027-01-21", { titleLang: "tr" });
    expect(homeTeasers("en", [], [fallback])[0]!.titleLang).toBe("tr");
    expect(homeTeasers("en", [], ITEMS)[0]).not.toHaveProperty("titleLang");
  });
});

describe("homeUpcomingItems", () => {
  it("keeps only {id, type, date, title}, plus titleLang for a fallback title", () => {
    const row = { id: "a", type: "cpi-release" as const, date: "2026-12-03", title: "T", shownLang: "en" as const, fallback: false };
    expect(homeUpcomingItems([row, { ...row, id: "b", shownLang: "tr", fallback: true }])).toEqual([
      { id: "a", type: "cpi-release", date: "2026-12-03", title: "T" },
      { id: "b", type: "cpi-release", date: "2026-12-03", title: "T", titleLang: "tr" },
    ]);
  });
});
