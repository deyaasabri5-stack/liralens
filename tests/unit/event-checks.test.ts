import { describe, expect, it } from "vitest";
import {
  RATE_DATE_CUTOFF,
  checkCitations,
  checkRateDate,
  checkSources,
  takesNextPublishingDay,
} from "../../src/lib/content/event-checks";
import type { EventSource } from "../../src/lib/content/event-schemas";

// Cross-file Event rules (Story 2.4): sources, citations, rateDate.

const src = (id: string, kind: EventSource["kind"]): EventSource => ({
  id,
  kind,
  title: id,
  url: "https://example.org",
  accessed: "2026-12-01",
});

/** The first error of a rateDate result (fails the test when the check was skipped). */
function first(result: ReturnType<typeof checkRateDate>): string | undefined {
  if (!Array.isArray(result)) throw new Error("rateDate check was skipped");
  return result[0];
}

describe("checkSources()", () => {
  it("passes official first plus news", () => {
    expect(checkSources({ sources: [src("a", "official"), src("b", "news"), src("c", "data")] })).toEqual([]);
  });
  it("fails with no news, news first, or no official", () => {
    expect(checkSources({ sources: [src("a", "official")] })).toHaveLength(1);
    expect(checkSources({ sources: [src("b", "news"), src("a", "official")] })[0]).toMatch(/first source must be official/);
    expect(checkSources({ sources: [src("b", "news")] }).join()).toMatch(/at least one official/);
  });
});

describe("checkCitations()", () => {
  const meta = { sources: [src("tcmb", "official"), src("reuters", "news")] };
  it("passes listed ids", () => {
    expect(checkCitations("A ([x](#src-tcmb)) and [y](#src-reuters).", meta)).toEqual([]);
  });
  it("fails an unknown id, naming it", () => {
    const errors = checkCitations("[x](#src-nope)", meta);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/nope/);
  });
});

describe("checkRateDate() with the calendar", () => {
  const calendar = [
    { source: "TCMB_EVDS", year: 2026, holidays: ["2026-10-28", "2026-10-29"] },
    { source: "ECB", year: 2026, holidays: ["2026-11-27"] },
  ];
  const ctx = { calendar, usdDates: null };
  it("Friday 16:00 → Monday", () => {
    expect(checkRateDate({ date: "2026-11-27", time: "16:00", rateDate: "2026-11-30" }, ctx)).toEqual([]);
  });
  it("Friday (no time) → Friday; Monday fails", () => {
    expect(checkRateDate({ date: "2026-11-27", rateDate: "2026-11-27" }, ctx)).toEqual([]);
    expect(checkRateDate({ date: "2026-11-27", rateDate: "2026-11-30" }, ctx)).toHaveLength(1);
  });
  it("13:59 is still the same day", () => {
    expect(checkRateDate({ date: "2026-11-27", time: "13:59", rateDate: "2026-11-27" }, ctx)).toEqual([]);
    expect(checkRateDate({ date: "2026-11-27", time: "10:00", rateDate: "2026-11-27" }, ctx)).toEqual([]);
  });
  it("14:00 exactly (a scheduled TCMB decision) takes the next publishing day", () => {
    expect(checkRateDate({ date: "2026-11-26", time: "14:00", rateDate: "2026-11-27" }, ctx)).toEqual([]);
    expect(first(checkRateDate({ date: "2026-11-26", time: "14:00", rateDate: "2026-11-26" }, ctx))).toMatch(
      /at or after 14:00.*expected 2026-11-27/,
    );
  });
  it("15:00 and 15:30 (before the 15:30 announcement) also take the next publishing day", () => {
    expect(checkRateDate({ date: "2026-11-27", time: "15:00", rateDate: "2026-11-30" }, ctx)).toEqual([]);
    expect(checkRateDate({ date: "2026-11-27", time: "15:30", rateDate: "2026-11-30" }, ctx)).toEqual([]);
    expect(checkRateDate({ date: "2026-11-27", time: "15:30", rateDate: "2026-11-27" }, ctx)).toHaveLength(1);
  });
  it("14:00 the day before a holiday skips the holiday", () => {
    expect(checkRateDate({ date: "2026-10-27", time: "14:00", rateDate: "2026-10-30" }, ctx)).toEqual([]);
  });
  it("a holiday or weekend rateDate fails", () => {
    expect(first(checkRateDate({ date: "2026-10-29", rateDate: "2026-10-29" }, ctx))).toMatch(/holiday/);
    expect(first(checkRateDate({ date: "2026-11-28", rateDate: "2026-11-28" }, ctx))).toMatch(/weekend/);
  });
  it("skips holidays and weekends to the next publishing day", () => {
    expect(checkRateDate({ date: "2026-10-28", rateDate: "2026-10-30" }, ctx)).toEqual([]);
    expect(checkRateDate({ date: "2026-11-28", rateDate: "2026-11-30" }, ctx)).toEqual([]);
  });
  it("a rateDate before the date fails", () => {
    expect(checkRateDate({ date: "2026-11-27", rateDate: "2026-11-26" }, ctx)).toHaveLength(1);
  });
});

describe("checkRateDate() with USD Rate Dates", () => {
  const ctx = { calendar: [], usdDates: ["2019-03-07", "2019-03-08", "2019-03-11"] };
  it("passes the first USD date on or after date, or after it from 14:00", () => {
    expect(checkRateDate({ date: "2019-03-09", rateDate: "2019-03-11" }, ctx)).toEqual([]);
    expect(checkRateDate({ date: "2019-03-08", time: "17:00", rateDate: "2019-03-11" }, ctx)).toEqual([]);
    expect(checkRateDate({ date: "2019-03-07", time: "14:00", rateDate: "2019-03-08" }, ctx)).toEqual([]);
    expect(checkRateDate({ date: "2019-03-07", time: "13:59", rateDate: "2019-03-07" }, ctx)).toEqual([]);
    expect(first(checkRateDate({ date: "2019-03-07", time: "14:00", rateDate: "2019-03-07" }, ctx))).toMatch(/expected 2019-03-08/);
  });
  it("fails a rateDate with no USD Rate, or not the first", () => {
    expect(first(checkRateDate({ date: "2019-03-09", rateDate: "2019-03-10" }, ctx))).toMatch(/no TCMB_EVDS USD Rate/);
    expect(first(checkRateDate({ date: "2019-03-08", rateDate: "2019-03-11" }, ctx))).toMatch(/expected 2019-03-08/);
  });
  it("uses USD dates when only one of the two years is in the calendar", () => {
    const partial = { calendar: [{ source: "TCMB_EVDS", year: 2019, holidays: [] }], usdDates: null };
    expect(checkRateDate({ date: "2018-12-31", rateDate: "2019-01-02" }, partial)).toHaveProperty("skipped");
  });
  it("skips with a reason when USD.json is absent", () => {
    expect(checkRateDate({ date: "2019-03-09", rateDate: "2019-03-11" }, { calendar: null, usdDates: null, usdFile: "d/rates/USD.json" }))
      .toEqual({ skipped: "d/rates/USD.json absent (no EVDS history yet)" });
  });
});

describe("takesNextPublishingDay()", () => {
  it("is true from the 14:00 cutoff on, false before it and with no time", () => {
    expect(RATE_DATE_CUTOFF).toBe("14:00");
    expect(takesNextPublishingDay(undefined)).toBe(false);
    expect(takesNextPublishingDay("00:00")).toBe(false);
    expect(takesNextPublishingDay("10:00")).toBe(false);
    expect(takesNextPublishingDay("13:59")).toBe(false);
    expect(takesNextPublishingDay("14:00")).toBe(true);
    expect(takesNextPublishingDay("15:30")).toBe(true);
    expect(takesNextPublishingDay("23:59")).toBe(true);
  });
});
