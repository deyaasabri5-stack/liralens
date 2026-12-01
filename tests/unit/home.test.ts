import { describe, expect, it } from "vitest";
import { homeTeasers, type TeaserEvent } from "../../src/lib/home";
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
