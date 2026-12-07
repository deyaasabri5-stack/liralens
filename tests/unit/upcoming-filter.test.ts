import { describe, expect, it } from "vitest";
import { compareUpcoming, isPastUpcoming, pickNextUpcoming, upcomingVisibility, type UpcomingKey } from "../../src/lib/upcoming-filter";
import { compareUpcoming as viewCompareUpcoming } from "../../src/lib/upcoming-view";

// Story 4.4: the What's Ahead client filter with fixed clocks around the Istanbul midnight (UTC+3).

const ist = (local: string) => new Date(`${local}+03:00`);

describe("isPastUpcoming", () => {
  it("keeps an event all of its own Istanbul day", () => {
    expect(isPastUpcoming("2026-12-03", ist("2026-12-03T00:00:00"))).toBe(false);
    expect(isPastUpcoming("2026-12-03", ist("2026-12-03T23:59:00"))).toBe(false);
  });

  it("hides it from the next Istanbul day", () => {
    expect(isPastUpcoming("2026-12-03", ist("2026-12-04T00:01:00"))).toBe(true);
  });

  it("uses the Istanbul day, not UTC: 21:30Z on 3 Dec is 00:30 on 4 Dec", () => {
    expect(isPastUpcoming("2026-12-03", new Date("2026-12-03T21:30:00Z"))).toBe(true);
    expect(isPastUpcoming("2026-12-04", new Date("2026-12-03T21:30:00Z"))).toBe(false);
  });

  it("keeps future dates", () => {
    expect(isPastUpcoming("2027-01-21", ist("2026-12-04T00:01:00"))).toBe(false);
  });

  it("fails open on a bad or missing date", () => {
    const late = ist("2030-01-01T12:00:00");
    for (const bad of ["x", "", "2026-12-3", "2026/12/03", " 2026-12-03", null, undefined]) {
      expect(isPastUpcoming(bad, late)).toBe(false);
    }
  });
});

describe("upcomingVisibility", () => {
  const dates = ["2026-12-03", "2026-12-10", "2026-12-10", "2027-01-21", "2027-02-03"];

  it("a mixed list: hides only the passed rows", () => {
    expect(upcomingVisibility(dates, new Date("2026-12-10T21:30:00Z"))).toEqual({
      hidden: [true, true, true, false, false],
      allPast: false,
    });
  });

  it("before every date: nothing hidden", () => {
    expect(upcomingVisibility(dates, ist("2026-12-03T23:59:00"))).toEqual({ hidden: [false, false, false, false, false], allPast: false });
  });

  it("after every date: all hidden, allPast", () => {
    expect(upcomingVisibility(dates, ist("2027-02-04T00:01:00"))).toEqual({ hidden: [true, true, true, true, true], allPast: true });
  });

  it("a bad date stays shown, so the list is not all past", () => {
    expect(upcomingVisibility(["2026-12-03", "x", null], ist("2027-02-04T00:01:00"))).toEqual({ hidden: [true, false, false], allPast: false });
    // Bad dates that would sort below today in a bare string compare still stay shown.
    expect(upcomingVisibility(["", "2026-12-3", "2026/12/03", undefined], ist("2027-02-04T00:01:00"))).toEqual({
      hidden: [false, false, false, false],
      allPast: false,
    });
  });

  it("an empty list is never all past", () => {
    expect(upcomingVisibility([], ist("2027-02-04T00:01:00"))).toEqual({ hidden: [], allPast: false });
  });
});

// Story 4.6: the Home "Coming up" card's pick, with the fixture build's calendar rows.
describe("pickNextUpcoming", () => {
  const item = (type: UpcomingKey["type"], date: string): UpcomingKey & { title: string } => ({ id: `${type}-${date}`, type, date, title: `t ${date}` });
  const CPI_03 = item("cpi-release", "2026-12-03");
  const TCMB_10 = item("tcmb-decision", "2026-12-10");
  const CPI_10 = item("cpi-release", "2026-12-10");
  const TCMB_JAN = item("tcmb-decision", "2027-01-21");
  const ITEMS = [CPI_03, TCMB_10, CPI_10, TCMB_JAN];

  it("picks an item dated today (Istanbul)", () => {
    expect(pickNextUpcoming(ITEMS, ist("2026-12-03T12:00:00"))).toBe(CPI_03);
  });

  it("skips a passed date: built 30 Nov, browser 4 Dec → the 10 Dec rate decision (same-day tie)", () => {
    expect(pickNextUpcoming(ITEMS, ist("2026-11-30T09:00:00"))).toBe(CPI_03);
    expect(pickNextUpcoming(ITEMS, ist("2026-12-04T09:00:00"))).toBe(TCMB_10);
    // Whatever the input order.
    expect(pickNextUpcoming([CPI_10, TCMB_JAN, TCMB_10, CPI_03], ist("2026-12-04T09:00:00"))).toBe(TCMB_10);
  });

  it("Istanbul midnight: kept at 23:59, dropped at 00:00 the next day (21:00Z)", () => {
    expect(pickNextUpcoming(ITEMS, ist("2026-12-03T23:59:00"))).toBe(CPI_03);
    expect(pickNextUpcoming(ITEMS, ist("2026-12-04T00:00:00"))).toBe(TCMB_10);
    expect(pickNextUpcoming(ITEMS, new Date("2026-12-03T21:00:00Z"))).toBe(TCMB_10);
  });

  it("null when every date has passed, and for an empty list", () => {
    expect(pickNextUpcoming(ITEMS, ist("2027-04-01T09:00:00"))).toBeNull();
    expect(pickNextUpcoming([], ist("2026-11-30T09:00:00"))).toBeNull();
  });

  it("never picks a malformed date", () => {
    const bad = { id: "x", type: "cpi-release" as const, date: "2026-12-3" };
    expect(pickNextUpcoming([bad, TCMB_JAN], ist("2026-11-30T09:00:00"))).toBe(TCMB_JAN);
    expect(pickNextUpcoming([bad], ist("2026-11-30T09:00:00"))).toBeNull();
  });
});

describe("compareUpcoming", () => {
  it("is the one re-exported by upcoming-view", () => {
    expect(viewCompareUpcoming).toBe(compareUpcoming);
  });
});

describe("home-upcoming-controller helpers", async () => {
  const { comingUpAccessibleName, sourceNameAttr } = await import("../../src/lib/home-upcoming-controller");
  it("the accessible name starts with the visible label", () => {
    expect(comingUpAccessibleName("Coming up", "TCMB rate decision", { date: "11 Dec 2026", source: "TCMB", lang: "en" })).toBe(
      "Coming up: TCMB rate decision, 11 Dec 2026 · TCMB",
    );
    expect(comingUpAccessibleName("Coming up", "The next dates haven't been announced yet")).toBe("Coming up: The next dates haven't been announced yet");
    expect(sourceNameAttr("cpi-release")).toBe("data-source-name-cpi-release");
  });
});
