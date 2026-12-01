import { describe, expect, it } from "vitest";
import { isPastUpcoming, upcomingVisibility } from "../../src/lib/upcoming-filter";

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
