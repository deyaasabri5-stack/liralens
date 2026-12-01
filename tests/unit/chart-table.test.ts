import { describe, expect, it } from "vitest";
import { chartTable, tableRows } from "../../src/components/charts/table";
import type { SourceId } from "../../src/lib/data/schemas";

const rec = (date: string, value = 1, source: SourceId = "TCMB_EVDS") => ({ date, value, source });
const dates = (rows: readonly { date: string }[]) => rows.map((r) => r.date);

describe("tableRows", () => {
  it("1M keeps every record, oldest first", () => {
    const records = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-09"].map((d) => rec(d));
    expect(dates(tableRows(records, "1M"))).toEqual(["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-09"]);
  });

  it("1Y keeps the last record of each ISO week (Mon–Sun): a Friday, then a Monday starts a new week", () => {
    // 2026-11-06 is a Friday, 2026-11-09 a Monday.
    const records = ["2026-11-02", "2026-11-04", "2026-11-06", "2026-11-09", "2026-11-10"].map((d) => rec(d));
    expect(dates(tableRows(records, "1Y"))).toEqual(["2026-11-06", "2026-11-10"]);
  });

  it("1Y: a Sunday belongs to the week that began the Monday before; a Saturday too", () => {
    // 2026-11-08 is a Sunday (week of Mon 2 Nov), 2026-11-14 a Saturday (week of Mon 9 Nov).
    const records = ["2026-11-05", "2026-11-08", "2026-11-09", "2026-11-14", "2026-11-16"].map((d) => rec(d));
    expect(dates(tableRows(records, "1Y"))).toEqual(["2026-11-08", "2026-11-14", "2026-11-16"]);
  });

  it("1Y: weeks with no records produce no row (an outage), and weeks cross year ends", () => {
    // 2025-12-29 (Mon) … 2026-01-02 (Fri) is one ISO week across the year end.
    const records = ["2025-12-24", "2025-12-29", "2026-01-02", "2026-01-23"].map((d) => rec(d));
    expect(dates(tableRows(records, "1Y"))).toEqual(["2025-12-24", "2026-01-02", "2026-01-23"]);
  });

  it("5Y and All keep the last record of each calendar month; months without records are skipped", () => {
    const records = ["2026-01-02", "2026-01-30", "2026-02-02", "2026-02-27", "2026-04-01", "2026-04-15"].map((d) => rec(d));
    for (const range of ["5Y", "All"] as const) {
      expect(dates(tableRows(records, range))).toEqual(["2026-01-30", "2026-02-27", "2026-04-15"]);
    }
  });

  it("the window's latest record is always the last row, even mid-period", () => {
    const records = ["2026-10-30", "2026-11-02", "2026-11-03", "2026-11-04"].map((d) => rec(d)); // ends on a Wednesday mid-month
    for (const range of ["1M", "1Y", "5Y", "All"] as const) expect(tableRows(records, range).at(-1)?.date).toBe("2026-11-04");
  });

  it("one record gives one row in every range", () => {
    for (const range of ["1M", "1Y", "5Y", "All"] as const) expect(dates(tableRows([rec("2026-11-27")], range))).toEqual(["2026-11-27"]);
  });
});

describe("chartTable", () => {
  it("caption, three column headers and rows with change vs the previous row (EN)", () => {
    const model = chartTable([rec("2026-11-25", 40), rec("2026-11-26", 41), rec("2026-11-27", 41)], "1M", "USD/TRY", "en");
    expect(model.caption).toBe("USD/TRY, past month: daily rates. Source: TCMB EVDS.");
    expect(model.headers).toEqual(["Date", "Rate (TRY)", "Change"]);
    expect(model.rows).toEqual([
      [{ text: "25 Nov 2026" }, { text: "40.0000" }, { text: "—", hiddenText: "no previous row" }],
      [{ text: "26 Nov 2026" }, { text: "41.0000" }, { text: "+2.5%" }],
      [{ text: "27 Nov 2026" }, { text: "41.0000" }, { text: "0.0%" }],
    ]);
  });

  it("TR caption and headers, weekly and monthly granularity", () => {
    const records = [rec("2026-11-02", 40), rec("2026-11-06", 39)];
    const weekly = chartTable(records, "1Y", "USD/TRY", "tr");
    expect(weekly.caption).toBe("USD/TRY, son bir yıl: her haftanın son kuru. Kaynak: TCMB EVDS.");
    expect(weekly.headers).toEqual(["Tarih", "Kur (TRY)", "Değişim"]);
    expect(weekly.rows).toEqual([[{ text: "6 Kasım 2026" }, { text: "39,0000" }, { text: "—", hiddenText: "önceki satır yok" }]]);
    expect(chartTable(records, "5Y", "USD/TRY", "tr").caption).toBe("USD/TRY, son 5 yıl: her ayın son kuru. Kaynak: TCMB EVDS.");
    expect(chartTable(records, "All", "USD/TRY", "en").caption).toBe("USD/TRY, all data: last rate of each month. Source: TCMB EVDS.");
    expect(chartTable(records, "1Y", "USD/TRY", "en").caption).toBe("USD/TRY, past year: last rate of each week. Source: TCMB EVDS.");
  });

  it("mixed sources: both named in the caption and a Source column", () => {
    const model = chartTable([rec("2026-11-25", 44), rec("2026-11-26", 44, "ECB"), rec("2026-11-27", 43, "ECB")], "1M", "GBP/TRY", "en");
    expect(model.caption).toBe("GBP/TRY, past month: daily rates. Source: TCMB EVDS and ECB.");
    expect(model.headers).toEqual(["Date", "Rate (TRY)", "Change", "Source"]);
    expect(model.rows.map((r) => r[3]?.text)).toEqual(["TCMB EVDS", "ECB", "ECB"]);
    expect(model.rows[2]?.[2]?.text).toBe("−2.3%");
    expect(chartTable([rec("2026-11-26", 44), rec("2026-11-27", 43, "ECB")], "1M", "GBP/TRY", "tr").headers.at(-1)).toBe("Kaynak");
  });

  it("names only the sources of the rows shown, after downsampling", () => {
    // The ECB day is not the last of its week, so it is not shown.
    const model = chartTable([rec("2026-11-02", 1, "ECB"), rec("2026-11-03", 1)], "1Y", "GBP/TRY", "en");
    expect(model.caption).toBe("GBP/TRY, past year: last rate of each week. Source: TCMB EVDS.");
    expect(model.headers).toHaveLength(3);
  });
});

describe("chartTable, centred (Story 2.6)", () => {
  it("the caption names the window around the centre", () => {
    const model = chartTable([rec("2023-06-21", 40), rec("2023-06-22", 41)], "1Y", "USD/TRY", "en", "2023-06-22");
    expect(model.caption).toBe("USD/TRY, 90 days either side of 22 Jun 2023: last rate of each week. Source: TCMB EVDS.");
  });

  it("a clamped window names its actual days", () => {
    const model = chartTable([rec("2026-11-26", 40), rec("2026-11-27", 41)], "1Y", "USD/TRY", "en", { start: "2026-09-01", end: "2026-11-27" });
    expect(model.caption).toBe("USD/TRY, between 1 Sept 2026 and 27 Nov 2026: last rate of each week. Source: TCMB EVDS.");
  });
});

describe("chartTable, Event column (Story 2.7)", () => {
  const records = [rec("2026-11-23", 40), rec("2026-11-24", 41), rec("2026-11-25", 42, "ECB"), rec("2026-11-26", 43, "ECB")];

  it("no Event in the window: no Event column", () => {
    const model = chartTable(records, "1M", "GBP/TRY", "en", undefined, { windowStart: "2026-10-26", windowEnd: "2026-11-26", events: [] });
    expect(model.headers).toEqual(["Date", "Rate (TRY)", "Change", "Source"]);
    expect(model.eventColumn).toBeNull();
    expect(chartTable(records, "1M", "GBP/TRY", "en").eventColumn).toBeNull();
  });

  it("lists each Event on the row it falls before, joined by '; ', last column (EN, TR)", () => {
    const events = [
      { rateDate: "2026-11-20", title: "A" },
      { rateDate: "2026-11-24", title: "B" },
      { rateDate: "2026-11-24", title: "C" },
    ];
    const model = chartTable(records, "1M", "GBP/TRY", "en", undefined, { windowStart: "2026-10-26", windowEnd: "2026-11-26", events });
    expect(model.headers).toEqual(["Date", "Rate (TRY)", "Change", "Source", "Event"]);
    expect(model.eventColumn).toBe(4);
    expect(model.rows.map((r) => r[4]?.text)).toEqual(["Event: A", "Event: B; Event: C", "", ""]);
    const tr = chartTable(records.slice(0, 2), "1M", "USD/TRY", "tr", undefined, { windowStart: "2026-10-26", windowEnd: "2026-11-26", events });
    expect(tr.headers).toEqual(["Tarih", "Kur (TRY)", "Değişim", "Olay"]);
    expect(tr.eventColumn).toBe(3);
    expect(tr.rows.map((r) => r[3]?.text)).toEqual(["Olay: A", "Olay: B; Olay: C"]);
  });
});
