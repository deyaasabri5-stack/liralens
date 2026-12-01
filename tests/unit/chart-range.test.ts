import { describe, expect, it } from "vitest";
import {
  DEFAULT_RANGE,
  RANGES,
  chartCaptions,
  chartTicks,
  isoToUtcDate,
  lineSegments,
  minusDays,
  minusMonths,
  rangeWindow,
  centredWindow,
  CENTRED_WINDOW_DAYS,
  hasCentredRecords,
  tickLabel,
  utcDateToIso,
  weekdaysBetween,
} from "../../src/components/charts/range";
import type { SourceId } from "../../src/lib/data/schemas";

const DAY_MS = 86_400_000;

/** Every weekday from `from` to `to` (inclusive) as `{ date }` records. */
function weekdayRecords(from: string, to: string, source: SourceId = "TCMB_EVDS") {
  const out: { date: string; value: number; source: SourceId }[] = [];
  for (let ms = isoToUtcDate(from).getTime(); ms <= isoToUtcDate(to).getTime(); ms += DAY_MS) {
    const day = new Date(ms).getUTCDay();
    if (day >= 1 && day <= 5) out.push({ date: utcDateToIso(new Date(ms)), value: 1 + out.length, source });
  }
  return out;
}

const HISTORY = weekdayRecords("2005-01-03", "2026-11-27");

describe("ranges", () => {
  it("are 1M, 1Y, 5Y, All with 1Y as the default", () => {
    expect(RANGES).toEqual(["1M", "1Y", "5Y", "All"]);
    expect(DEFAULT_RANGE).toBe("1Y");
  });
});

describe("minusMonths", () => {
  it("subtracts calendar months in UTC and clamps the day to the month end", () => {
    expect(minusMonths("2026-11-27", 1)).toBe("2026-10-27");
    expect(minusMonths("2026-11-27", 12)).toBe("2025-11-27");
    expect(minusMonths("2026-11-27", 60)).toBe("2021-11-27");
    expect(minusMonths("2026-03-31", 1)).toBe("2026-02-28");
    expect(minusMonths("2024-03-31", 1)).toBe("2024-02-29");
    expect(minusMonths("2024-02-29", 12)).toBe("2023-02-28");
    expect(minusMonths("2026-01-15", 1)).toBe("2025-12-15");
    expect(minusMonths("2026-05-31", 60)).toBe("2021-05-31");
  });
});

describe("minusDays", () => {
  it("moves by calendar days across months and years", () => {
    expect(minusDays("2026-03-01", 1)).toBe("2026-02-28");
    expect(minusDays("2026-12-31", -1)).toBe("2027-01-01");
  });
});

describe("rangeWindow", () => {
  it("1M, 1Y and 5Y end at the latest Rate Date and start that far back, inclusive", () => {
    const m = rangeWindow(HISTORY, "1M");
    expect([m.start, m.end, m.startsAtEarliest]).toEqual(["2026-10-27", "2026-11-27", false]);
    expect(m.records[0]?.date).toBe("2026-10-27");
    expect(m.records.at(-1)?.date).toBe("2026-11-27");

    const y = rangeWindow(HISTORY, "1Y");
    expect([y.start, y.end, y.startsAtEarliest]).toEqual(["2025-11-27", "2026-11-27", false]);
    expect(y.records[0]?.date).toBe("2025-11-27");

    const y5 = rangeWindow(HISTORY, "5Y");
    expect([y5.start, y5.end]).toEqual(["2021-11-27", "2026-11-27"]);
    // 27 Nov 2021 was a Saturday: the first record in view is Monday 29 Nov.
    expect(y5.records[0]?.date).toBe("2021-11-29");
  });

  it("All starts at the earliest record and says so", () => {
    const all = rangeWindow(HISTORY, "All");
    expect([all.start, all.end, all.startsAtEarliest]).toEqual(["2005-01-03", "2026-11-27", true]);
    expect(all.records).toHaveLength(HISTORY.length);
  });

  it("a month-end latest date clamps the start day", () => {
    const records = weekdayRecords("2026-01-01", "2026-03-31");
    expect(rangeWindow(records, "1M").start).toBe("2026-02-28");
  });

  it("a short history never starts before its earliest Rate", () => {
    const jod = weekdayRecords("2023-06-01", "2026-11-27");
    expect(rangeWindow(jod, "1Y").startsAtEarliest).toBe(false);
    for (const range of ["5Y", "All"] as const) {
      const w = rangeWindow(jod, range);
      expect([w.start, w.startsAtEarliest, w.records.length]).toEqual(["2023-06-01", true, jod.length]);
    }
  });

  it("a window exactly reaching the earliest Rate starts at it", () => {
    const records = weekdayRecords("2025-11-27", "2026-11-27");
    expect(rangeWindow(records, "1Y").startsAtEarliest).toBe(true);
  });

  it("throws for no records", () => {
    expect(() => rangeWindow([], "1Y")).toThrow(/no records/);
  });
});

describe("lineSegments", () => {
  const d = (...dates: string[]) => dates.map((date) => ({ date }));

  it("joins weekends and gaps of up to 5 missing weekdays", () => {
    expect(weekdaysBetween("2026-11-20", "2026-11-23")).toBe(0); // Fri → Mon
    expect(lineSegments(d("2026-11-20", "2026-11-23"))).toHaveLength(1);
    // Mon 2 Nov → Mon 9 Nov: Tue–Fri missing (4), joined.
    expect(lineSegments(d("2026-11-02", "2026-11-09"))).toHaveLength(1);
    // Fri 6 Nov → Mon 16 Nov: 5 weekdays strictly between, still joined.
    expect(weekdaysBetween("2026-11-06", "2026-11-16")).toBe(5);
    expect(lineSegments(d("2026-11-06", "2026-11-16"))).toHaveLength(1);
  });

  it("breaks the line when more than 5 weekdays are missing", () => {
    // Fri 6 Nov → Tue 17 Nov: 6 weekdays strictly between.
    expect(weekdaysBetween("2026-11-06", "2026-11-17")).toBe(6);
    expect(lineSegments(d("2026-11-05", "2026-11-06", "2026-11-17", "2026-11-18"))).toEqual([
      d("2026-11-05", "2026-11-06"),
      d("2026-11-17", "2026-11-18"),
    ]);
  });

  it("breaks at a 10-weekday outage and adds no points", () => {
    const records = HISTORY.filter((r) => r.date < "2015-03-02" || r.date > "2015-03-13");
    const segments = lineSegments(records);
    expect(segments).toHaveLength(2);
    expect(segments[0]?.at(-1)?.date).toBe("2015-02-27");
    expect(segments[1]?.[0]?.date).toBe("2015-03-16");
    expect(segments.flat()).toEqual(records);
  });

  it("handles one record and no records", () => {
    expect(lineSegments(d("2026-11-27"))).toEqual([d("2026-11-27")]);
    expect(lineSegments([])).toEqual([]);
  });
});

describe("chartCaptions", () => {
  const rec = (date: string, source: SourceId = "TCMB_EVDS") => ({ date, source });

  it("USD/EUR/GBP from the earliest Rate: 'Data starts 2005 (new lira)'", () => {
    for (const pair of ["USD/TRY", "EUR/TRY", "GBP/TRY"]) {
      const c = chartCaptions([rec("2005-01-03"), rec("2026-11-27")], pair, true, "en");
      expect(c.range).toBe("Data starts 2005 (new lira)");
    }
    expect(chartCaptions([rec("2005-01-03"), rec("2026-11-27")], "USD/TRY", true, "tr").range).toBe(
      "Veriler 2005'te başlıyor (yeni lira)",
    );
  });

  it("a later-starting pair: 'Data from {date}', localized", () => {
    const records = [rec("2023-06-01"), rec("2026-11-27")];
    expect(chartCaptions(records, "JOD/TRY", true, "en").range).toBe("Data from 1 Jun 2023");
    expect(chartCaptions(records, "JOD/TRY", true, "tr").range).toBe("Veriler 1 Haziran 2023 tarihinden itibaren");
  });

  it("no range caption when the window starts after the earliest Rate", () => {
    expect(chartCaptions([rec("2025-11-27"), rec("2026-11-27")], "USD/TRY", false, "en").range).toBeNull();
  });

  it("names the sources in view in first-appearance order and the latest Rate Date in view", () => {
    expect(chartCaptions([rec("2026-11-25"), rec("2026-11-26")], "USD/TRY", false, "en").source).toBe(
      "Source: TCMB EVDS. Latest rate: 26 Nov 2026.",
    );
    const mixed = [rec("2026-11-24"), rec("2026-11-25"), rec("2026-11-26", "ECB"), rec("2026-11-27", "ECB")];
    expect(chartCaptions(mixed, "GBP/TRY", false, "en").source).toBe("Source: TCMB EVDS and ECB. Latest rate: 27 Nov 2026.");
    expect(chartCaptions(mixed, "GBP/TRY", false, "tr").source).toBe("Kaynak: TCMB EVDS ve ECB. En son kur: 27 Kasım 2026.");
    const ecbFirst = [rec("2026-11-24", "ECB"), rec("2026-11-25")];
    expect(chartCaptions(ecbFirst, "GBP/TRY", false, "en").source).toBe("Source: ECB and TCMB EVDS. Latest rate: 25 Nov 2026.");
  });

  it("ECB-only (incl. derived) records read 'ECB'", () => {
    expect(chartCaptions([rec("2026-11-26", "ECB"), rec("2026-11-27", "ECB")], "GBP/TRY", false, "en").source).toBe(
      "Source: ECB. Latest rate: 27 Nov 2026.",
    );
  });

  it("throws for no records", () => {
    expect(() => chartCaptions([], "USD/TRY", false, "en")).toThrow(/no records/);
  });
});

describe("chartTicks and tickLabel", () => {
  it("years on 1 January, thinned to a round step", () => {
    expect(chartTicks("2021-11-27", "2026-11-27", "year", 10)).toEqual([
      "2022-01-01",
      "2023-01-01",
      "2024-01-01",
      "2025-01-01",
      "2026-01-01",
    ]);
    expect(chartTicks("2005-01-03", "2026-11-27", "year", 5)).toEqual([
      "2010-01-01",
      "2015-01-01",
      "2020-01-01",
      "2025-01-01",
    ]);
  });

  it("months on the 1st, every 3rd month when space is short", () => {
    expect(chartTicks("2025-11-27", "2026-11-27", "month", 12)).toHaveLength(12);
    expect(chartTicks("2025-11-27", "2026-11-27", "month", 4)).toEqual(["2026-01-01", "2026-04-01", "2026-07-01", "2026-10-01"]);
  });

  it("Mondays for a 1M window", () => {
    expect(chartTicks("2026-10-27", "2026-11-27", "day", 10)).toEqual([
      "2026-11-02",
      "2026-11-09",
      "2026-11-16",
      "2026-11-23",
    ]);
    expect(chartTicks("2026-10-27", "2026-11-27", "day", 2).length).toBeLessThanOrEqual(2);
  });

  it("falls back to the window's own ends when no candidate tick lies in it", () => {
    // One Rate (AZN All): its date.
    expect(chartTicks("2026-11-27", "2026-11-27", "year", 5)).toEqual(["2026-11-27"]);
    // Under a month of history on 1Y: start and end.
    expect(chartTicks("2026-11-10", "2026-11-27", "month", 5)).toEqual(["2026-11-10", "2026-11-27"]);
    expect(chartTicks("2026-11-10", "2026-11-27", "month", 1)).toEqual(["2026-11-10"]);
    // A Wednesday-to-Friday 1M window holds no Monday.
    expect(chartTicks("2026-11-25", "2026-11-27", "day", 5)).toEqual(["2026-11-25", "2026-11-27"]);
  });

  it("labels through format.ts", () => {
    expect(tickLabel("2026-11-02", "day", "en")).toBe("2 Nov");
    expect(tickLabel("2026-11-02", "day", "tr")).toBe("2 Kas");
    expect(tickLabel("2026-11-01", "month", "en")).toBe("Nov 2026");
    expect(tickLabel("2026-01-01", "year", "tr")).toBe("2026");
  });
});

describe("isoToUtcDate", () => {
  it("is UTC midnight of the ISO date, whatever the time zone", () => {
    expect(isoToUtcDate("2005-01-03").toISOString()).toBe("2005-01-03T00:00:00.000Z");
    expect(utcDateToIso(isoToUtcDate("2026-11-27"))).toBe("2026-11-27");
  });
});

describe("centredWindow (Story 2.6)", () => {
  const daily = (from: string, to: string) => {
    const out: { date: string }[] = [];
    for (let d = from; d <= to; d = minusDays(d, -1)) out.push({ date: d });
    return out;
  };
  const records = daily("2023-01-01", "2023-12-31");

  it("keeps the records within 90 calendar days either side of the centre, inclusive", () => {
    expect(CENTRED_WINDOW_DAYS).toBe(90);
    const w = centredWindow(records, "2023-06-22");
    expect(w.start).toBe("2023-03-24");
    expect(w.end).toBe("2023-09-20");
    expect(w.records[0]!.date).toBe("2023-03-24");
    expect(w.records.at(-1)!.date).toBe("2023-09-20");
    expect(w.records).toHaveLength(181);
    expect(w.startsAtEarliest).toBe(false);
    expect(w.clamped).toBe(false);
  });

  it("clamps to the earliest and latest records", () => {
    const early = centredWindow(records, "2023-01-10");
    expect(early.start).toBe("2023-01-01");
    expect(early.startsAtEarliest).toBe(true);
    expect(early.end).toBe("2023-04-10");
    expect(early.clamped).toBe(true);
    const late = centredWindow(records, "2023-12-01");
    expect(late.end).toBe("2023-12-31");
    expect(late.records.at(-1)!.date).toBe("2023-12-31");
    expect(late.startsAtEarliest).toBe(false);
    expect(late.clamped).toBe(true);
  });

  it("hasCentredRecords: true only with a record within the window", () => {
    expect(hasCentredRecords(records, "2023-06-22")).toBe(true);
    expect(hasCentredRecords(records, "2024-03-30")).toBe(true);
    expect(hasCentredRecords(records, "2024-03-31")).toBe(false);
    expect(hasCentredRecords([], "2023-06-22")).toBe(false);
  });

  it("works on sparse data and a custom width", () => {
    const sparse = [{ date: "2023-06-01" }, { date: "2023-06-20" }, { date: "2023-06-23" }, { date: "2023-08-01" }];
    expect(centredWindow(sparse, "2023-06-22", 2).records.map((r) => r.date)).toEqual(["2023-06-20", "2023-06-23"]);
  });

  it("throws for no records or an empty window", () => {
    expect(() => centredWindow([], "2023-06-22")).toThrow(/no records/);
    expect(() => centredWindow([{ date: "2020-01-01" }], "2023-06-22")).toThrow(/no record within 90 days/);
  });
});
