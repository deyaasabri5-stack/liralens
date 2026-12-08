import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CPI_YOY, FIRST_DATE, OFFICIAL_SERIES_CONFIGS, POLICY_RATE, type OfficialSeriesConfig } from "../../pipeline/config";
import { dateChunks } from "../../pipeline/evds";
import { fetchOfficialSeries, normaliseEvdsDate, officialSeriesStart, officialSeriesUrl } from "../../pipeline/fetch-series";
import { runPipeline, type PipelineDeps } from "../../pipeline/run";
import { parseDataFile } from "../../src/lib/data/load";
import { SeriesFile } from "../../src/lib/data/schemas";
import { dataDirWithCalendars, fixtureFetch, snapshot } from "./pipeline-helpers";

// Story 6.4: the official-series fetcher and pipeline step 7c (CPI inflation, policy rate). Every
// rate series verified (as in pipeline-run.test.ts); the configs are injected through
// PipelineDeps.officialSeries. The fixtures TP_TEST_CPI.json and TP_TEST_POLICY.json are SYNTHETIC.
vi.mock("../../src/lib/currencies.ts", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../../src/lib/currencies.ts")>();
  return {
    ...orig,
    assertVerifiedSeries: (code: string) => {
      const series = orig.byCode(code)?.evdsSeries;
      if (!series) throw new Error(`${code} has no EVDS series`);
      return { ...series, verified: true };
    },
  };
});

const KEY = "TESTKEY123";
const ENV = { EVDS_KEY: KEY };
/** Fri 2026-11-27 18:00 Istanbul: no missed EVDS days, no ECB request. */
const NOW = "2026-11-27T15:00:00.000Z";
const TODAY = "2026-11-27";

/** The enabled configs, with the fixtures' clearly fake series codes. */
const CPI: OfficialSeriesConfig = { id: "cpi-yoy", code: "TP.TEST.CPI", verified: true, frequency: "monthly", earliestDate: null, formula: null, unit: "percent" };
const POLICY: OfficialSeriesConfig = { id: "policy-rate", code: "TP.TEST.POLICY", verified: true, frequency: null, earliestDate: null, formula: null, unit: "percent" };
const BOTH = [CPI, POLICY] as const;

const FILE = { "cpi-yoy": "series/cpi-yoy.json", "policy-rate": "series/policy-rate.json" } as const;
const FIELD = { "cpi-yoy": "TP_TEST_CPI", "policy-rate": "TP_TEST_POLICY" } as const;

let logs: string[];
let errors: string[];
beforeEach(() => {
  logs = [];
  errors = [];
});

function deps(dataDir: string, f: typeof fetch, officialSeries?: readonly OfficialSeriesConfig[]): PipelineDeps {
  return { fetch: f, now: () => new Date(NOW), dataDir, log: (s) => logs.push(s), error: (s) => errors.push(s), markerAlertsFrom: null, officialSeries };
}

type Body = { items: Record<string, unknown>[] };

/** A fetch that answers one test series with `answer` (a Response or a thrown error) and serves the rest from fixtures; every call is recorded. */
function failingFetch(code: string, answer: () => Response) {
  const f = fixtureFetch();
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    if (!String(input).includes(`series=${code}&`)) return f.fetch(input, init);
    f.calls.push({ url: String(input), headers: (init?.headers ?? {}) as Record<string, string> });
    return answer();
  }) as typeof fetch;
  return { fetch: fn, calls: f.calls };
}

const read = (dir: string, rel: string) => readFileSync(join(dir, ...rel.split("/")), "utf8");
const readSeries = (dir: string, rel: string) => SeriesFile.parse(parseDataFile(rel, read(dir, rel)));

/** Stored (last good) series files: synthetic. */
const STORED = {
  "cpi-yoy": `${JSON.stringify([{ series: "cpi-yoy", date: "2026-08-01", value: 33.3, unit: "percent", source: "TUIK_EVDS", sourceLabel: "TÜİK via TCMB EVDS" }], null, 2)}\n`,
  "policy-rate": `${JSON.stringify([{ series: "policy-rate", date: "2026-09-11", value: 40.5, unit: "percent", source: "TCMB_EVDS", sourceLabel: "TCMB EVDS" }], null, 2)}\n`,
} as const;
const withStored = () => {
  const dir = dataDirWithCalendars();
  mkdirSync(join(dir, "series"));
  for (const id of ["cpi-yoy", "policy-rate"] as const) writeFileSync(join(dir, FILE[id]), STORED[id]);
  return dir;
};

describe("CPI_YOY and POLICY_RATE (shipped config)", () => {
  it("are confirmed by the live EVDS query of 2026-12-08; step 7c runs CPI then the policy rate", () => {
    expect(CPI_YOY).toEqual({ id: "cpi-yoy", code: "TP.TUKFIY2025.GENEL", verified: true, frequency: "monthly", earliestDate: "2006-01-01", formula: 3, unit: "percent" });
    expect(POLICY_RATE).toEqual({
      id: "policy-rate",
      code: "TP.PY.P02.1H",
      verified: true,
      frequency: null,
      earliestDate: "2018-09-14",
      formula: null,
      unit: "percent",
      changesOnly: true,
    });
    expect(OFFICIAL_SERIES_CONFIGS).toEqual([CPI_YOY, POLICY_RATE]);
  });
});

describe("normaliseEvdsDate", () => {
  it("turns monthly YYYY-M(M) into the first of the month and keeps DD-MM-YYYY already parsed", () => {
    expect(normaliseEvdsDate("2005-1", null)).toBe("2005-01-01");
    expect(normaliseEvdsDate("2026-10", null)).toBe("2026-10-01");
    expect(normaliseEvdsDate("23-10-2026", "2026-10-23")).toBe("2026-10-23");
  });

  it("keeps an unparsable date as received, so validation reports it", () => {
    expect(normaliseEvdsDate("2026-13", null)).toBe("2026-13");
    expect(normaliseEvdsDate("Oct 2026", null)).toBe("Oct 2026");
    expect(normaliseEvdsDate(undefined, null)).toBe("undefined");
  });
});

describe("officialSeriesUrl", () => {
  it("asks from FIRST_DATE (or a later earliestDate) with the optional frequency and formulas parameters", () => {
    expect(officialSeriesUrl({ ...CPI, code: "TP.TEST.CPI" }, TODAY)).toMatch(/series=TP\.TEST\.CPI&startDate=01-01-2005&endDate=27-11-2026&type=json&frequency=5$/);
    expect(officialSeriesUrl({ ...POLICY, code: "TP.TEST.POLICY" }, TODAY)).toMatch(/series=TP\.TEST\.POLICY&startDate=01-01-2005&endDate=27-11-2026&type=json$/);
    expect(officialSeriesUrl({ ...POLICY, code: "X", frequency: "daily", earliestDate: "2010-06-01", formula: 3 }, TODAY)).toMatch(/startDate=01-06-2010.*&frequency=1&formulas=3$/);
    expect(officialSeriesUrl({ ...POLICY, code: "X", earliestDate: "2001-01-01" }, TODAY)).toContain("startDate=01-01-2005");
  });
});

describe("fetchOfficialSeries", () => {
  const at = (config: OfficialSeriesConfig, f: typeof fetch) => fetchOfficialSeries(config, { fetch: f, key: KEY, today: TODAY });

  it("refuses to fetch an unconfirmed series", async () => {
    const f = fixtureFetch();
    for (const config of [{ ...CPI_YOY, verified: false }, { ...POLICY_RATE, code: null }, { ...CPI, verified: false }, { ...POLICY, code: null }]) {
      await expect(at(config, f.fetch)).rejects.toThrow(/not confirmed/);
    }
    expect(f.calls).toHaveLength(0);
  });

  it("CPI: monthly dates normalised, the 2004 row dropped, nulls skipped (key only in the header)", async () => {
    const f = fixtureFetch();
    const result = await at(CPI, f.fetch);
    const label = "TÜİK via TCMB EVDS";
    expect(result).toEqual({
      status: "ok",
      observations: [
        { series: "cpi-yoy", date: "2005-01-01", value: 9.24, unit: "percent", source: "TUIK_EVDS", sourceLabel: label },
        { series: "cpi-yoy", date: "2026-10-01", value: 32.87, unit: "percent", source: "TUIK_EVDS", sourceLabel: label },
        { series: "cpi-yoy", date: "2026-11-01", value: 31.1, unit: "percent", source: "TUIK_EVDS", sourceLabel: label },
      ],
    });
    expect(f.calls[0]!.url).not.toContain(KEY);
    expect(f.calls[0]!.headers).toEqual({ key: KEY });
    if (result.status === "ok") expect(SeriesFile.safeParse(result.observations).success).toBe(true);
  });

  it("policy rate: DD-MM-YYYY dates, the 2004 row dropped, nulls skipped", async () => {
    const f = fixtureFetch();
    const result = await at(POLICY, f.fetch);
    expect(result.status === "ok" && result.observations.map((o) => [o.date, o.value, o.source, o.sourceLabel])).toEqual([
      ["2005-01-03", 18, "TCMB_EVDS", "TCMB EVDS"],
      ["2026-10-23", 39.5, "TCMB_EVDS", "TCMB EVDS"],
      ["2026-11-20", 38, "TCMB_EVDS", "TCMB EVDS"],
    ]);
    expect(f.calls[0]!.headers).toEqual({ key: KEY });
  });

  it("reads the {CODE}-{formula} field when a formula is set", async () => {
    const f = fixtureFetch(() => ({ items: [{ Tarih: "2026-10", "TP_TEST_CPI-3": "32.87" }] }));
    const result = await at({ ...CPI, formula: 3 }, f.fetch);
    expect(result).toMatchObject({ status: "ok", observations: [{ date: "2026-10-01", value: 32.87 }] });
    expect(f.calls[0]!.url).toContain("&formulas=3");
  });

  for (const config of BOTH) {
    const field = FIELD[config.id];
    it(`${config.id}: unavailable on a 5xx, a network error, no items, a truncated body, no values or only pre-2005 values`, async () => {
      const edit = (fn: (b: Body) => unknown) => fixtureFetch((_, b) => fn(b)).fetch;
      expect(await at(config, (async () => new Response("down", { status: 503 })) as typeof fetch)).toMatchObject({ status: "unavailable", reason: /HTTP 503/ });
      expect(await at(config, (async () => { throw new Error("socket hang up"); }) as typeof fetch)).toMatchObject({ status: "unavailable", reason: /socket hang up/ });
      expect(await at(config, edit(() => ({})))).toMatchObject({ status: "unavailable", reason: /no items array/ });
      expect(await at(config, edit((b) => ({ ...b, totalCount: 99 })))).toMatchObject({ status: "unavailable", reason: /truncated/ });
      expect(await at(config, edit(() => ({ items: [{ Tarih: "01-11-2026", [field]: null }] })))).toMatchObject({ status: "unavailable", reason: /no values/ });
      expect(await at(config, edit(() => ({ items: [{ Tarih: "01-12-2004", [field]: "9" }] })))).toMatchObject({ status: "unavailable", reason: /no values/ });
    });

    it(`${config.id}: throws, naming the series and field, when no item carries the value field (misconfiguration, not an outage)`, async () => {
      const wrong = fixtureFetch(() => ({ items: [{ Tarih: "01-11-2026", OTHER_FIELD: "1" }] })).fetch;
      await expect(at(config, wrong)).rejects.toThrow(new RegExp(`${config.id} .*no EVDS item carries the value field ${field}`));
      await expect(at({ ...config, formula: 3 }, fixtureFetch().fetch)).rejects.toThrow(new RegExp(`value field ${field}-3`));
    });

    it(`${config.id}: throws on a 4xx`, async () => {
      const f = (async () => new Response("bad key", { status: 403 })) as typeof fetch;
      await expect(at(config, f)).rejects.toThrow(new RegExp(`${config.id} ${config.code!.replaceAll(".", "\\.")}: HTTP 403`));
    });
  }
});

describe("runPipeline: the official series step (7c)", () => {
  it("shipped config: both on, written from the recorded EVDS answers (CPI with formula 3, the policy rate as its changes)", async () => {
    const dir = dataDirWithCalendars();
    const f = fixtureFetch();
    expect(await runPipeline(ENV, deps(dir, f.fetch))).toBe(0);
    expect(errors).toEqual([]);
    expect(logs.filter((l) => /(cpi-yoy|policy-rate) step disabled/.test(l))).toEqual([]);
    const cpiCalls = f.calls.filter((c) => c.url.includes("series=TP.TUKFIY2025.GENEL&"));
    expect(cpiCalls[0]!.url).toMatch(/startDate=01-01-2006&endDate=18-06-2008&type=json&frequency=5&formulas=3$/);
    expect(cpiCalls.at(-1)!.url).toContain("endDate=27-11-2026");
    expect(readSeries(dir, FILE["cpi-yoy"]).map((o) => [o.date, o.value])).toEqual([
      ["2026-08-01", 31.507343],
      ["2026-09-01", 29.731511],
      ["2026-10-01", 29.768749],
      ["2026-11-01", 30.0816],
    ]);
    const policyCalls = f.calls.filter((c) => c.url.includes("series=TP.PY.P02.1H&"));
    expect(policyCalls[0]!.url).toMatch(/startDate=14-09-2018&endDate=01-03-2021&type=json$/);
    // Recorded 19..23-10-2026: 37, 37, 37, 36, 36 → the first value and the change.
    expect(readSeries(dir, FILE["policy-rate"]).map((o) => [o.date, o.value])).toEqual([
      ["2026-10-19", 37],
      ["2026-10-22", 36],
    ]);
  });

  it("both unconfirmed: disabled (one log line each), no series request, stored files untouched, rates byte-identical to a run without the step", async () => {
    const dir = withStored();
    const f = fixtureFetch();
    expect(await runPipeline(ENV, deps(dir, f.fetch, [{ ...CPI_YOY, verified: false }, { ...POLICY_RATE, code: null, verified: false }]))).toBe(0);
    expect(logs.filter((l) => /cpi-yoy|policy-rate/.test(l))).toEqual([
      "pipeline: cpi-yoy step disabled: series not confirmed",
      "pipeline: policy-rate step disabled: series not confirmed",
    ]);
    expect(errors).toEqual([]);
    expect(f.calls.some((c) => /TEST\.CPI|TEST\.POLICY|TUKFIY2025|TP\.PY\./.test(c.url))).toBe(false);
    for (const id of ["cpi-yoy", "policy-rate"] as const) expect(read(dir, FILE[id])).toBe(STORED[id]);

    const without = withStored();
    expect(await runPipeline(ENV, deps(without, fixtureFetch().fetch, []))).toBe(0);
    expect(snapshot(dir)).toEqual(snapshot(without));
  });

  it("enabled and ok: writes both files ascending, without pre-2005 rows, with the rates", async () => {
    const dir = dataDirWithCalendars();
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch, BOTH))).toBe(0);
    expect(errors).toEqual([]);
    expect(readSeries(dir, FILE["cpi-yoy"]).map((o) => [o.date, o.value])).toEqual([
      ["2005-01-01", 9.24],
      ["2026-10-01", 32.87],
      ["2026-11-01", 31.1],
    ]);
    expect(readSeries(dir, FILE["policy-rate"]).map((o) => [o.date, o.value])).toEqual([
      ["2005-01-03", 18],
      ["2026-10-23", 39.5],
      ["2026-11-20", 38],
    ]);
    expect(read(dir, "rates/USD.json")).toContain("USD/TRY");
  });

  it("never touches the rates, Large Moves or Outlook files: byte-identical with and without the series", async () => {
    const without = dataDirWithCalendars();
    const withSeries = dataDirWithCalendars();
    await runPipeline(ENV, deps(without, fixtureFetch().fetch, []));
    await runPipeline(ENV, deps(withSeries, fixtureFetch().fetch, BOTH));
    for (const sub of ["rates", "derived"]) expect(snapshot(join(withSeries, sub))).toEqual(snapshot(join(without, sub)));
    expect(read(withSeries, "latest.json")).toBe(read(without, "latest.json"));
  });

  it("an unchanged re-run writes nothing; a change in a series alone is written", async () => {
    const dir = dataDirWithCalendars();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch, BOTH));
    const first = snapshot(dir);
    logs = [];
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch, BOTH))).toBe(0);
    expect(snapshot(dir)).toEqual(first);
    expect(logs.join("\n")).toMatch(/no new data/);

    const more = fixtureFetch((series, b) => (series === "TP.TEST.POLICY" ? { items: [...b.items, { Tarih: "26-11-2026", TP_TEST_POLICY: "37.5" }] } : b));
    const later = "2026-11-27T16:00:00.000Z";
    expect(await runPipeline(ENV, { ...deps(dir, more.fetch, BOTH), now: () => new Date(later) })).toBe(0);
    expect(readSeries(dir, FILE["policy-rate"]).at(-1)).toMatchObject({ date: "2026-11-26", value: 37.5 });
    expect(read(dir, "meta.json")).toContain(`"generatedAt": "${later}"`);
    expect(read(dir, "rates/USD.json")).toBe(first["rates/USD.json"]);
  });

  for (const config of BOTH) {
    const other = config.id === "cpi-yoy" ? POLICY : CPI;
    const field = FIELD[config.id];
    const code = config.code!;

    /** Runs with both enabled and stored files present; checks this series kept, the other and the rates written, exit 0. */
    async function expectKept(f: typeof fetch) {
      const dir = withStored();
      expect(await runPipeline(ENV, deps(dir, f, BOTH))).toBe(0);
      expect(read(dir, FILE[config.id])).toBe(STORED[config.id]);
      expect(read(dir, FILE[other.id])).not.toBe(STORED[other.id]);
      expect(readSeries(dir, FILE[other.id]).length).toBe(3);
      expect(read(dir, "rates/USD.json")).toContain("USD/TRY");
    }

    describe(config.id, () => {
      it("unavailable (5xx, network, no items, truncated, no values): stored file kept, one log line, no error, exit 0", async () => {
        const cases: (() => Response)[] = [
          () => new Response("down", { status: 502 }),
          () => { throw new Error("socket hang up"); },
          () => Response.json({}),
          () => Response.json({ totalCount: 99, items: [{ Tarih: "01-11-2026", [field]: "1" }] }),
          () => Response.json({ items: [{ Tarih: "01-11-2026", [field]: null }] }),
        ];
        for (const answer of cases) {
          logs = [];
          errors = [];
          await expectKept(failingFetch(code, answer).fetch);
          expect(errors).toEqual([]);
          expect(logs.filter((l) => l.includes(`${config.id} unavailable`))).toHaveLength(1);
          expect(logs.join("\n")).toContain(`${FILE[config.id]} is kept unchanged`);
        }
      });

      const invalid: [string, (b: Body) => unknown, RegExp][] = [
        ["a duplicate date", (b) => ({ items: [...b.items, b.items.at(-1)!] }), /strictly ascending/],
        ["out-of-order dates", (b) => ({ items: [...b.items].reverse() }), /strictly ascending/],
        ["a non-numeric value", (b) => ({ items: [...b.items.slice(0, -1), { ...b.items.at(-1)!, [field]: "abc" }] }), /value/],
        [
          config.id === "cpi-yoy" ? "CPI 600" : "a policy rate of -1",
          (b) => ({ items: [...b.items.slice(0, -1), { ...b.items.at(-1)!, [field]: config.id === "cpi-yoy" ? 600 : -1 }] }),
          /must be between/,
        ],
        ["an unparsable date", (b) => ({ items: [...b.items, { Tarih: "Dec 2026", [field]: "1" }] }), /date/],
      ];
      for (const [name, edit, reason] of invalid) {
        it(`${name}: stored file kept, one error line naming the series and reason, the rates and the other series written, exit 0`, async () => {
          await expectKept(fixtureFetch((series, b) => (series === code ? edit(b) : b)).fetch);
          expect(errors).toHaveLength(1);
          expect(errors[0]).toMatch(new RegExp(`^pipeline: ${config.id} data rejected \\(.*`));
          expect(errors[0]).toMatch(reason);
          expect(errors[0]).toContain(`${FILE[config.id]} is kept unchanged`);
        });
      }

      it("a 4xx: stored file kept, one error line, the rates and the other series written, exit 0", async () => {
        await expectKept(failingFetch(code, () => new Response("no", { status: 404 })).fetch);
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatch(new RegExp(`^pipeline: ${config.id} step failed \\(${config.id} ${code.replaceAll(".", "\\.")}: HTTP 404.*\\); ${FILE[config.id]} is kept unchanged\\.$`));
      });

      it("disabled alone: no request for it, the other written", async () => {
        const dir = withStored();
        const f = fixtureFetch();
        expect(await runPipeline(ENV, deps(dir, f.fetch, [{ ...config, verified: false }, other]))).toBe(0);
        expect(logs).toContain(`pipeline: ${config.id} step disabled: series not confirmed`);
        expect(f.calls.some((c) => c.url.includes(`series=${code}&`))).toBe(false);
        expect(f.calls.filter((c) => c.url.includes(`series=${other.code}&`))).toHaveLength(dateChunks(officialSeriesStart(other), TODAY).length);
        expect(read(dir, FILE[config.id])).toBe(STORED[config.id]);
        expect(readSeries(dir, FILE[other.id])).toHaveLength(3);
      });
    });
  }

  it("sends the key only in the header and never logs it", async () => {
    const dir = dataDirWithCalendars();
    const f = failingFetch("TP.TEST.POLICY", () => new Response(`bad ${KEY}`, { status: 403 }));
    await runPipeline(ENV, deps(dir, f.fetch, BOTH));
    const series = f.calls.filter((c) => c.url.includes("TEST.CPI") || c.url.includes("TEST.POLICY"));
    // CPI in ranges under the EVDS row cap, then the policy rate stops at its first (403) answer.
    expect(series.map((c) => /TEST\.(CPI|POLICY)/.exec(c.url)![1])).toEqual([...dateChunks(FIRST_DATE, TODAY).map(() => "CPI"), "POLICY"]);
    for (const call of series) {
      expect(call.url).not.toContain(KEY);
      expect(call.headers).toEqual({ key: KEY });
    }
    expect(errors.join("\n")).toMatch(/policy-rate step failed .*HTTP 403/);
    expect([...logs, ...errors].join("\n")).not.toContain(KEY);
  });
});
