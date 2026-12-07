import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildNow, dataDir, dataFiles, loadSiteData, parseDataFile } from "../../src/lib/data/load";
import { historyStartErrors, publishDataFiles } from "../../scripts/publish-data";

const usd = (date: string, value: number) =>
  ({ pair: "USD/TRY", date, value, source: "TCMB_EVDS", method: "direct" }) as const;
const LATEST = { "USD/TRY": { latest: usd("2026-11-27", 34.714), previous: usd("2026-11-26", 34) } };
const META = { generatedAt: "2026-11-27T13:40:00Z", pairs: { "USD/TRY": { TCMB_EVDS: "2026-11-27" } } };

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ll-data-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function put(rel: string, value: unknown): void {
  const file = join(dir, ...rel.split("/"));
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, typeof value === "string" ? value : JSON.stringify(value));
}

describe("buildNow", () => {
  it("is LL_BUILD_NOW when set, else the current time; rejects a non-date", () => {
    const saved = process.env.LL_BUILD_NOW;
    try {
      delete process.env.LL_BUILD_NOW;
      const before = Date.now();
      expect(buildNow().getTime()).toBeGreaterThanOrEqual(before);
      process.env.LL_BUILD_NOW = "2026-11-30T09:00:00+03:00";
      expect(buildNow().toISOString()).toBe("2026-11-30T06:00:00.000Z");
      process.env.LL_BUILD_NOW = "soon";
      expect(() => buildNow()).toThrow(/LL_BUILD_NOW/);
    } finally {
      if (saved === undefined) delete process.env.LL_BUILD_NOW;
      else process.env.LL_BUILD_NOW = saved;
    }
  });
});

describe("loadSiteData", () => {
  it("gives no data for an empty or missing directory", () => {
    expect(loadSiteData(dir)).toEqual({ latest: {}, meta: null, calendars: null });
    expect(loadSiteData(join(dir, "nope"))).toEqual({ latest: {}, meta: null, calendars: null });
  });

  it("reads valid latest.json and meta.json", () => {
    put("latest.json", LATEST);
    put("meta.json", META);
    expect(loadSiteData(dir)).toEqual({ latest: LATEST, meta: META, calendars: null });
  });

  it("reads both holiday calendars; null when either is missing", () => {
    const tcmb = [{ source: "TCMB_EVDS", year: 2026, holidays: ["2026-10-29"] }];
    const target = [{ source: "ECB", year: 2026, holidays: ["2026-12-25"] }];
    put("calendar/tcmb.json", tcmb);
    expect(loadSiteData(dir).calendars).toBeNull();
    put("calendar/target.json", target);
    expect(loadSiteData(dir).calendars).toEqual({ TCMB_EVDS: tcmb, ECB: target });
  });

  it("throws naming a calendar that fails its schema", () => {
    put("calendar/tcmb.json", [{ source: "TCMB_EVDS", year: 2026, holidays: ["2025-01-01"] }]);
    put("calendar/target.json", []);
    expect(() => loadSiteData(dir)).toThrow(/tcmb\.json: does not match its schema/);
  });

  it("the real data/ has both calendars", () => {
    expect(loadSiteData("data").calendars).not.toBeNull();
  });

  it("missing meta.json alone is null", () => {
    put("latest.json", LATEST);
    expect(loadSiteData(dir).meta).toBeNull();
  });

  it("throws naming latest.json when it is not JSON", () => {
    put("latest.json", "{ nope");
    expect(() => loadSiteData(dir)).toThrow(/latest\.json: not valid JSON/);
  });

  it("throws naming latest.json when it fails the schema", () => {
    put("latest.json", { "USD/TRY": { latest: { ...usd("2026-11-27", -1) }, previous: null } });
    expect(() => loadSiteData(dir)).toThrow(/latest\.json: does not match its schema/);
  });

  it("throws naming meta.json when it fails the schema", () => {
    put("latest.json", LATEST);
    put("meta.json", { pairs: {} });
    expect(() => loadSiteData(dir)).toThrow(/meta\.json: does not match its schema/);
  });

  it("defaults to LL_DATA_DIR, else data", () => {
    const saved = process.env.LL_DATA_DIR;
    try {
      delete process.env.LL_DATA_DIR;
      expect(dataDir()).toBe("data");
      process.env.LL_DATA_DIR = "";
      expect(dataDir()).toBe("data");
      process.env.LL_DATA_DIR = dir;
      expect(dataDir()).toBe(dir);
      put("latest.json", LATEST);
      expect(loadSiteData().latest).toEqual(LATEST);
    } finally {
      if (saved === undefined) delete process.env.LL_DATA_DIR;
      else process.env.LL_DATA_DIR = saved;
    }
  });
});

describe("dataFiles", () => {
  it("lists every .json file with its subpath, skipping hidden entries and other files", () => {
    put("latest.json", LATEST);
    put("rates/USD.json", [usd("2026-11-27", 34.714)]);
    put("calendar/tcmb.json", []);
    put("calendar/README.md", "# x");
    put(".staging-1/latest.json", LATEST);
    expect(dataFiles(dir)).toEqual(["calendar/tcmb.json", "latest.json", "rates/USD.json"]);
  });

  it("is empty for a missing directory", () => {
    expect(dataFiles(join(dir, "nope"))).toEqual([]);
  });
});

describe("parseDataFile", () => {
  it("validates each kind of file with its schema", () => {
    expect(parseDataFile("rates/USD.json", JSON.stringify([usd("2026-11-27", 34.7)]))).toHaveLength(1);
    expect(parseDataFile("calendar/tcmb.json", JSON.stringify([{ source: "TCMB_EVDS", year: 2026, holidays: [] }]))).toHaveLength(1);
    expect(() => parseDataFile("rates/USD.json", "[]")).toThrow(/rates\/USD\.json: does not match/);
    expect(() => parseDataFile("calendar/tcmb.json", '[{"source":"X"}]')).toThrow(/calendar\/tcmb\.json/);
  });

  it("validates derived/large-moves.json with LargeMovesFile (Story 2.5)", () => {
    const moves = [{ pair: "USD/TRY", date: "2026-11-27", pctChange: 2.3456 }];
    expect(parseDataFile("derived/large-moves.json", JSON.stringify(moves))).toEqual(moves);
    expect(parseDataFile("derived/large-moves.json", "[]")).toEqual([]);
    expect(() => parseDataFile("derived/large-moves.json", '[{"pair":"USD/TRY"}]')).toThrow(/derived\/large-moves\.json: does not match/);
    expect(() => parseDataFile("derived/other.json", "[]")).toThrow(/not a known data file/);
  });

  it("validates calendar/events.json with UpcomingCalendarFile, not CalendarFile (Story 4.1)", () => {
    const entry = { id: "cpi-release-2026-12-03", type: "cpi-release", date: "2026-12-03", officialUrl: "https://www.tuik.gov.tr/Kurumsal/Veri_Takvimi" };
    expect(parseDataFile("calendar/events.json", JSON.stringify([entry]))).toEqual([entry]);
    expect(parseDataFile("calendar/events.json", "[]")).toEqual([]);
    // A holiday-calendar entry is not an Upcoming Event.
    expect(() => parseDataFile("calendar/events.json", JSON.stringify([{ source: "TCMB_EVDS", year: 2026, holidays: [] }]))).toThrow(
      /calendar\/events\.json: does not match its schema/,
    );
  });

  it("names the file and the bad entry when calendar/events.json is invalid (Story 4.1)", () => {
    const ok = { id: "cpi-release-2026-12-03", type: "cpi-release", date: "2026-12-03", officialUrl: "https://www.tuik.gov.tr/" };
    const bad = { ...ok, id: "cpi-release-2026-12-04" };
    expect(() => parseDataFile("calendar/events.json", JSON.stringify([ok, bad]), "data/calendar/events.json")).toThrow(
      /data\/calendar\/events\.json: does not match its schema[\s\S]*entry 1 \(cpi-release-2026-12-04\)/,
    );
  });

  it("rejects a rates file whose pair does not match its name", () => {
    expect(() => parseDataFile("rates/EUR.json", JSON.stringify([usd("2026-11-27", 34.7)]))).toThrow(
      /rates\/EUR\.json: holds USD\/TRY/,
    );
  });

  it("validates derived/outlook-{code}.json with OutlookFile and checks the pair against the name (Story 5.3)", () => {
    const outlook = {
      pair: "BASKET/TRY",
      asOf: "2026-11-27",
      noChange: 45.1,
      horizons: [
        {
          days: 5,
          endDate: "2026-12-04",
          calendarIncomplete: false,
          lower: null,
          upper: null,
          window: "standard",
          windowDays: 1260,
          sampleSize: 4,
          hitRate: [{ period: "2018", start: "2018-01-01", end: "2018-12-31", tested: 0, hits: 0, hitRate: null, separate: 0, passed: false }],
          retry: null,
          status: "held",
        },
      ],
    };
    expect(parseDataFile("derived/outlook-basket.json", JSON.stringify(outlook))).toEqual(outlook);
    expect(() => parseDataFile("derived/outlook-usd.json", JSON.stringify(outlook))).toThrow(
      /derived\/outlook-usd\.json: holds BASKET\/TRY but its name says USD\/TRY/,
    );
    expect(() => parseDataFile("derived/outlook-basket.json", JSON.stringify({ ...outlook, horizons: [] }))).toThrow(
      /derived\/outlook-basket\.json: does not match its schema/,
    );
    expect(() => parseDataFile("derived/outlook-USD.json", JSON.stringify(outlook))).toThrow(/not a known data file/);
  });

  it("rejects a file with no schema", () => {
    expect(() => parseDataFile("other.json", "{}")).toThrow(/other\.json: not a known data file/);
  });
});

describe("publishDataFiles", () => {
  const out = () => join(dir, "..", `${dir.split(/[\\/]/).at(-1)}-out`);
  afterEach(() => {
    rmSync(out(), { recursive: true, force: true });
  });

  it("copies every data file with its subpath, bytes unchanged", () => {
    put("latest.json", LATEST);
    put("rates/USD.json", [usd("2005-01-03", 1.35), usd("2026-11-27", 34.714)]);
    put("calendar/tcmb.json", []);
    expect(publishDataFiles(dir, out())).toEqual(["calendar/tcmb.json", "latest.json", "rates/USD.json"]);
    expect(readFileSync(join(out(), "rates", "USD.json"), "utf8")).toBe(readFileSync(join(dir, "rates", "USD.json"), "utf8"));
    expect(existsSync(join(out(), "calendar", "tcmb.json"))).toBe(true);
  });

  it("copies calendar/events.json to the same subpath, bytes unchanged (Story 4.1)", () => {
    const events = readFileSync(fileURLToPath(new URL("../../data/calendar/events.json", import.meta.url)), "utf8");
    put("calendar/events.json", events);
    expect(publishDataFiles(dir, out())).toEqual(["calendar/events.json"]);
    expect(readFileSync(join(out(), "calendar", "events.json"), "utf8")).toBe(events);
  });

  it("throws naming an invalid calendar/events.json and its entry, and writes nothing (Story 4.1)", () => {
    put("calendar/events.json", [{ id: "election-2026-12-10", type: "election", date: "2026-12-10", officialUrl: "https://www.tcmb.gov.tr/" }]);
    expect(() => publishDataFiles(dir, out())).toThrow(/events\.json: does not match[\s\S]*entry 0 \(election-2026-12-10\)/);
    expect(existsSync(out()) ? readdirSync(out()) : []).toEqual([]);
  });

  it("copies derived/large-moves.json to the same subpath", () => {
    put("derived/large-moves.json", [{ pair: "USD/TRY", date: "2026-11-27", pctChange: -3.5 }]);
    expect(publishDataFiles(dir, out())).toEqual(["derived/large-moves.json"]);
    expect(readFileSync(join(out(), "derived", "large-moves.json"), "utf8")).toBe(
      readFileSync(join(dir, "derived", "large-moves.json"), "utf8"),
    );
  });

  it("throws naming an invalid rates/USD.json and writes nothing", () => {
    put("latest.json", LATEST);
    put("rates/USD.json", "[]");
    expect(() => publishDataFiles(dir, out())).toThrow(/rates[\\/]USD\.json: does not match/);
    expect(existsSync(out()) ? readdirSync(out()) : []).toEqual([]);
  });

  it("publishes the fixture build's Learn chart series, bytes unchanged (Story 6.4)", () => {
    const src = fileURLToPath(new URL("../fixtures/site-data/series/", import.meta.url));
    for (const name of ["cpi-yoy.json", "policy-rate.json"]) put(`series/${name}`, readFileSync(join(src, name), "utf8"));
    expect(publishDataFiles(dir, out())).toEqual(["series/cpi-yoy.json", "series/policy-rate.json"]);
    for (const name of ["cpi-yoy.json", "policy-rate.json"]) {
      expect(readFileSync(join(out(), "series", name), "utf8")).toBe(readFileSync(join(src, name), "utf8"));
    }
  });

  it("throws naming an unknown json file and writes nothing", () => {
    put("latest.json", LATEST);
    put("extra.json", {});
    expect(() => publishDataFiles(dir, out())).toThrow(/extra\.json: not a known data file/);
    expect(existsSync(out()) ? readdirSync(out()) : []).toEqual([]);
  });
});

describe("the 2005 history check (Story 2.1)", () => {
  const out = () => join(dir, "..", `${dir.split(/[\\/]/).at(-1)}-out`);
  afterEach(() => {
    rmSync(out(), { recursive: true, force: true });
  });
  const eur = (date: string) => ({ pair: "EUR/TRY", date, value: 1.8, source: "TCMB_EVDS", method: "direct" }) as const;

  it("passes USD/EUR/GBP history that starts by 2005-01-03 with nothing before 2005-01-01", () => {
    put("rates/USD.json", [usd("2005-01-03", 1.35), usd("2026-11-27", 34.714)]);
    put("rates/EUR.json", [eur("2005-01-01"), eur("2026-11-27")]);
    expect(publishDataFiles(dir, out())).toEqual(["rates/EUR.json", "rates/USD.json"]);
  });

  it("fails a late start, naming the file and the date, and writes nothing", () => {
    put("rates/USD.json", [usd("2005-02-01", 1.35), usd("2026-11-27", 34.714)]);
    expect(() => publishDataFiles(dir, out())).toThrow(/rates\/USD\.json: history starts 2005-02-01, after 2005-01-03/);
    expect(existsSync(out()) ? readdirSync(out()) : []).toEqual([]);
  });

  it("fails any record before 2005-01-01 (old lira), naming the file and the date", () => {
    put("rates/EUR.json", [eur("2004-12-31"), eur("2005-01-03")]);
    expect(() => publishDataFiles(dir, out())).toThrow(/rates\/EUR\.json: record dated 2004-12-31 is before 2005-01-01/);
  });

  it("does not check absent files or other pairs", () => {
    put("rates/JOD.json", [
      { pair: "JOD/TRY", date: "2023-06-01", value: 47, source: "TCMB_EVDS", method: "derived", inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"] },
    ]);
    put("calendar/tcmb.json", []);
    expect(publishDataFiles(dir, out())).toEqual(["calendar/tcmb.json", "rates/JOD.json"]);
    expect(historyStartErrors(new Map())).toEqual([]);
  });

  it("historyStartErrors reports every problem of every file", () => {
    const files = new Map([
      ["rates/USD.json", [usd("2004-06-01", 1), usd("2005-01-04", 1.35)]],
      ["rates/GBP.json", [{ pair: "GBP/TRY", date: "2006-01-02", value: 2.6, source: "TCMB_EVDS", method: "direct" } as const]],
    ]);
    expect(historyStartErrors(files)).toEqual([
      "rates/USD.json: record dated 2004-06-01 is before 2005-01-01; old-lira (TRL) values must never reach a chart",
      "rates/GBP.json: history starts 2006-01-02, after 2005-01-03; USD, EUR and GBP must start by 2005-01-03",
    ]);
  });
});
