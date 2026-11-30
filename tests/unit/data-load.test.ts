import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dataDir, dataFiles, loadSiteData, parseDataFile } from "../../src/lib/data/load";
import { publishDataFiles } from "../../scripts/publish-data";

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

describe("loadSiteData", () => {
  it("gives no data for an empty or missing directory", () => {
    expect(loadSiteData(dir)).toEqual({ latest: {}, meta: null });
    expect(loadSiteData(join(dir, "nope"))).toEqual({ latest: {}, meta: null });
  });

  it("reads valid latest.json and meta.json", () => {
    put("latest.json", LATEST);
    put("meta.json", META);
    expect(loadSiteData(dir)).toEqual({ latest: LATEST, meta: META });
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

  it("rejects a rates file whose pair does not match its name", () => {
    expect(() => parseDataFile("rates/EUR.json", JSON.stringify([usd("2026-11-27", 34.7)]))).toThrow(
      /rates\/EUR\.json: holds USD\/TRY/,
    );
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
    put("rates/USD.json", [usd("2026-11-27", 34.714)]);
    put("calendar/tcmb.json", []);
    expect(publishDataFiles(dir, out())).toEqual(["calendar/tcmb.json", "latest.json", "rates/USD.json"]);
    expect(readFileSync(join(out(), "rates", "USD.json"), "utf8")).toBe(readFileSync(join(dir, "rates", "USD.json"), "utf8"));
    expect(existsSync(join(out(), "calendar", "tcmb.json"))).toBe(true);
  });

  it("throws naming an invalid rates/USD.json and writes nothing", () => {
    put("latest.json", LATEST);
    put("rates/USD.json", "[]");
    expect(() => publishDataFiles(dir, out())).toThrow(/rates[\\/]USD\.json: does not match/);
    expect(existsSync(out()) ? readdirSync(out()) : []).toEqual([]);
  });

  it("throws naming an unknown json file and writes nothing", () => {
    put("latest.json", LATEST);
    put("extra.json", {});
    expect(() => publishDataFiles(dir, out())).toThrow(/extra\.json: not a known data file/);
    expect(existsSync(out()) ? readdirSync(out()) : []).toEqual([]);
  });
});
