import { describe, expect, it } from "vitest";
import {
  clusterMarkers,
  drawableEvents,
  eventsByRow,
  eventsInWindow,
  eventsOnDay,
  markerDays,
  markerIndex,
  markerRecord,
  stepEventDay,
  unexplainedMoveDates,
} from "../../src/components/charts/events";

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

// Story 2.8: marker clusters and Event keyboard steps.

const ev = (id: string, rateDate: string) => ({ id, rateDate });
const pt = (x: number, y: number, id: string, rateDate = "2025-03-10") => ({ x, y, event: ev(id, rateDate) });
const ids = (groups: ReturnType<typeof clusterMarkers<{ id: string; rateDate: string }>>) => groups.map((g) => g.members.map((m) => m.event.id));

describe("clusterMarkers", () => {
  it("does not merge at exactly 44px; merges at 43.9px", () => {
    expect(ids(clusterMarkers([pt(0, 0, "a"), pt(44, 0, "b")]))).toEqual([["a"], ["b"]]);
    expect(ids(clusterMarkers([pt(0, 0, "a"), pt(43.9, 0, "b")]))).toEqual([["a", "b"]]);
    // Euclidean: 30 across and 32 down is 43.9px apart.
    expect(ids(clusterMarkers([pt(0, 0, "a"), pt(30, 32, "b")]))).toEqual([["a", "b"]]);
    expect(ids(clusterMarkers([pt(0, 0, "a"), pt(30, 33, "b")]))).toEqual([["a"], ["b"]]);
  });

  it("chains: three points 30px apart merge although the ends are 60px apart", () => {
    const groups = clusterMarkers([pt(60, 0, "c", "2025-03-24"), pt(0, 0, "a", "2025-03-10"), pt(30, 0, "b", "2025-03-17")]);
    expect(ids(groups)).toEqual([["a", "b", "c"]]);
    expect(groups[0]!.x).toBe(30);
    expect(groups[0]!.y).toBe(0);
  });

  it("the same Events merge at a narrower width (recomputed per draw)", () => {
    const at = (pxPerDay: number) => [pt(0, 10, "a", "2025-03-10"), pt(7 * pxPerDay, 12, "b", "2025-03-17"), pt(14 * pxPerDay, 14, "c", "2025-03-24")];
    expect(ids(clusterMarkers(at(8)))).toEqual([["a"], ["b"], ["c"]]); // 56px apart
    expect(ids(clusterMarkers(at(2)))).toEqual([["a", "b", "c"]]); // 14px apart
  });

  it("orders groups by smallest x, members by rateDate then id; centre is the mean", () => {
    const groups = clusterMarkers([
      pt(200, 0, "z"),
      pt(10, 20, "y", "2025-03-11"),
      pt(0, 0, "x", "2025-03-11"),
      pt(5, 10, "w", "2025-03-12"),
    ]);
    expect(ids(groups)).toEqual([["x", "y", "w"], ["z"]]);
    expect(groups[0]!.x).toBe(5);
    expect(groups[0]!.y).toBe(10);
    expect(clusterMarkers([])).toEqual([]);
  });

  it("takes a minimum distance", () => {
    expect(ids(clusterMarkers([pt(0, 0, "a"), pt(10, 0, "b")], 10))).toEqual([["a"], ["b"]]);
  });
});

describe("marker days and stepping", () => {
  const records = [{ date: "2023-06-20" }, { date: "2023-06-21" }, { date: "2023-06-23" }, { date: "2023-06-26" }, { date: "2023-06-27" }];

  it("markerIndex agrees with markerRecord", () => {
    for (const date of ["2023-06-19", "2023-06-20", "2023-06-22", "2023-06-24", "2023-07-01"]) {
      const i = markerIndex(records, date);
      expect(i < 0 ? null : records[i]).toBe(markerRecord(records, date));
    }
  });

  it("marker days are the records markers sit on, unique and ascending", () => {
    const events = [ev("c", "2023-06-26"), ev("a", "2023-06-21"), ev("b", "2023-06-22"), ev("x", "2023-06-19")];
    expect(markerDays(records, events)).toEqual([1, 3]);
    expect(markerDays(records, [])).toEqual([]);
    expect(eventsOnDay(records, events, 1)).toEqual([ev("a", "2023-06-21"), ev("b", "2023-06-22")]);
    expect(eventsOnDay(records, events, 2)).toEqual([]);
  });

  it("] goes to the next marker day, [ to the previous", () => {
    const days = [1, 3, 6];
    expect(stepEventDay(days, 0, "]")).toBe(1);
    expect(stepEventDay(days, 1, "]")).toBe(3);
    expect(stepEventDay(days, 4, "]")).toBe(6);
    expect(stepEventDay(days, 4, "[")).toBe(3);
    expect(stepEventDay(days, 3, "[")).toBe(1);
    expect(stepEventDay(days, 9, "[")).toBe(6);
  });

  it("stays at the first / last marker day (and beyond them)", () => {
    const days = [1, 3, 6];
    expect(stepEventDay(days, 6, "]")).toBe(6);
    expect(stepEventDay(days, 1, "[")).toBe(1);
    expect(stepEventDay(days, 8, "]")).toBe(8);
    expect(stepEventDay(days, 0, "[")).toBe(0);
  });

  it("with no crosshair: ] to the first marker day, [ to the last", () => {
    expect(stepEventDay([1, 3, 6], null, "]")).toBe(1);
    expect(stepEventDay([1, 3, 6], null, "[")).toBe(6);
  });

  it("no marker days: nothing happens", () => {
    expect(stepEventDay([], null, "]")).toBeNull();
    expect(stepEventDay([], 2, "[")).toBeNull();
  });
});

// Story 2.9: the pair's Large Moves that no Event explains (explainingEvent, AD-18).
describe("unexplainedMoveDates", () => {
  const move = (pair: string, date: string) => ({ pair, date, pctChange: 2 });
  const ev = (id: string, rateDate: string) => ({ id, rateDate });
  // The slice of USD/TRY: a lira-wide Event and a USD/TRY-only Event (both already filtered to the pair).
  const slice = [ev("lira-wide", "2023-06-22"), ev("usd-only", "2025-03-10")];
  const moves = [
    move("USD/TRY", "2023-06-22"),
    move("USD/TRY", "2025-03-10"),
    move("USD/TRY", "2026-11-24"),
    move("EUR/TRY", "2026-11-23"),
    move("EUR/TRY", "2026-11-24"),
  ];

  it("keeps the pair's moves no Event explains", () => {
    expect(unexplainedMoveDates(moves, "USD/TRY", slice)).toEqual(new Set(["2026-11-24"]));
  });

  it("an explained move (lira-wide or pair Event) and an ordinary day are not in the set", () => {
    const dates = unexplainedMoveDates(moves, "USD/TRY", slice);
    expect(dates.has("2023-06-22")).toBe(false);
    expect(dates.has("2025-03-10")).toBe(false);
    expect(dates.has("2026-11-25")).toBe(false);
  });

  it("ignores another pair's moves", () => {
    expect(unexplainedMoveDates(moves, "USD/TRY", slice).has("2026-11-23")).toBe(false);
    expect(unexplainedMoveDates(moves, "EUR/TRY", [])).toEqual(new Set(["2026-11-23", "2026-11-24"]));
  });

  it("an Event on another day does not explain a move; no moves ⇒ empty set", () => {
    expect(unexplainedMoveDates([move("USD/TRY", "2025-03-11")], "USD/TRY", slice)).toEqual(new Set(["2025-03-11"]));
    expect(unexplainedMoveDates([], "USD/TRY", slice)).toEqual(new Set());
  });
});
