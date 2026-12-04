// Story 4.1: data/calendar/events.json, its UpcomingCalendarFile schema and src/lib/calendars.ts.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import en from "../../src/i18n/en.json";
import tr from "../../src/i18n/tr.json";
import { CALENDARS, OFFICIAL_HOST, UPCOMING_EVENT_TYPES, calendarFor, isOfficialUrl } from "../../src/lib/calendars";
import { EVENT_TYPES } from "../../src/lib/content/event-types";
import { UpcomingCalendarFile, UpcomingEventEntry } from "../../src/lib/data/schemas";
import { parseDataFile } from "../../src/lib/data/load";

const EVENTS_FILE = fileURLToPath(new URL("../../data/calendar/events.json", import.meta.url));
const TCMB = CALENDARS["tcmb-decision"].calendarUrl;
const TUIK = CALENDARS["cpi-release"].calendarUrl;

const tcmb = (date: string) => ({ id: `tcmb-decision-${date}`, type: "tcmb-decision", date, officialUrl: TCMB });
const cpi = (date: string) => ({ id: `cpi-release-${date}`, type: "cpi-release", date, officialUrl: TUIK });

/** The issue messages of a failed parse (empty when it passes). */
const messages = (value: unknown): string[] => UpcomingCalendarFile.safeParse(value).error?.issues.map((i) => i.message) ?? [];

describe("data/calendar/events.json", () => {
  const raw = readFileSync(EVENTS_FILE, "utf8");

  it("parses with UpcomingCalendarFile", () => {
    expect(messages(JSON.parse(raw))).toEqual([]);
  });

  it("holds exactly the dates opened on the official calendars (D3)", () => {
    expect(UpcomingCalendarFile.parse(JSON.parse(raw)).map((e) => e.id)).toEqual([
      "cpi-release-2026-12-03",
      "tcmb-decision-2026-12-10",
      "tcmb-decision-2027-01-21",
      "tcmb-decision-2027-03-18",
      "tcmb-decision-2027-04-22",
      "tcmb-decision-2027-06-10",
    ]);
  });

  it("links every entry to the calendar page of its type (D6)", () => {
    for (const e of UpcomingCalendarFile.parse(JSON.parse(raw))) expect(e.officialUrl).toBe(calendarFor(e.type).calendarUrl);
  });

  it("is validated by parseDataFile as calendar/events.json", () => {
    expect(parseDataFile("calendar/events.json", raw)).toHaveLength(6);
  });
});

describe("UpcomingCalendarFile", () => {
  it("accepts the empty list, a valid list and same-day tcmb-decision before cpi-release", () => {
    expect(messages([])).toEqual([]);
    expect(messages([cpi("2026-12-03"), tcmb("2026-12-10")])).toEqual([]);
    expect(messages([tcmb("2027-01-05"), cpi("2027-01-05")])).toEqual([]);
  });

  it("keeps date a string", () => {
    expect(typeof UpcomingCalendarFile.parse([tcmb("2026-12-10")])[0]!.date).toBe("string");
  });

  it.each([
    ["a wrong type", [tcmb("2026-12-10"), { ...tcmb("2026-12-11"), id: "election-2026-12-11", type: "election" }], "entry 1 (election-2026-12-11)"],
    ["an impossible date", [{ ...tcmb("2026-02-30") }], "entry 0 (tcmb-decision-2026-02-30)"],
    ["a non-padded date", [{ ...tcmb("2026-12-10"), id: "tcmb-decision-2026-1-5", date: "2026-1-5" }], "entry 0 (tcmb-decision-2026-1-5)"],
    ["an id that does not match type and date", [{ ...tcmb("2026-12-10"), id: "tcmb-decision-2026-12-11" }], "entry 0 (tcmb-decision-2026-12-11)"],
    ["an http URL", [{ ...tcmb("2026-12-10"), officialUrl: "http://tcmb.gov.tr/takvim" }], "entry 0 (tcmb-decision-2026-12-10)"],
    ["a look-alike host", [{ ...tcmb("2026-12-10"), officialUrl: "https://tcmb.gov.tr.evil.com/" }], "entry 0 (tcmb-decision-2026-12-10)"],
    ["a prefixed host", [{ ...tcmb("2026-12-10"), officialUrl: "https://evil-tcmb.gov.tr/" }], "entry 0 (tcmb-decision-2026-12-10)"],
    ["a non-official host", [{ ...tcmb("2026-12-10"), officialUrl: "https://example.com" }], "entry 0 (tcmb-decision-2026-12-10)"],
    ["an extra field", [cpi("2026-12-03"), { ...tcmb("2026-12-10"), note: "…" }], "entry 1 (tcmb-decision-2026-12-10)"],
    ["a missing id", [{ type: "cpi-release", date: "2026-12-03", officialUrl: TUIK }], "entry 0 (no id)"],
  ])("fails on %s, naming the entry", (_label, fixture, entry) => {
    const found = messages(fixture);
    expect(found.length).toBeGreaterThan(0);
    for (const m of found) expect(m.startsWith(`${entry}: `)).toBe(true);
  });

  it("fails on an officialUrl on the other type's host, naming the entry", () => {
    expect(messages([{ ...cpi("2026-12-03"), officialUrl: TCMB }])).toEqual([
      "entry 0 (cpi-release-2026-12-03): a cpi-release officialUrl must be on tuik.gov.tr (or a subdomain)",
    ]);
    expect(messages([{ ...tcmb("2026-12-10"), officialUrl: TUIK }])).toEqual([
      "entry 0 (tcmb-decision-2026-12-10): a tcmb-decision officialUrl must be on tcmb.gov.tr (or a subdomain)",
    ]);
  });

  it("fails on a duplicate id, naming the second entry", () => {
    expect(messages([cpi("2026-12-03"), tcmb("2026-12-10"), tcmb("2026-12-10")])).toEqual(["entry 2 (tcmb-decision-2026-12-10): duplicate id"]);
  });

  it("fails on dates out of order, naming the later-listed entry", () => {
    const found = messages([tcmb("2026-12-10"), cpi("2026-12-03")]);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatch(/^entry 1 \(cpi-release-2026-12-03\): dates out of order/);
  });

  it("fails on a same-day cpi-release listed before tcmb-decision (D5)", () => {
    expect(messages([cpi("2027-01-05"), tcmb("2027-01-05")])[0]).toMatch(/^entry 1 \(tcmb-decision-2027-01-05\): dates out of order/);
  });

  it("fails on a non-array file", () => {
    expect(UpcomingCalendarFile.safeParse({}).success).toBe(false);
  });

  it("UpcomingEventEntry is strict", () => {
    expect(UpcomingEventEntry.safeParse({ ...tcmb("2026-12-10"), note: "x" }).success).toBe(false);
  });
});

describe("isOfficialUrl", () => {
  it.each([
    ["https://tcmb.gov.tr/", true],
    ["https://www.tcmb.gov.tr/x", true],
    ["https://evds2.tcmb.gov.tr/", true],
    ["https://www.tuik.gov.tr/Kurumsal/Veri_Takvimi", true],
    ["https://TUIK.GOV.TR/", true],
    ["http://tcmb.gov.tr/", false],
    ["https://tcmb.gov.tr.evil.com/", false],
    ["https://evil-tcmb.gov.tr/", false],
    ["https://gov.tr/", false],
    ["https://example.com/?u=https://tcmb.gov.tr", false],
    ["not a url", false],
    ["https://evil.com@tcmb.gov.tr/", false],
    ["https://user:pw@tcmb.gov.tr/", false],
    ["https://tcmb.gov.tr:8443/", false],
    ["https://evil.com@tcmb.gov.tr:8443/", false],
    [" https://tcmb.gov.tr/", false],
    ["https://tcmb.gov.tr/\n", false],
  ])("%s → %s", (url, ok) => {
    expect(isOfficialUrl(url)).toBe(ok);
  });

  it("limits to the given hosts", () => {
    expect(isOfficialUrl("https://www.tuik.gov.tr/", ["tcmb.gov.tr"])).toBe(false);
    expect(isOfficialUrl("https://www.tuik.gov.tr/", ["tuik.gov.tr"])).toBe(true);
  });
});

describe("src/lib/calendars.ts", () => {
  it("lists a subset of EVENT_TYPES, verbatim", () => {
    for (const type of UPCOMING_EVENT_TYPES) expect(EVENT_TYPES).toContain(type);
  });

  it("has an entry for every schema type, and no other", () => {
    expect(Object.keys(CALENDARS).sort()).toEqual([...UpcomingEventEntry.shape.type.options].sort());
    expect(Object.keys(CALENDARS).sort()).toEqual([...UPCOMING_EVENT_TYPES].sort());
  });

  it.each(UPCOMING_EVENT_TYPES)("%s: official calendar URL, label keys in en and tr, past effects on the same type", (type) => {
    const facts = calendarFor(type);
    expect(facts).toBe(CALENDARS[type]);
    expect(isOfficialUrl(facts.calendarUrl, [OFFICIAL_HOST[type]])).toBe(true);
    expect(facts.pastEffectsType).toBe(type);
    for (const key of [facts.sourceLabelKey, facts.pastEffectsLabelKey]) {
      expect(en[key]).toBeTruthy();
      expect(tr[key]).toBeTruthy();
    }
  });

  it("Story 4.6: the source name in the Home card is the same short name in en and tr", () => {
    expect(en[CALENDARS["tcmb-decision"].sourceNameKey]).toBe("TCMB");
    expect(tr[CALENDARS["tcmb-decision"].sourceNameKey]).toBe("TCMB");
    expect(en[CALENDARS["cpi-release"].sourceNameKey]).toBe("TÜİK");
    expect(tr[CALENDARS["cpi-release"].sourceNameKey]).toBe("TÜİK");
  });

  it.each(UPCOMING_EVENT_TYPES)("%s: Story 4.5 highlight keys in en and tr, distinct, count key with {n}", (type) => {
    const facts = calendarFor(type);
    const keys = [facts.highlightStatusKey, facts.highlightNoneKey, facts.highlightCountOneKey, facts.highlightCountKey];
    expect(new Set(keys).size).toBe(4);
    for (const key of keys) {
      expect(en[key]).toBeTruthy();
      expect(tr[key]).toBeTruthy();
    }
    expect(en[facts.highlightCountKey]).toContain("{n}");
    expect(tr[facts.highlightCountKey]).toContain("{n}");
    expect(en[facts.highlightCountOneKey]).not.toContain("{n}");
  });

  it("Story 4.5: the EN highlight wording", () => {
    const tcmb = CALENDARS["tcmb-decision"];
    const cpi = CALENDARS["cpi-release"];
    expect(en[tcmb.highlightStatusKey]).toBe("Showing past TCMB rate decisions.");
    expect(en[cpi.highlightStatusKey]).toBe("Showing past inflation releases.");
    expect(en[tcmb.highlightNoneKey]).toBe("No past TCMB rate decisions are marked on this chart yet.");
    expect(en[cpi.highlightNoneKey]).toBe("No past inflation releases are marked on this chart yet.");
    expect(en[tcmb.highlightCountOneKey]).toBe("1 TCMB rate decision is marked.");
    expect(en[tcmb.highlightCountKey]).toBe("{n} TCMB rate decisions are marked.");
    expect(en[cpi.highlightCountOneKey]).toBe("1 inflation release is marked.");
    expect(en[cpi.highlightCountKey]).toBe("{n} inflation releases are marked.");
    expect(en["Chart.showAllEvents"]).toBe("Show all events");
  });
});
