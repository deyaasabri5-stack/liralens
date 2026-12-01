import { describe, expect, it } from "vitest";
import { eventMarkerName, eventSlice, eventSliceJson } from "../../src/lib/content/event-slice";
import type { EventMeta } from "../../src/lib/content/event-schemas";

// Story 2.7: the Event slice of a chart page.

const ev = (id: string, meta: Partial<EventMeta>, title = id, shownLang: "en" | "tr" = "en") => ({
  id,
  meta: { type: "other", scope: "lira-wide", date: meta.rateDate, causeUnclear: false, sources: [], ...meta } as EventMeta,
  resolved: { value: { publishable: true, lang: shownLang, title, html: "", corrections: [] }, shownLang, fallback: false },
});

describe("eventSlice", () => {
  const events = [
    ev("2024-08-move", { rateDate: "2024-08-05", type: "large-move", causeUnclear: true }),
    ev("2023-06-b", { rateDate: "2023-06-22", type: "tcmb-decision" }),
    ev("2023-06-a", { rateDate: "2023-06-22", type: "cpi-release" }),
    ev("2022-03-eur", { rateDate: "2022-03-15", scope: "pairs", pairs: ["EUR/TRY"] }, "Euro move", "tr"),
  ];

  it("includes lira-wide Events on any pair and pair-scoped ones only on their pairs, by rateDate then id", () => {
    expect(eventSlice(events, "EUR/TRY", "en").map((e) => e.id)).toEqual(["2022-03-eur", "2023-06-a", "2023-06-b", "2024-08-move"]);
    expect(eventSlice(events, "USD/TRY", "en").map((e) => e.id)).toEqual(["2023-06-a", "2023-06-b", "2024-08-move"]);
    expect(eventSlice(events, "GBP/TRY", "en").map((e) => e.id)).not.toContain("2022-03-eur");
    expect(eventSlice([], "USD/TRY", "en")).toEqual([]);
  });

  it("carries the fields, the Event page link and the marker name", () => {
    const [eur, , b, move] = eventSlice(events, "EUR/TRY", "en");
    expect(b).toEqual({
      id: "2023-06-b",
      rateDate: "2023-06-22",
      type: "tcmb-decision",
      causeUnclear: false,
      title: "2023-06-b",
      href: "/en/events/2023-06-b/",
      name: "Event: TCMB rate decision, 22 Jun 2023",
    });
    expect(move?.causeUnclear).toBe(true);
    // A fallback Event keeps its shown-language title and names that language.
    expect(eur?.title).toBe("Euro move");
    expect(eur?.titleLang).toBe("tr");
    expect(eventSlice(events, "EUR/TRY", "tr")[0]?.titleLang).toBeUndefined();
    expect(eventSlice(events, "EUR/TRY", "tr")[2]?.href).toBe("/tr/events/2023-06-b/");
  });

  it("names markers in EN and TR with the type label", () => {
    expect(eventMarkerName("tcmb-decision", "2023-06-22", "tr")).toBe("Olay: TCMB faiz kararı, 22 Haziran 2023");
    expect(eventMarkerName("cpi-release", "2023-06-22", "en")).toBe("Event: CPI release, 22 Jun 2023");
    expect(eventMarkerName("crisis", "2023-06-22", "en")).toBe("Event: Crisis, 22 Jun 2023");
    expect(eventMarkerName("large-move", "2023-06-22", "tr")).toBe("Olay: Büyük hareket, 22 Haziran 2023");
    expect(eventMarkerName("other", "2023-06-22", "en")).toBe("Event: Other event, 22 Jun 2023");
  });

  it("escapes < in the JSON", () => {
    const json = eventSliceJson(eventSlice([ev("x", { rateDate: "2023-06-22" }, "</script><b>")], "USD/TRY", "en"));
    expect(json).not.toContain("<");
    expect(JSON.parse(json)[0].title).toBe("</script><b>");
  });
});
