import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { roundValue } from "../../pipeline/fetch-evds";
import { reviewedMoveKeys } from "../../pipeline/reviewed-moves";
import { runPipeline, type PipelineDeps } from "../../pipeline/run";
import { launchCurrencies } from "../../src/lib/currencies";
import { LatestFile, MetaFile, RatesFile } from "../../src/lib/data/schemas";
import { dataDirWithCalendars, fixtureFetch, isEcbUrl, snapshot } from "./pipeline-helpers";

// Every series verified, as after the live probe, except `registry.unverified` when a test sets it.
// The real (all-unverified) registry is covered in pipeline-unverified.test.ts.
const registry = vi.hoisted(() => ({ unverified: null as string | null }));
vi.mock("../../src/lib/currencies.ts", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../../src/lib/currencies.ts")>();
  return {
    ...orig,
    assertVerifiedSeries: (code: string) => {
      const series = orig.byCode(code)?.evdsSeries;
      if (!series) throw new Error(`${code} has no EVDS series`);
      if (code === registry.unverified) return orig.assertVerifiedSeries(code);
      return { ...series, verified: true };
    },
  };
});

const root = fileURLToPath(new URL("../..", import.meta.url));
const KEY = "TESTKEY123";
const ENV = { EVDS_KEY: KEY };

let out: string[];
beforeEach(() => {
  out = [];
  registry.unverified = null;
});

/** Default `now`: Fri 2026-11-27 18:00 Istanbul, after the fixtures' last EVDS day was published (no missed days, no ECB). */
const NOW = "2026-11-27T15:00:00.000Z";

function deps(dataDir: string, f: typeof fetch, now = NOW): PipelineDeps {
  return {
    fetch: f,
    now: () => new Date(now),
    dataDir,
    log: (s) => out.push(s),
    error: (s) => out.push(s),
  };
}

/** A data dir holding the calendar files the pipeline reads but must never touch. */
const dataDir = dataDirWithCalendars;
const realCalendar = readFileSync(join(root, "data", "calendar", "tcmb.json"), "utf8");

/** Replace a series' items in the fixture served for `code` (`items` gets the field name and the fixture's items). */
const editSeries =
  (code: string, items: (field: string, original: Record<string, unknown>[]) => Record<string, unknown>[]) =>
  (series: string, body: { items: Record<string, unknown>[] }) =>
    series === `TP.DK.${code}.A` ? { ...body, totalCount: undefined, items: items(series.replaceAll(".", "_"), body.items) } : body;

describe("runPipeline", () => {
  it("writes 13 rates files, latest.json and meta.json that pass their schemas", async () => {
    const dir = dataDir();
    const f = fixtureFetch();
    expect(await runPipeline(ENV, deps(dir, f.fetch))).toBe(0);

    const launch = launchCurrencies();
    expect(launch).toHaveLength(13);
    expect(readdirSync(join(dir, "rates")).sort()).toEqual(launch.map((c) => `${c.code}.json`).sort());
    for (const c of launch) {
      const rates = RatesFile.parse(JSON.parse(readFileSync(join(dir, "rates", `${c.code}.json`), "utf8")));
      expect(rates.every((r) => r.pair === `${c.code}/TRY` && r.date >= "2005-01-01")).toBe(true);
      expect(rates.map((r) => r.date)).toEqual(["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"]);
    }
    const latest = LatestFile.parse(JSON.parse(readFileSync(join(dir, "latest.json"), "utf8")));
    expect(Object.keys(latest)).toEqual(launch.map((c) => `${c.code}/TRY`));
    const usd = RatesFile.parse(JSON.parse(readFileSync(join(dir, "rates", "USD.json"), "utf8")));
    expect(latest["USD/TRY"]!.latest).toEqual(usd.find((r) => r.date === "2026-11-27"));
    expect(latest["USD/TRY"]!.previous).toEqual(usd.find((r) => r.date === "2026-11-26"));
    expect(latest["USD/TRY"]!.latest.date).toBe("2026-11-27");
    expect(latest["USD/TRY"]!.previous!.date).toBe("2026-11-26");
    const meta = MetaFile.parse(JSON.parse(readFileSync(join(dir, "meta.json"), "utf8")));
    expect(meta.generatedAt).toBe(NOW);
    expect(meta.pairs["USD/TRY"]).toEqual({ TCMB_EVDS: "2026-11-27" });
    expect(readFileSync(join(dir, "calendar", "tcmb.json"), "utf8")).toBe(realCalendar);
    expect(readdirSync(dir).filter((e) => e.startsWith(".staging"))).toEqual([]);
    expect(f.calls.every((c) => c.headers.key === KEY && !c.url.includes(KEY))).toBe(true);
  });

  it("derives the pegged currencies from USD/TRY with derivePeg()", async () => {
    const dir = dataDir();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch));
    const usd = RatesFile.parse(JSON.parse(readFileSync(join(dir, "rates", "USD.json"), "utf8")));
    for (const c of launchCurrencies().filter((x) => x.peg)) {
      const rates = RatesFile.parse(JSON.parse(readFileSync(join(dir, "rates", `${c.code}.json`), "utf8")));
      expect(rates).toHaveLength(usd.length);
      rates.forEach((r, i) => {
        expect(r).toEqual({
          pair: `${c.code}/TRY`,
          date: usd[i]!.date,
          value: roundValue(usd[i]!.value / c.peg!.per),
          source: "TCMB_EVDS",
          method: "derived",
          inputs: ["USD/TRY", `peg:${c.code}`],
        });
      });
    }
  });

  it("writes stable JSON: 2-space indent, trailing newline, canonical key order", async () => {
    const dir = dataDir();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch));
    const text = readFileSync(join(dir, "rates", "EUR.json"), "utf8");
    expect(text.endsWith("]\n")).toBe(true);
    expect(text).toContain('\n  {\n    "pair": "EUR/TRY",\n    "date": "2026-11-23",\n    "value": ');
    const meta = readFileSync(join(dir, "meta.json"), "utf8");
    expect(meta.startsWith('{\n  "generatedAt": ')).toBe(true);
  });

  it("is byte-identical on a re-run with the same data, even at a later time", async () => {
    const dir = dataDir();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch, "2026-11-30T14:00:00.000Z"));
    const first = snapshot(dir);
    out = [];
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch, "2026-11-30T15:07:00.000Z"))).toBe(0);
    expect(snapshot(dir)).toEqual(first);
    expect(out.join("\n")).toMatch(/no new data/);
  });

  it("updates generatedAt when content changes", async () => {
    const dir = dataDir();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch, "2026-11-30T14:00:00.000Z"));
    const more = fixtureFetch(editSeries("EUR", (field, items) => [...items, { Tarih: "30-11-2026", [field]: "49.6" }]));
    expect(await runPipeline(ENV, deps(dir, more.fetch, "2026-11-30T15:07:00.000Z"))).toBe(0);
    const meta = MetaFile.parse(JSON.parse(readFileSync(join(dir, "meta.json"), "utf8")));
    expect(meta.generatedAt).toBe("2026-11-30T15:07:00.000Z");
    expect(meta.pairs["EUR/TRY"]).toEqual({ TCMB_EVDS: "2026-11-30" });
  });

  it("EVDS and the ECB both unavailable: logs the reasons, writes nothing, exits 0", async () => {
    const dir = dataDir();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch));
    const before = snapshot(dir);
    let n = 0;
    const flaky = (async (input: string | URL | Request, init?: RequestInit) => {
      if (++n === 3) throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      if (isEcbUrl(String(input))) return new Response("down", { status: 503 });
      return fixtureFetch().fetch(input, init);
    }) as typeof fetch;
    out = [];
    expect(await runPipeline(ENV, deps(dir, flaky, "2026-12-01T14:00:00.000Z"))).toBe(0);
    expect(snapshot(dir)).toEqual(before);
    expect(out.join("\n")).toMatch(/EVDS unavailable \(.*timeout.*\); keeping the stored EVDS records/);
    expect(out.join("\n")).toMatch(/ECB unavailable \(.*HTTP 503.*\)/);
    expect(out.join("\n")).toMatch(/nothing written, data\/ is unchanged/);

    const fresh = dataDir();
    const down = (async () => new Response("down", { status: 503 })) as typeof fetch;
    expect(await runPipeline(ENV, deps(fresh, down))).toBe(0);
    expect(readdirSync(fresh)).toEqual(["calendar"]);
  });

  it("rejects a day-over-day jump above 20%: prints pair, date, reason, exits non-zero, writes nothing", async () => {
    const dir = dataDir();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch));
    const before = snapshot(dir);
    out = [];
    const jump = fixtureFetch(editSeries("GBP", (field) => [
      { Tarih: "26-11-2026", [field]: "50" },
      { Tarih: "27-11-2026", [field]: "61" },
    ]));
    expect(await runPipeline(ENV, deps(dir, jump.fetch, "2026-12-01T14:00:00.000Z"))).not.toBe(0);
    expect(snapshot(dir)).toEqual(before);
    expect(out.join("\n")).toMatch(/GBP\/TRY 2026-11-27: day-over-day change 22\.0% exceeds 20%/);
  });

  it("rejects a duplicate date: prints pair, date, reason, exits non-zero, writes nothing", async () => {
    const dir = dataDir();
    const dup = fixtureFetch(editSeries("AZN", (field) => [
      { Tarih: "26-11-2026", [field]: "24.9" },
      { Tarih: "26-11-2026", [field]: "24.9" },
    ]));
    expect(await runPipeline(ENV, deps(dir, dup.fetch))).not.toBe(0);
    expect(readdirSync(dir)).toEqual(["calendar"]);
    expect(out.join("\n")).toMatch(/AZN\/TRY 2026-11-26: duplicate date/);
  });

  it("drops a 2004-12-31 record silently (the fixtures carry one at an old-lira scale)", async () => {
    const dir = dataDir();
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch))).toBe(0);
    const usd = JSON.parse(readFileSync(join(dir, "rates", "USD.json"), "utf8")) as { date: string }[];
    expect(usd.some((r) => r.date < "2005-01-01")).toBe(false);
    expect(out.join("\n")).not.toMatch(/2004-12-31/);
  });

  it("refuses with a clear message when EVDS_KEY is missing, before any fetch", async () => {
    const dir = dataDir();
    const f = fixtureFetch();
    expect(await runPipeline({}, deps(dir, f.fetch))).toBe(1);
    expect(await runPipeline({ EVDS_KEY: "  " }, deps(dir, f.fetch))).toBe(1);
    expect(f.calls).toHaveLength(0);
    expect(out.join("\n")).toMatch(/EVDS_KEY is not set/);
    expect(readdirSync(dir)).toEqual(["calendar"]);
  });

  it("gives previous: null for a one-record series", async () => {
    const dir = dataDir();
    const one = fixtureFetch(editSeries("RUB", (field) => [{ Tarih: "27-11-2026", [field]: "0.53" }]));
    expect(await runPipeline(ENV, deps(dir, one.fetch))).toBe(0);
    const latest = LatestFile.parse(JSON.parse(readFileSync(join(dir, "latest.json"), "utf8")));
    expect(latest["RUB/TRY"]!.previous).toBeNull();
    expect(latest["RUB/TRY"]!.latest.date).toBe("2026-11-27");
  });

  it("refuses before any fetch when one series is unverified (exit 1, data dir untouched)", async () => {
    registry.unverified = "KWD";
    const dir = dataDir();
    const before = snapshot(dir, { dirs: true });
    const f = fixtureFetch();
    expect(await runPipeline(ENV, deps(dir, f.fetch))).toBe(1);
    expect(f.calls).toHaveLength(0);
    expect(out.join("\n")).toMatch(/KWD: EVDS series TP\.DK\.KWD\.A is not verified yet/);
    expect(snapshot(dir, { dirs: true })).toEqual(before);
  });

  it("lets a reviewed move past the 20% rule; an unreviewed one still fails", async () => {
    const jump = () =>
      fixtureFetch(editSeries("GBP", (field, items) => [...items, { Tarih: "30-11-2026", [field]: "70" }]));
    expect(await runPipeline(ENV, deps(dataDir(), jump().fetch))).toBe(1);
    const reviewed = reviewedMoveKeys([{ pair: "GBP/TRY", date: "2026-11-30", reason: "test", source: "test" }]);
    expect(await runPipeline(ENV, { ...deps(dataDir(), jump().fetch), reviewedMoves: reviewed })).toBe(0);
  });

  it("treats an EVDS 4xx as a failure: exit 1, status named, nothing written, no key printed", async () => {
    for (const status of [401, 403, 404]) {
      const dir = dataDir();
      out = [];
      const f = (async () => new Response("no", { status })) as typeof fetch;
      expect(await runPipeline(ENV, deps(dir, f))).toBe(1);
      expect(out.join("\n")).toMatch(new RegExp(`HTTP ${status}`));
      expect(out.join("\n")).not.toContain(KEY);
      expect(readdirSync(dir)).toEqual(["calendar"]);
    }
  });

  it("refuses to shrink stored history (starts later or ends earlier)", async () => {
    const dir = dataDir();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch));
    const before = snapshot(dir, { dirs: true });

    const later = fixtureFetch(editSeries("SAR", (_, items) => items.filter((i) => i.Tarih !== "23-11-2026")));
    expect(await runPipeline(ENV, deps(dir, later.fetch, "2026-12-01T14:00:00.000Z"))).toBe(1);
    expect(out.join("\n")).toMatch(/SAR\/TRY -: EVDS history now starts 2026-11-24, later than the stored 2026-11-23/);

    const earlier = fixtureFetch(editSeries("QAR", (_, items) => items.filter((i) => i.Tarih !== "27-11-2026")));
    expect(await runPipeline(ENV, deps(dir, earlier.fetch, "2026-12-01T14:00:00.000Z"))).toBe(1);
    expect(out.join("\n")).toMatch(/QAR\/TRY -: EVDS history now ends 2026-11-26, earlier than the stored 2026-11-27/);
    expect(snapshot(dir, { dirs: true })).toEqual(before);
  });

  it("refuses while another run holds the lock, and releases its own lock", async () => {
    const dir = dataDir();
    writeFileSync(join(dir, ".pipeline.lock"), "");
    const f = fixtureFetch();
    expect(await runPipeline(ENV, deps(dir, f.fetch))).toBe(1);
    expect(f.calls).toHaveLength(0);
    expect(out.join("\n")).toMatch(/another pipeline run is in progress/);
    expect(readdirSync(dir).sort()).toEqual([".pipeline.lock", "calendar"]);

    const free = dataDir();
    expect(await runPipeline(ENV, deps(free, fixtureFetch().fetch))).toBe(0);
    expect(readdirSync(free)).not.toContain(".pipeline.lock");
  });

  it("refuses when an interrupted write left a staging directory", async () => {
    const dir = dataDir();
    mkdirSync(join(dir, ".staging-x1", "old"), { recursive: true });
    writeFileSync(join(dir, ".staging-x1", "old", "latest.json"), "backup\n");
    const before = snapshot(dir, { dirs: true });
    const f = fixtureFetch();
    expect(await runPipeline(ENV, deps(dir, f.fetch))).toBe(1);
    expect(f.calls).toHaveLength(0);
    expect(out.join("\n")).toMatch(/\.staging-x1 left by an interrupted write\. Inspect it/);
    expect(snapshot(dir, { dirs: true })).toEqual(before);
  });

  it("never leaks the key into logs, data/ or dist/", async () => {
    const dirs = [dataDir(), dataDir(), dataDir()];
    await runPipeline(ENV, deps(dirs[0]!, fixtureFetch().fetch));
    const leaky = (async () => {
      throw new Error(`connect failed for key=${KEY}`);
    }) as typeof fetch;
    await runPipeline(ENV, deps(dirs[1]!, leaky));
    const badData = fixtureFetch(editSeries("USD", (field) => [{ Tarih: "26-11-2026", [field]: KEY }]));
    await runPipeline(ENV, deps(dirs[2]!, badData.fetch));

    const logs = out.join("\n");
    expect(logs).not.toContain(KEY);
    expect(logs).toContain("***");
    for (const dir of dirs) for (const content of Object.values(snapshot(dir))) expect(content).not.toContain(KEY);
    const text = (name: string) => /\.(html|js|mjs|css|json|txt|xml|svg|webmanifest)$|^_headers$/.test(name);
    for (const content of Object.values(snapshot(join(root, "dist"), { accept: text }))) expect(content).not.toContain(KEY);
  });
});
