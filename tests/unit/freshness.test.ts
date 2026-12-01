import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  PUBLISH_CUTOFF,
  STALE_AFTER_MISSED_DAYS,
  type Calendars,
  isStale,
  missedPublishingDates,
  missedPublishingDays,
  sourceInUse,
  staleBannerDate,
  todayIstanbul,
} from "../../src/lib/analytics/freshness";
import { CalendarFile } from "../../src/lib/data/schemas";

const read = (name: string) =>
  CalendarFile.parse(JSON.parse(readFileSync(fileURLToPath(new URL(`../../data/calendar/${name}`, import.meta.url)), "utf8")));
const calendars: Calendars = { TCMB_EVDS: read("tcmb.json"), ECB: read("target.json") };
/** Istanbul is UTC+3 all year (no DST since 2016). */
const ist = (local: string) => new Date(`${local}+03:00`);
/** A TCMB calendar with no holidays in 2026 and 2027. */
const none: CalendarFile = [
  { source: "TCMB_EVDS", year: 2026, holidays: [] },
  { source: "TCMB_EVDS", year: 2027, holidays: [] },
];
const TR = "TCMB_EVDS" as const;

describe("todayIstanbul", () => {
  it("is already the next day in Istanbul at 21:30 UTC", () => {
    expect(todayIstanbul(new Date("2026-12-01T21:30:00Z"))).toBe("2026-12-02");
  });

  it("is the same day before 21:00 UTC", () => {
    expect(todayIstanbul(new Date("2026-12-01T20:59:59Z"))).toBe("2026-12-01");
    expect(todayIstanbul(new Date("2026-12-31T21:00:00Z"))).toBe("2027-01-01");
  });

  it("throws on an invalid date", () => {
    expect(() => todayIstanbul(new Date("nope"))).toThrow();
  });
});

describe("missedPublishingDays", () => {
  it("Friday rate, Monday 10:00: weekend and today before 16:30 do not count", () => {
    expect(missedPublishingDays("2026-11-27", none, ist("2026-11-30T10:00:00"), TR)).toBe(0);
  });

  it("Friday rate, Tuesday 17:00: Monday and Tuesday are missed", () => {
    expect(missedPublishingDays("2026-11-27", none, ist("2026-12-01T17:00:00"), TR)).toBe(2);
  });

  it("counts today only after 16:30 Istanbul", () => {
    expect(missedPublishingDays("2026-11-27", none, ist("2026-11-30T16:29:00"), TR)).toBe(0);
    expect(missedPublishingDays("2026-11-27", none, ist("2026-11-30T16:30:00"), TR)).toBe(0);
    expect(missedPublishingDays("2026-11-27", none, ist("2026-11-30T16:30:01"), TR)).toBe(1);
    expect(missedPublishingDays("2026-11-27", none, ist("2026-11-30T16:31:00"), TR)).toBe(1);
  });

  it("uses Istanbul's date, not UTC's, around midnight", () => {
    // 2026-12-01T21:30Z is Wed 2026-12-02 00:30 in Istanbul: Mon and Tue are missed, Wed is before 16:30.
    expect(missedPublishingDays("2026-11-27", none, new Date("2026-12-01T21:30:00Z"), TR)).toBe(2);
  });

  it("is 0 when the latest date is today or later", () => {
    expect(missedPublishingDays("2026-11-30", none, ist("2026-11-30T23:00:00"), TR)).toBe(0);
    expect(missedPublishingDays("2026-12-01", none, ist("2026-11-30T23:00:00"), TR)).toBe(0);
  });

  it("skips the source's own holidays", () => {
    const cal: CalendarFile = [{ source: "TCMB_EVDS", year: 2026, holidays: ["2026-11-30"] }];
    expect(missedPublishingDays("2026-11-27", cal, ist("2026-12-01T17:00:00"), TR)).toBe(1);
    // Another source's entries in the same list are ignored.
    const mixed: CalendarFile = [...cal, { source: "ECB", year: 2026, holidays: ["2026-12-01"] }];
    expect(missedPublishingDays("2026-11-27", mixed, ist("2026-12-01T17:00:00"), TR)).toBe(1);
    expect(missedPublishingDays("2026-11-27", mixed, ist("2026-12-01T17:00:00"), "ECB")).toBe(1);
  });

  it("crosses a year boundary", () => {
    // Thu 2026-12-31 rate; Fri 2027-01-01 is a holiday; Mon 2027-01-04 17:00 → 1 missed.
    expect(missedPublishingDays("2026-12-31", calendars.TCMB_EVDS, ist("2027-01-04T17:00:00"), TR)).toBe(1);
  });

  it("throws when a year in the span has no entry for the source", () => {
    const only2026: CalendarFile = [{ source: "TCMB_EVDS", year: 2026, holidays: [] }];
    expect(() => missedPublishingDays("2026-12-31", only2026, ist("2027-01-04T17:00:00"), TR)).toThrow(
      /No TCMB_EVDS holiday calendar entry for 2027/,
    );
    expect(() => missedPublishingDays("2026-11-27", none, ist("2026-12-01T17:00:00"), "ECB")).toThrow(/No ECB .* 2026/);
    expect(() => missedPublishingDays("2028-01-03", calendars.TCMB_EVDS, ist("2028-01-05T17:00:00"), TR)).toThrow(/2028/);
    // No span (latest date is today): nothing to check.
    expect(missedPublishingDays("2030-01-02", none, ist("2030-01-02T17:00:00"), TR)).toBe(0);
  });

  it("rejects a malformed Rate Date", () => {
    expect(() => missedPublishingDays("27/11/2026", none, ist("2026-12-01T17:00:00"), TR)).toThrow();
    expect(() => missedPublishingDays("2026-02-30", none, ist("2026-12-01T17:00:00"), TR)).toThrow();
  });
});

describe("missedPublishingDates", () => {
  it("lists the missed days in order, skipping weekends, holidays and today before 16:30", () => {
    expect(missedPublishingDates("2026-11-27", none, ist("2026-11-30T10:00:00"), TR)).toEqual([]);
    expect(missedPublishingDates("2026-11-25", none, ist("2026-11-27T17:00:00"), TR)).toEqual(["2026-11-26", "2026-11-27"]);
    expect(missedPublishingDates("2026-11-25", none, ist("2026-11-27T16:00:00"), TR)).toEqual(["2026-11-26"]);
    expect(missedPublishingDates("2026-11-27", none, ist("2026-12-01T17:00:00"), TR)).toEqual(["2026-11-30", "2026-12-01"]);
    const cal: CalendarFile = [{ source: "TCMB_EVDS", year: 2026, holidays: ["2026-11-30"] }];
    expect(missedPublishingDates("2026-11-27", cal, ist("2026-12-01T17:00:00"), TR)).toEqual(["2026-12-01"]);
  });

  it("uses only the given source's holidays (TARGET Christmas for ECB)", () => {
    const now = ist("2026-12-28T17:00:00");
    expect(missedPublishingDates("2026-12-24", calendars.TCMB_EVDS, now, TR)).toEqual(["2026-12-25", "2026-12-28"]);
    expect(missedPublishingDates("2026-12-24", calendars.ECB, now, "ECB")).toEqual(["2026-12-28"]);
  });

  it("always agrees with missedPublishingDays", () => {
    for (const now of ["2026-11-30T10:00:00", "2026-12-01T17:00:00", "2027-01-04T17:00:00"]) {
      expect(missedPublishingDates("2026-11-27", calendars.TCMB_EVDS, ist(now), TR)).toHaveLength(
        missedPublishingDays("2026-11-27", calendars.TCMB_EVDS, ist(now), TR),
      );
    }
  });

  it("throws like missedPublishingDays when a year has no entry", () => {
    expect(() => missedPublishingDates("2026-11-27", none, ist("2026-12-01T17:00:00"), "ECB")).toThrow(/No ECB .* 2026/);
  });
});

describe("isStale", () => {
  it("Friday rate, Monday 10:00 Istanbul: not stale", () => {
    expect(isStale({ TCMB_EVDS: "2026-11-27" }, calendars, ist("2026-11-30T10:00:00"))).toBe(false);
  });

  it("Friday rate, Tuesday 17:00 Istanbul: stale (Monday and Tuesday missed)", () => {
    expect(isStale({ TCMB_EVDS: "2026-11-27" }, calendars, ist("2026-12-01T17:00:00"))).toBe(true);
  });

  it("16:30 boundary on the second missed day", () => {
    expect(isStale({ TCMB_EVDS: "2026-11-27" }, calendars, ist("2026-12-01T16:29:00"))).toBe(false);
    expect(isStale({ TCMB_EVDS: "2026-11-27" }, calendars, ist("2026-12-01T16:31:00"))).toBe(true);
  });

  it("TR holiday that is a TARGET working day: TCMB not stale, ECB stale", () => {
    // Mon 2027-05-17 to Wed 2027-05-19 are Kurban Bayramı (TR) but TARGET working days.
    const now = ist("2027-05-20T17:00:00");
    expect(missedPublishingDays("2027-05-14", calendars.TCMB_EVDS, now, TR)).toBe(1);
    expect(isStale({ TCMB_EVDS: "2027-05-14" }, calendars, now)).toBe(false);
    expect(isStale({ ECB: "2027-05-14" }, calendars, now)).toBe(true);
  });

  it("a TR holiday Monday alone keeps a TCMB rate fresh on Tuesday evening", () => {
    const cals: Calendars = {
      TCMB_EVDS: [{ source: "TCMB_EVDS", year: 2026, holidays: ["2026-11-30"] }],
      ECB: [{ source: "ECB", year: 2026, holidays: [] }],
    };
    expect(isStale({ TCMB_EVDS: "2026-11-27" }, cals, ist("2026-12-01T17:00:00"))).toBe(false);
    expect(isStale({ ECB: "2026-11-27" }, cals, ist("2026-12-01T17:00:00"))).toBe(true);
  });

  it("TARGET holiday with ECB in use: not stale", () => {
    // Good Friday 2026-04-03 and Easter Monday 2026-04-06; ECB rate from Thu 2026-04-02.
    expect(isStale({ ECB: "2026-04-02" }, calendars, ist("2026-04-06T17:00:00"))).toBe(false);
    expect(isStale({ ECB: "2026-04-02" }, calendars, ist("2026-04-07T17:00:00"))).toBe(false);
    expect(isStale({ ECB: "2026-04-02" }, calendars, ist("2026-04-08T17:00:00"))).toBe(true);
  });

  it("judges by the source in use, the one with the latest date", () => {
    const meta = { TCMB_EVDS: "2026-03-31", ECB: "2026-04-02" } as const;
    expect(sourceInUse(meta)).toEqual({ source: "ECB", date: "2026-04-02" });
    expect(isStale(meta, calendars, ist("2026-04-07T17:00:00"))).toBe(false);
  });

  it("prefers EVDS on a tie", () => {
    expect(sourceInUse({ ECB: "2026-11-27", TCMB_EVDS: "2026-11-27" })).toEqual({ source: "TCMB_EVDS", date: "2026-11-27" });
  });

  it("ignores entries of another source inside a calendar", () => {
    const mixed: Calendars = {
      TCMB_EVDS: [...none, { source: "ECB", year: 2026, holidays: ["2026-11-30", "2026-12-01"] }],
      ECB: calendars.ECB,
    };
    expect(isStale({ TCMB_EVDS: "2026-11-27" }, mixed, ist("2026-12-01T17:00:00"))).toBe(true);
  });

  it("throws when either calendar is missing", () => {
    const now = ist("2026-12-01T17:00:00");
    const noEcb = { TCMB_EVDS: calendars.TCMB_EVDS } as unknown as Calendars;
    const noTcmb = { ECB: calendars.ECB } as unknown as Calendars;
    expect(() => isStale({ TCMB_EVDS: "2026-11-27" }, noEcb, now)).toThrow(/Missing the ECB holiday calendar/);
    expect(() => isStale({ ECB: "2026-11-27" }, noTcmb, now)).toThrow(/Missing the TCMB_EVDS holiday calendar/);
    expect(() => isStale({}, noEcb, now)).toThrow(/Missing/);
  });

  it("a pair with no Rate Date is stale", () => {
    expect(sourceInUse({})).toBeNull();
    expect(isStale({}, calendars, ist("2026-11-30T10:00:00"))).toBe(true);
  });
});

describe("staleBannerDate (Stale banner, Story 1.16)", () => {
  const usd = { TCMB_EVDS: "2026-11-27" } as const;

  it("Monday morning: a Friday Rate is fresh, no banner", () => {
    expect(staleBannerDate([usd], calendars, ist("2026-11-30T09:00:00"))).toBeNull();
  });

  it("Wednesday 17:00: the Friday Rate is stale, the banner names its date", () => {
    expect(staleBannerDate([usd], calendars, ist("2026-12-02T17:00:00"))).toBe("2026-11-27");
  });

  it("Turkish holiday: a Tuesday Rate before Republic Day is fresh on Friday morning", () => {
    // 28-29 Oct 2026 are TR holidays; Fri 30 Oct before 16:30 does not count yet.
    expect(staleBannerDate([{ TCMB_EVDS: "2026-10-27" }], calendars, ist("2026-10-30T10:00:00"))).toBeNull();
    expect(staleBannerDate([{ TCMB_EVDS: "2026-10-27" }], calendars, ist("2026-11-02T17:00:00"))).toBe("2026-10-27");
  });

  it("ECB in use: judged with the TARGET calendar only", () => {
    const gbp = { ECB: "2026-11-27" } as const;
    const now = ist("2026-12-01T17:00:00");
    // TR holidays on Mon/Tue must not keep an ECB Rate fresh...
    const trHolidays: Calendars = {
      TCMB_EVDS: [{ source: "TCMB_EVDS", year: 2026, holidays: ["2026-11-30", "2026-12-01"] }],
      ECB: [{ source: "ECB", year: 2026, holidays: [] }],
    };
    expect(staleBannerDate([gbp], trHolidays, now)).toBe("2026-11-27");
    // ...while TARGET holidays on those days do.
    const targetHolidays: Calendars = {
      TCMB_EVDS: [{ source: "TCMB_EVDS", year: 2026, holidays: [] }],
      ECB: [{ source: "ECB", year: 2026, holidays: ["2026-11-30", "2026-12-01"] }],
    };
    expect(staleBannerDate([gbp], targetHolidays, now)).toBeNull();
  });

  it("mixed dates: names the oldest stale date", () => {
    const eur = { TCMB_EVDS: "2026-11-27" } as const;
    const sar = { TCMB_EVDS: "2026-11-26" } as const;
    expect(staleBannerDate([eur, sar], calendars, ist("2026-12-01T17:00:00"))).toBe("2026-11-26");
    expect(staleBannerDate([sar, eur], calendars, ist("2026-12-01T17:00:00"))).toBe("2026-11-26");
  });

  it("only stale pairs count: a fresh pair's older date is never named", () => {
    // Mon 30 Nov 17:00: the 27 Nov Rate missed 1 day (fresh), the 25 Nov Rate missed 3 (stale).
    const now = ist("2026-11-30T17:00:00");
    expect(staleBannerDate([{ TCMB_EVDS: "2026-11-27" }], calendars, now)).toBeNull();
    expect(staleBannerDate([{ TCMB_EVDS: "2026-11-27" }, { TCMB_EVDS: "2026-11-25" }], calendars, now)).toBe("2026-11-25");
  });

  it("names the source-in-use date, not an older backup date", () => {
    const meta = { TCMB_EVDS: "2026-11-20", ECB: "2026-11-27" } as const;
    expect(staleBannerDate([meta], calendars, ist("2026-12-02T17:00:00"))).toBe("2026-11-27");
  });

  it("ignores pairs with no meta entry or no Rate Date (no Rate, no banner)", () => {
    const now = ist("2026-12-02T17:00:00");
    expect(staleBannerDate([], calendars, now)).toBeNull();
    expect(staleBannerDate([undefined, null, {}], calendars, now)).toBeNull();
    expect(staleBannerDate([undefined, usd], calendars, now)).toBe("2026-11-27");
  });

  it("throws on a calendar gap (the caller keeps its earlier state)", () => {
    expect(() => staleBannerDate([usd], calendars, ist("2029-01-03T17:00:00"))).toThrow(/No TCMB_EVDS holiday calendar entry/);
  });
});

describe("freshness constants (Story 3.5: shown on Sources & Method)", () => {
  it("the publishing cutoff is 16:30 Istanbul and stale means 2 missed days", () => {
    expect(PUBLISH_CUTOFF).toEqual({ hour: 16, minute: 30 });
    expect(STALE_AFTER_MISSED_DAYS).toBe(2);
  });
});
