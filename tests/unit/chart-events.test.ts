import { describe, expect, it } from "vitest";
import { drawableEvents, eventsByRow, eventsInWindow, markerRecord } from "../../src/components/charts/events";

// Story 2.7: the History Chart's pure Event helpers.

const e = (rateDate: string) => ({ rateDate });

describe("eventsInWindow", () => {
  it("keeps Events dated in [start, end], inclusive, in order", () => {
    const all = [e("2022-03-15"), e("2023-06-22"), e("2024-08-05"), e("2026-11-27")];
    expect(eventsInWindow(all, "2023-06-22", "2024-08-05")).toEqual([e("2023-06-22"), e("2024-08-05")]);
    expect(eventsInWindow(all, "2025-11-27", "2026-11-26")).toEqual([]);
    expect(eventsInWindow([], "2000-01-01", "2030-01-01")).toEqual([]);
  });
});

describe("markerRecord", () => {
  const records = [{ date: "2023-06-20" }, { date: "2023-06-21" }, { date: "2023-06-23" }];
  it("is the record on the Rate Date, else the latest before it, else null", () => {
    expect(markerRecord(records, "2023-06-21")).toBe(records[1]);
    expect(markerRecord(records, "2023-06-22")).toBe(records[1]);
    expect(markerRecord(records, "2023-07-01")).toBe(records[2]);
    expect(markerRecord(records, "2023-06-19")).toBeNull();
    expect(markerRecord([], "2023-06-19")).toBeNull();
  });
});

describe("drawableEvents", () => {
  it("keeps Events in the window that have a record on or before them in view", () => {
    const records = [{ date: "2023-06-21" }, { date: "2023-06-23" }];
    // The window starts before the first record: an Event on 2023-06-20 has no record to sit on.
    const all = [e("2023-06-19"), e("2023-06-20"), e("2023-06-21"), e("2023-06-22"), e("2023-06-24"), e("2023-06-30")];
    expect(drawableEvents(all, records, "2023-06-20", "2023-06-24")).toEqual([e("2023-06-21"), e("2023-06-22"), e("2023-06-24")]);
    expect(drawableEvents(all, [], "2023-06-20", "2023-06-24")).toEqual([]);
  });
});

describe("eventsByRow", () => {
  it("assigns (previous row, row] and [window start, first row]", () => {
    const rows = ["2023-06-23", "2023-06-30", "2023-07-07"];
    const events = [e("2023-06-19"), e("2023-06-23"), e("2023-06-26"), e("2023-06-30"), e("2023-07-07")];
    expect(eventsByRow(rows, events, "2023-06-19", "2023-07-07")).toEqual([
      [e("2023-06-19"), e("2023-06-23")],
      [e("2023-06-26"), e("2023-06-30")],
      [e("2023-07-07")],
    ]);
    expect(eventsByRow(rows, [e("2023-06-18")], "2023-06-19", "2023-07-07")).toEqual([[], [], []]);
  });

  it("the last row also takes Events after its date up to the window end, never beyond", () => {
    const rows = ["2023-06-23", "2023-06-30"];
    const events = [e("2023-07-02"), e("2023-07-05"), e("2023-07-06")];
    expect(eventsByRow(rows, events, "2023-06-19", "2023-07-05")).toEqual([[], [e("2023-07-02"), e("2023-07-05")]]);
  });
});
