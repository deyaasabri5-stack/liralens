import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CalendarFile } from "../../src/lib/data/schemas";

const read = (name: string): unknown =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../data/calendar/${name}`, import.meta.url)), "utf8"));

describe.each([
  ["tcmb.json", "TCMB_EVDS"],
  ["target.json", "ECB"],
])("data/calendar/%s", (name, source) => {
  const parsed = CalendarFile.safeParse(read(name));

  it("parses with CalendarFile", () => {
    expect(parsed.error?.issues ?? []).toEqual([]);
  });

  it(`holds only ${source} entries, with contiguous years from 2026 that include 2027`, () => {
    const entries = parsed.data ?? [];
    expect(entries.every((e) => e.source === source)).toBe(true);
    const years = entries.map((e) => e.year).sort((a, b) => a - b);
    expect(years[0]).toBe(2026);
    expect(years).toContain(2027);
    years.forEach((y, i) => expect(y).toBe(2026 + i));
  });
});

describe("calendar contents", () => {
  const tcmb = CalendarFile.parse(read("tcmb.json"));
  const target = CalendarFile.parse(read("target.json"));
  const days = (file: CalendarFile, year: number) => file.find((e) => e.year === year)?.holidays ?? [];

  it("TARGET lists the six T2 closing days each year", () => {
    expect(days(target, 2026)).toEqual(["2026-01-01", "2026-04-03", "2026-04-06", "2026-05-01", "2026-12-25", "2026-12-26"]);
    expect(days(target, 2027)).toEqual(["2027-01-01", "2027-03-26", "2027-03-29", "2027-05-01", "2027-12-25", "2027-12-26"]);
  });

  it("TCMB lists the fixed Law 2429 holidays every year", () => {
    for (const year of [2026, 2027]) {
      for (const md of ["01-01", "04-23", "05-01", "05-19", "07-15", "08-30", "10-28", "10-29"]) {
        expect(days(tcmb, year)).toContain(`${year}-${md}`);
      }
    }
  });

  it("TCMB lists exactly the Law 2429 and Diyanet holidays, with the half-day eves (no TCMB bulletin on them)", () => {
    const tcmb2026 = [
      "2026-01-01",
      "2026-03-19", // Ramazan Bayramı eve
      "2026-03-20",
      "2026-03-21",
      "2026-03-22",
      "2026-04-23",
      "2026-05-01",
      "2026-05-19",
      "2026-05-26", // Kurban Bayramı eve
      "2026-05-27",
      "2026-05-28",
      "2026-05-29",
      "2026-05-30",
      "2026-07-15",
      "2026-08-30",
      "2026-10-28", // Republic Day eve
      "2026-10-29",
    ];
    const tcmb2027 = [
      "2027-01-01",
      "2027-03-08", // Ramazan Bayramı eve
      "2027-03-09",
      "2027-03-10",
      "2027-03-11",
      "2027-04-23",
      "2027-05-01",
      "2027-05-15", // Kurban Bayramı eve
      "2027-05-16",
      "2027-05-17",
      "2027-05-18",
      "2027-05-19", // also Youth and Sports Day
      "2027-07-15",
      "2027-08-30",
      "2027-10-28", // Republic Day eve
      "2027-10-29",
    ];
    expect(days(tcmb, 2026)).toHaveLength(17);
    expect(days(tcmb, 2026)).toEqual(tcmb2026);
    expect(days(tcmb, 2027)).toHaveLength(16);
    expect(days(tcmb, 2027)).toEqual(tcmb2027);
  });
});

describe("CalendarFile rejects bad fixtures", () => {
  const good = { source: "TCMB_EVDS", year: 2026, holidays: ["2026-01-01"] };

  it.each([
    ["a duplicate year", [good, { ...good, holidays: ["2026-04-23"] }]],
    ["an impossible date", [{ ...good, holidays: ["2026-02-30"] }]],
    ["a non-ISO date", [{ ...good, holidays: ["01.01.2026"] }]],
    ["a date in another year", [{ ...good, holidays: ["2027-01-01"] }]],
    ["unsorted dates", [{ ...good, holidays: ["2026-04-23", "2026-01-01"] }]],
    ["a duplicate date", [{ ...good, holidays: ["2026-01-01", "2026-01-01"] }]],
    ["an unknown source", [{ ...good, source: "BANK" }]],
    ["an extra field", [{ ...good, note: "x" }]],
  ])("fails on %s", (_label, fixture) => {
    expect(CalendarFile.safeParse(fixture).success).toBe(false);
  });
});
