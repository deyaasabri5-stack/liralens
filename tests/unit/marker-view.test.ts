import { describe, expect, it } from "vitest";
import { readEventSlice } from "../../src/components/charts/marker-view";

// Story 2.7: reading the chart's inline Event slice without a schema library.

const root = (text: string | null) =>
  ({ querySelector: (sel: string) => (sel === "script[data-event-slice]" && text !== null ? { textContent: text } : null) }) as unknown as ParentNode;

const entry = {
  id: "2023-06-a",
  rateDate: "2023-06-22",
  type: "tcmb-decision",
  causeUnclear: false,
  title: "A",
  href: "/en/events/2023-06-a/",
  name: "Event: TCMB rate decision, 22 Jun 2023",
};

describe("readEventSlice", () => {
  it("reads the entries", () => {
    expect(readEventSlice(root(JSON.stringify([entry])))).toEqual([entry]);
  });

  it("no script, malformed JSON or a non-array read as no Events", () => {
    expect(readEventSlice(root(null))).toEqual([]);
    expect(readEventSlice(root("[{"))).toEqual([]);
    expect(readEventSlice(root(JSON.stringify({ entries: [entry] })))).toEqual([]);
  });

  it("drops an entry with a missing field or a non-ISO rateDate", () => {
    const bad = [
      { ...entry, rateDate: "" },
      { ...entry, rateDate: "22/06/2023" },
      { ...entry, href: undefined },
      { ...entry, causeUnclear: "no" },
      { ...entry, type: undefined },
      { ...entry, type: 3 },
      null,
    ];
    expect(readEventSlice(root(JSON.stringify([...bad, entry])))).toEqual([entry]);
  });
});
