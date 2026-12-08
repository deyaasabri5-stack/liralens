import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { roundValue } from "../../pipeline/fetch-evds";
import { reviewedMoveKeys } from "../../pipeline/reviewed-moves";
import { loadUpcomingCalendar, runPipeline, type PipelineDeps } from "../../pipeline/run";
import { basketComponents, launchCurrencies } from "../../src/lib/currencies";
import { CalendarFile, LargeMovesFile, LatestFile, MetaFile, OutlookFile, RatesFile } from "../../src/lib/data/schemas";
import { horizonEndDate } from "../../src/lib/analytics/outlook";
import { parseDataFile } from "../../src/lib/data/load";
import type { GitHubClient } from "../../pipeline/marker-alerts";
import { dataDirWithCalendars, fixtureFetch, isEcbUrl, snapshot, tempDir } from "./pipeline-helpers";

// Every series verified, as after the live probe, except `registry.unverified` when a test sets it
// (then the real check runs on that entry marked unverified).
const registry = vi.hoisted(() => ({ unverified: null as string | null }));
vi.mock("../../src/lib/currencies.ts", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../../src/lib/currencies.ts")>();
  return {
    ...orig,
    assertVerifiedSeries: (code: string) => {
      const series = orig.byCode(code)?.evdsSeries;
      if (!series) throw new Error(`${code} has no EVDS series`);
      if (code === registry.unverified) {
        return orig.assertVerifiedSeries(code, (c) => {
          const cur = orig.byCode(c);
          return cur?.evdsSeries ? { ...cur, evdsSeries: { ...cur.evdsSeries, verified: false } } : cur;
        });
      }
      return { ...series, verified: true };
    },
  };
});

// Story 5.3: lets a test break one Outlook file, or make a pair look like it has no EVDS data.
const outlookMock = vi.hoisted(() => ({ invalid: null as string | null, none: null as string | null }));
vi.mock("../../src/lib/analytics/outlook.ts", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../../src/lib/analytics/outlook.ts")>();
  return {
    ...orig,
    buildOutlook: (...args: Parameters<typeof orig.buildOutlook>) => {
      const o = orig.buildOutlook(...args);
      if (o?.pair === outlookMock.none) return null;
      if (o?.pair === outlookMock.invalid) return { ...o, horizons: [] };
      return o;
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
  outlookMock.invalid = null;
  outlookMock.none = null;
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
const realEvents = readFileSync(join(root, "data", "calendar", "events.json"), "utf8");

/** Replace a series' items in the fixture served for `code` (`items` gets the field name and the fixture's items). */
const editSeries =
  (code: string, items: (field: string, original: Record<string, unknown>[]) => Record<string, unknown>[]) =>
  (series: string, body: { items: Record<string, unknown>[] }) =>
    series === `TP.DK.${code}.A` ? { ...body, totalCount: undefined, items: items(series.replaceAll(".", "_"), body.items) } : body;

describe("runPipeline", () => {
  it("writes 14 rates files (13 Launch Currencies and the Lira Basket), latest.json and meta.json that pass their schemas", async () => {
    const dir = dataDir();
    const f = fixtureFetch();
    expect(await runPipeline(ENV, deps(dir, f.fetch))).toBe(0);

    const launch = launchCurrencies();
    expect(launch).toHaveLength(14);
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
    expect(readFileSync(join(dir, "calendar", "events.json"), "utf8")).toBe(realEvents);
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

  it("derives the Lira Basket from the merged USD/TRY and EUR/TRY (Story 5.1), in registry order after GBP", async () => {
    const dir = dataDir();
    const f = fixtureFetch();
    expect(await runPipeline(ENV, deps(dir, f.fetch))).toBe(0);
    // Never fetched: no request names the Basket.
    expect(f.calls.some((c) => /BASKET/i.test(c.url))).toBe(false);
    const read = (code: string) => RatesFile.parse(JSON.parse(readFileSync(join(dir, "rates", `${code}.json`), "utf8")));
    const usd = read("USD");
    const eur = read("EUR");
    const basket = read("BASKET");
    expect(basketComponents().map((c) => [c.code, c.basketWeight])).toEqual([["USD", 0.5], ["EUR", 0.5]]);
    expect(basket.map((r) => r.date)).toEqual(usd.map((r) => r.date));
    basket.forEach((r, i) => {
      expect(r).toEqual({
        pair: "BASKET/TRY",
        date: usd[i]!.date,
        value: roundValue(0.5 * usd[i]!.value + 0.5 * eur[i]!.value),
        source: "TCMB_EVDS",
        method: "derived",
        inputs: ["TCMB_EVDS:USD/TRY", "TCMB_EVDS:EUR/TRY"],
      });
    });
    const latest = LatestFile.parse(JSON.parse(readFileSync(join(dir, "latest.json"), "utf8")));
    const keys = Object.keys(latest);
    expect(keys.indexOf("BASKET/TRY")).toBe(keys.indexOf("GBP/TRY") + 1);
    expect(latest["BASKET/TRY"]).toEqual({ latest: basket.at(-1), previous: basket.at(-2) });
    const meta = MetaFile.parse(JSON.parse(readFileSync(join(dir, "meta.json"), "utf8")));
    expect(Object.keys(meta.pairs)).toEqual(keys);
    expect(meta.pairs["BASKET/TRY"]).toEqual({ TCMB_EVDS: "2026-11-27" });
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
    // EVDS files the bulletin of Mon 30 Nov under Tue 1 Dec.
    const more = fixtureFetch(editSeries("EUR", (field, items) => [...items, { Tarih: "01-12-2026", [field]: "49.6" }]));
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
    // EVDS rows 27 and 30 Nov hold the bulletins of 26 and 27 Nov.
    const jump = fixtureFetch(editSeries("GBP", (field) => [
      { Tarih: "27-11-2026", [field]: "50" },
      { Tarih: "30-11-2026", [field]: "61" },
    ]));
    expect(await runPipeline(ENV, deps(dir, jump.fetch, "2026-12-01T14:00:00.000Z"))).not.toBe(0);
    expect(snapshot(dir)).toEqual(before);
    expect(out.join("\n")).toMatch(/GBP\/TRY 2026-11-27: day-over-day change 22\.0% exceeds 20%/);
  });

  it("rejects a duplicate date: prints pair, date, reason, exits non-zero, writes nothing", async () => {
    const dir = dataDir();
    const dup = fixtureFetch(editSeries("AZN", (field) => [
      { Tarih: "27-11-2026", [field]: "24.9" },
      { Tarih: "27-11-2026", [field]: "24.9" },
    ]));
    expect(await runPipeline(ENV, deps(dir, dup.fetch))).not.toBe(0);
    expect(readdirSync(dir)).toEqual(["calendar"]);
    expect(out.join("\n")).toMatch(/AZN\/TRY 2026-11-26: duplicate date/);
  });

  it("reads calendar/events.json and leaves it byte-identical, on a write and on an unchanged run (Story 4.1)", async () => {
    const dir = dataDir();
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch))).toBe(0);
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch))).toBe(0);
    expect(readFileSync(join(dir, "calendar", "events.json"), "utf8")).toBe(realEvents);
    expect(loadUpcomingCalendar(dir)).toEqual(JSON.parse(realEvents));
  });

  it("warns about an invalid calendar/events.json, naming the file and the entry, and still runs (Story 4.1)", async () => {
    const dir = dataDir();
    const bad = JSON.stringify([{ id: "tcmb-decision-2026-12-11", type: "tcmb-decision", date: "2026-12-10", officialUrl: "https://www.tcmb.gov.tr/" }]);
    writeFileSync(join(dir, "calendar", "events.json"), bad);
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch))).toBe(0);
    expect(readdirSync(join(dir, "rates"))).toHaveLength(launchCurrencies().length);
    expect(readFileSync(join(dir, "calendar", "events.json"), "utf8")).toBe(bad);
    expect(out.join("\n")).toMatch(/warning: .*events\.json: does not match its schema[\s\S]*entry 0 \(tcmb-decision-2026-12-11\)[\s\S]*continuing/);
  });

  it("warns once and runs without calendar/events.json (loadUpcomingCalendar gives null)", async () => {
    const dir = dataDir();
    rmSync(join(dir, "calendar", "events.json"));
    expect(loadUpcomingCalendar(dir)).toBeNull();
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch))).toBe(0);
    expect(out.filter((l) => l === "pipeline: warning: calendar/events.json missing")).toHaveLength(1);
  });

  it("drops a 2004-12-31 record silently (one at an old-lira scale, should EVDS ever send it)", async () => {
    const dir = dataDir();
    const f = fixtureFetch();
    const withOld = (async (input: string | URL | Request, init?: RequestInit) => {
      const res = await f.fetch(input, init);
      const url = String(input);
      if (isEcbUrl(url) || !url.includes("startDate=22-12-2004")) return res;
      const body = (await res.json()) as { items: Record<string, unknown>[] };
      const field = (/series=([^&]+)/.exec(url)?.[1] ?? "").replaceAll(".", "_");
      return Response.json({ items: [{ Tarih: "31-12-2004", [field]: "1350000" }, ...body.items] });
    }) as typeof fetch;
    expect(await runPipeline(ENV, deps(dir, withOld))).toBe(0);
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
    // EVDS 30 Nov = the bulletin of Fri 27 Nov.
    const one = fixtureFetch(editSeries("RUB", (field) => [{ Tarih: "30-11-2026", [field]: "0.53" }]));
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
    // Mon 2026-11-30 18:00 Istanbul; EVDS files that day's bulletin under Tue 1 Dec.
    const MON = "2026-11-30T15:00:00.000Z";
    const jump = () =>
      fixtureFetch(editSeries("GBP", (field, items) => [...items, { Tarih: "01-12-2026", [field]: "90" }]));
    expect(await runPipeline(ENV, deps(dataDir(), jump().fetch, MON))).toBe(1);
    const reviewed = reviewedMoveKeys([{ pair: "GBP/TRY", date: "2026-11-30", reason: "test", source: "test" }]);
    expect(await runPipeline(ENV, { ...deps(dataDir(), jump().fetch, MON), reviewedMoves: reviewed })).toBe(0);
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

    // EVDS 24 Nov holds the bulletin of 23 Nov.
    const later = fixtureFetch(editSeries("SAR", (_, items) => items.filter((i) => i.Tarih !== "24-11-2026")));
    expect(await runPipeline(ENV, deps(dir, later.fetch, "2026-12-01T14:00:00.000Z"))).toBe(1);
    expect(out.join("\n")).toMatch(/SAR\/TRY -: EVDS history now starts 2026-11-24, later than the stored 2026-11-23/);

    const earlier = fixtureFetch(editSeries("QAR", (_, items) => items.filter((i) => i.Tarih !== "30-11-2026")));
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

describe("runPipeline: Outlook files (Story 5.3)", () => {
  const outlookCodes = () => launchCurrencies().filter((c) => c.outlook).map((c) => c.code);
  const readOutlook = (dir: string, code: string) => {
    const rel = `derived/outlook-${code.toLowerCase()}.json`;
    return OutlookFile.parse(parseDataFile(rel, readFileSync(join(dir, ...rel.split("/")), "utf8")));
  };

  it("writes one schema-valid Outlook file per outlook: true entry, BASKET included, with the other files", async () => {
    const dir = dataDir();
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch))).toBe(0);
    expect(outlookCodes()).toEqual(["USD", "EUR", "GBP", "BASKET"]);
    expect(readdirSync(join(dir, "derived")).sort()).toEqual(
      ["large-moves.json", ...outlookCodes().map((c) => `outlook-${c.toLowerCase()}.json`)].sort(),
    );
    const latest = LatestFile.parse(JSON.parse(readFileSync(join(dir, "latest.json"), "utf8")));
    for (const code of outlookCodes()) {
      const o = readOutlook(dir, code);
      const pair = `${code}/TRY`;
      expect(o.pair).toBe(pair);
      expect(o.asOf).toBe("2026-11-27");
      expect(o.noChange).toBe(latest[pair]!.latest.value);
      expect(o.horizons.map((h) => h.days)).toEqual([5, 20, 60]);
      // Five fixture records: no band and no backtest, so every horizon is held.
      for (const h of o.horizons) expect(h).toMatchObject({ lower: null, upper: null, status: "held", calendarIncomplete: false });
    }
    const tcmb = CalendarFile.parse(JSON.parse(realCalendar));
    const usd = readOutlook(dir, "USD");
    expect(usd.horizons[0]!.endDate).toBe("2026-12-04");
    expect(usd.horizons.map((h) => h.endDate)).toEqual(usd.horizons.map((h) => horizonEndDate("2026-11-27", h.days, tcmb).date));
    expect(readFileSync(join(dir, "derived", "outlook-usd.json"), "utf8")).toMatch(/^\{\n {2}"pair": "USD\/TRY",\n {2}"asOf": /);
  });

  it("is byte-identical on an unchanged re-run", async () => {
    const dir = dataDir();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch));
    const first = snapshot(dir);
    out = [];
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch))).toBe(0);
    expect(snapshot(dir)).toEqual(first);
    expect(out.join("\n")).toMatch(/no new data/);
  });

  it("missing calendar/tcmb.json: still writes, end dates flagged calendarIncomplete, one warning", async () => {
    const dir = dataDir();
    rmSync(join(dir, "calendar", "tcmb.json"));
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch))).toBe(0);
    for (const code of outlookCodes()) {
      expect(readOutlook(dir, code).horizons.every((h) => h.calendarIncomplete)).toBe(true);
    }
    expect(out.filter((l) => /warning: .*tcmb\.json.*calendarIncomplete/.test(l))).toHaveLength(1);
  });

  it("an invalid calendar/tcmb.json is a warning too", async () => {
    const dir = dataDir();
    writeFileSync(join(dir, "calendar", "tcmb.json"), "{");
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch))).toBe(0);
    expect(readOutlook(dir, "EUR").horizons.every((h) => h.calendarIncomplete)).toBe(true);
  });

  it("an Outlook file failing OutlookFile rejects the run naming the file; nothing is written", async () => {
    const dir = dataDir();
    outlookMock.invalid = "EUR/TRY";
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch))).toBe(1);
    expect(readdirSync(dir)).toEqual(["calendar"]);
    expect(out.join("\n")).toMatch(/derived\/outlook-eur\.json: horizons/);
    expect(out.join("\n")).toMatch(/nothing written/);
  });

  it("a pair with no EVDS data gets no Outlook file, with a log line", async () => {
    const dir = dataDir();
    outlookMock.none = "GBP/TRY";
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch))).toBe(0);
    expect(readdirSync(join(dir, "derived"))).not.toContain("outlook-gbp.json");
    expect(readdirSync(join(dir, "derived"))).toContain("outlook-basket.json");
    expect(out.join("\n")).toMatch(/GBP\/TRY has no EVDS data; derived\/outlook-gbp\.json not built/);
  });
});

describe("runPipeline: Large Moves and marker-owed alerts (Story 2.5)", () => {
  /**
   * Bulletins of the weekdays from 2026-10-01 to 2026-11-27 (41 changes): +0.1 % a day, −3 % on
   * 2026-11-10 and +5 % on 2026-11-25. As EVDS items, each filed under the next weekday (bulletin-dates.ts),
   * after one EVDS row for 1 Oct (the bulletin of 30 Sep) so the first bulletin has a row before it.
   */
  const usdHistory = (field: string) => {
    const evds = (t: number) => {
      const [y, m, d] = new Date(t).toISOString().slice(0, 10).split("-");
      return `${d}-${m}-${y}`;
    };
    const nextWeekday = (t: number) => {
      let n = t + 86_400_000;
      while ([0, 6].includes(new Date(n).getUTCDay())) n += 86_400_000;
      return n;
    };
    let value = 40;
    const items: Record<string, unknown>[] = [{ Tarih: evds(Date.UTC(2026, 9, 1)), [field]: value.toFixed(4) }];
    for (let t = Date.UTC(2026, 9, 1); t <= Date.UTC(2026, 10, 27); t += 86_400_000) {
      const iso = new Date(t).toISOString().slice(0, 10);
      const dow = new Date(t).getUTCDay();
      if (dow === 0 || dow === 6) continue;
      value *= iso === "2026-11-25" ? 1.05 : iso === "2026-11-10" ? 0.97 : 1.001;
      items.push({ Tarih: evds(nextWeekday(t)), [field]: value.toFixed(4) });
    }
    return items;
  };
  const longUsd = () => fixtureFetch(editSeries("USD", (field) => usdHistory(field)));
  const pegPairs = launchCurrencies().filter((c) => c.peg?.base === "USD").map((c) => `${c.code}/TRY`);
  const movePairs = ["USD/TRY", ...pegPairs];

  /** An in-memory GitHub: remembers created issues, so dedup works across runs. */
  function fakeGitHub(fail = false) {
    const created: string[] = [];
    let lists = 0;
    const client: GitHubClient = {
      async listIssueTitles() {
        lists++;
        if (fail) throw new Error("GitHub GET /repos/o/r/issues: HTTP 500");
        return [...created];
      },
      async createIssue({ title }) {
        created.push(title);
      },
      listOpenIssues: async () => [],
      addLabels: async () => {},
      createComment: async () => {},
    };
    return { client, created, lists: () => lists };
  }

  const withAlerts = (dir: string, f: typeof fetch, github: GitHubClient | null, eventsDir = tempDir(), now = NOW): PipelineDeps => ({
    ...deps(dir, f, now),
    github,
    eventsDir,
    markerAlertsFrom: "2026-11-01",
  });

  it("writes derived/large-moves.json ([] for short series) with the other files, valid against LargeMovesFile", async () => {
    const dir = dataDir();
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch))).toBe(0);
    const text = readFileSync(join(dir, "derived", "large-moves.json"), "utf8");
    expect(text).toBe("[]\n");
    expect(LargeMovesFile.parse(JSON.parse(text))).toEqual([]);
    expect(out.join("\n")).toMatch(/wrote 23 files .*0 Large Moves/);
  });

  it("finds the Large Moves over the full series, by registry pair order then date, 4 decimals", async () => {
    const dir = dataDir();
    expect(await runPipeline(ENV, deps(dir, longUsd().fetch))).toBe(0);
    const moves = LargeMovesFile.parse(JSON.parse(readFileSync(join(dir, "derived", "large-moves.json"), "utf8")));
    // 41 counted changes: P95 is the third largest, so exactly the −3 % and +5 % days are moves.
    const registryOrder = launchCurrencies().map((c) => `${c.code}/TRY`).filter((p) => movePairs.includes(p));
    expect(moves.map((m) => `${m.pair} ${m.date}`)).toEqual(registryOrder.flatMap((p) => [`${p} 2026-11-10`, `${p} 2026-11-25`]));
    for (const m of moves) {
      expect(m.pctChange).toBeCloseTo(m.date === "2026-11-10" ? -3 : 5, 2);
      expect(Math.round(m.pctChange * 1e4) / 1e4).toBe(m.pctChange);
    }
  });

  it("an EVDS Basket Large Move appears, after EUR/TRY and before the pegs (Story 5.1)", async () => {
    const dir = dataDir();
    const both = fixtureFetch((series, body) =>
      series === "TP.DK.USD.A" || series === "TP.DK.EUR.A"
        ? { ...body, totalCount: undefined, items: usdHistory(series.replaceAll(".", "_")) }
        : body,
    );
    expect(await runPipeline(ENV, deps(dir, both.fetch))).toBe(0);
    const moves = LargeMovesFile.parse(JSON.parse(readFileSync(join(dir, "derived", "large-moves.json"), "utf8")));
    const pairs = [...new Set(moves.map((m) => m.pair))];
    expect(pairs).toEqual(launchCurrencies().map((c) => `${c.code}/TRY`).filter((p) => pairs.includes(p)));
    expect(pairs).toContain("BASKET/TRY");
    expect(pairs.indexOf("BASKET/TRY")).toBe(pairs.indexOf("EUR/TRY") + 1);
    expect(moves.filter((m) => m.pair === "BASKET/TRY").map((m) => m.date)).toEqual(["2026-11-10", "2026-11-25"]);
  });

  it("Basket Large Moves stay in large-moves.json but open no marker-owed issue; USD and EUR keep theirs (user decision 2026-12-07)", async () => {
    const dir = dataDir();
    const gh = fakeGitHub();
    const both = fixtureFetch((series, body) =>
      series === "TP.DK.USD.A" || series === "TP.DK.EUR.A"
        ? { ...body, totalCount: undefined, items: usdHistory(series.replaceAll(".", "_")) }
        : body,
    );
    expect(await runPipeline(ENV, withAlerts(dir, both.fetch, gh.client))).toBe(0);
    const moves = LargeMovesFile.parse(JSON.parse(readFileSync(join(dir, "derived", "large-moves.json"), "utf8")));
    expect(moves.filter((m) => m.pair === "BASKET/TRY")).toHaveLength(2);
    expect(gh.created.filter((t) => t.includes("BASKET"))).toEqual([]);
    expect(gh.created).toContain("Marker owed: USD/TRY 2026-11-25");
    expect(gh.created).toContain("Marker owed: EUR/TRY 2026-11-25");
  });

  it("rejection: nothing is written (large-moves.json included) and no alert runs", async () => {
    const dir = dataDir();
    const gh = fakeGitHub();
    const jump = fixtureFetch(editSeries("GBP", (field) => [
      { Tarih: "27-11-2026", [field]: "50" },
      { Tarih: "30-11-2026", [field]: "61" },
    ]));
    expect(await runPipeline(ENV, withAlerts(dir, jump.fetch, gh.client))).toBe(1);
    expect(readdirSync(dir)).toEqual(["calendar"]);
    expect(gh.lists()).toBe(0);
  });

  it("opens one issue per unexplained post-cut-off move; an unchanged rerun writes nothing and opens none", async () => {
    const dir = dataDir();
    const gh = fakeGitHub();
    expect(await runPipeline(ENV, withAlerts(dir, longUsd().fetch, gh.client))).toBe(0);
    const owed = movePairs.flatMap((p) => [`Marker owed: ${p} 2026-11-10`, `Marker owed: ${p} 2026-11-25`]);
    expect([...gh.created].sort()).toEqual(owed.slice(0, 20).sort());
    const first = snapshot(dir);
    out = [];
    expect(await runPipeline(ENV, withAlerts(dir, longUsd().fetch, gh.client, tempDir(), "2026-11-27T16:00:00.000Z"))).toBe(0);
    expect(snapshot(dir)).toEqual(first);
    expect(out.join("\n")).toMatch(/no new data/);
    expect(gh.lists()).toBe(2);
    expect(gh.created).toHaveLength(Math.min(20, owed.length));
  });

  it("a published lira-wide Event on the Rate Date explains every pair; an unpublished one does not", async () => {
    const events = tempDir();
    mkdirSync(join(events, "big-day"));
    writeFileSync(
      join(events, "big-day", "meta.yaml"),
      [
        "type: large-move",
        "scope: lira-wide",
        'date: "2026-11-25"',
        'rateDate: "2026-11-25"',
        "causeUnclear: true",
        "sources:",
        "  - id: off",
        "    kind: official",
        '    title: "Synthetic"',
        '    url: "https://example.org/x"',
        '    accessed: "2026-12-01"',
        "",
      ].join("\n"),
    );
    const text = (flags: string) => `---\ntitle: "Synthetic"\n${flags}\n---\n\nBody.\n`;
    writeFileSync(join(events, "big-day", "en.md"), text("factChecked: true\nlanguageReviewed: false"));
    const gh = fakeGitHub();
    // Not yet published: issues are opened.
    expect(await runPipeline(ENV, withAlerts(dataDir(), longUsd().fetch, gh.client, events))).toBe(0);
    expect(gh.created.filter((t) => t.endsWith("2026-11-25"))).toEqual(movePairs.map((p) => `Marker owed: ${p} 2026-11-25`));
    // Published: nothing owed.
    writeFileSync(join(events, "big-day", "en.md"), text("factChecked: true\nlanguageReviewed: true"));
    const gh2 = fakeGitHub();
    expect(await runPipeline(ENV, withAlerts(dataDir(), longUsd().fetch, gh2.client, events))).toBe(0);
    expect(gh2.created).toEqual(movePairs.map((p) => `Marker owed: ${p} 2026-11-10`));
  });

  it("a GitHub failure is logged and never changes the exit code", async () => {
    const gh = fakeGitHub(true);
    expect(await runPipeline(ENV, withAlerts(dataDir(), longUsd().fetch, gh.client))).toBe(0);
    expect(out.join("\n")).toMatch(/marker-owed alerts failed \(the refresh is unaffected\): .*HTTP 500/);
  });

  it("off by default (MARKER_ALERTS_FROM null) and skipped without a client, each with one log line", async () => {
    const gh = fakeGitHub();
    expect(await runPipeline(ENV, { ...deps(dataDir(), longUsd().fetch), github: gh.client })).toBe(0);
    expect(gh.lists()).toBe(0);
    expect(out.filter((l) => l.includes("marker-owed alerts are off"))).toHaveLength(1);
    out = [];
    expect(await runPipeline(ENV, withAlerts(dataDir(), longUsd().fetch, null))).toBe(0);
    expect(out.filter((l) => l.includes("marker-owed alerts skipped: GITHUB_TOKEN or GITHUB_REPOSITORY is not set"))).toHaveLength(1);
  });

  it("never logs GITHUB_TOKEN", async () => {
    const token = "ghs_TOPSECRET";
    const leaky: GitHubClient = {
      async listIssueTitles() {
        throw new Error(`bad credentials ${token}`);
      },
      async createIssue() {},
      listOpenIssues: async () => [],
      addLabels: async () => {},
      createComment: async () => {},
    };
    expect(await runPipeline({ ...ENV, GITHUB_TOKEN: token }, withAlerts(dataDir(), longUsd().fetch, leaky))).toBe(0);
    expect(out.join("\n")).not.toContain(token);
  });
});

describe("runPipeline: overdue marker-owed issues (Story 2.16)", () => {
  // NOW is 2026-11-27 in Istanbul: Rate Date 2026-11-19 is 8 days back (overdue), 2026-11-20 is 7 (on time).
  const issues = [
    { number: 1, title: "Marker owed: TCMB rate decision 2026-11-19", labels: ["marker-owed"], createdAt: "2026-11-19T12:00:00Z" },
    { number: 2, title: "Marker owed: USD/TRY 2026-11-20", labels: ["marker-owed"], createdAt: "2026-11-20T15:00:00Z" },
  ];

  /** An in-memory GitHub with two open issues; every overdue call recorded; `fail` makes the list throw. */
  function overdueGitHub(fail = false) {
    const calls: string[] = [];
    const client: GitHubClient = {
      listIssueTitles: async () => [],
      createIssue: async () => {},
      async listOpenIssues(label) {
        calls.push(`list ${label}`);
        if (fail) throw new Error("GitHub GET /repos/o/r/issues: HTTP 502");
        return issues;
      },
      async addLabels(n, labels) {
        calls.push(`label #${n} ${labels.join(",")}`);
      },
      async createComment(n) {
        calls.push(`comment #${n}`);
      },
    };
    return { client, calls };
  }

  it("runs once after a written run (alerts off) without changing the exit code", async () => {
    const gh = overdueGitHub();
    expect(await runPipeline(ENV, { ...deps(dataDir(), fixtureFetch().fetch), github: gh.client })).toBe(0);
    expect(out.join("\n")).toMatch(/wrote 23 files/);
    expect(gh.calls).toEqual(["list marker-owed", "label #1 overdue", "comment #1"]);
  });

  it("runs once after a rejected run, which still exits 1", async () => {
    const dir = dataDir();
    const gh = overdueGitHub();
    const jump = fixtureFetch(editSeries("GBP", (field) => [
      { Tarih: "26-11-2026", [field]: "50" },
      { Tarih: "27-11-2026", [field]: "61" },
    ]));
    expect(await runPipeline(ENV, { ...deps(dir, jump.fetch), github: gh.client })).toBe(1);
    expect(readdirSync(dir)).toEqual(["calendar"]);
    expect(gh.calls).toEqual(["list marker-owed", "label #1 overdue", "comment #1"]);
  });

  it("runs after an unchanged run and when nothing new is available", async () => {
    const dir = dataDir();
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch))).toBe(0);
    const gh = overdueGitHub();
    expect(await runPipeline(ENV, { ...deps(dir, fixtureFetch().fetch), github: gh.client })).toBe(0);
    expect(out.join("\n")).toMatch(/no new data/);
    expect(gh.calls.filter((c) => c.startsWith("list"))).toHaveLength(1);
    const down = (async () => new Response("down", { status: 503 })) as typeof fetch;
    const gh2 = overdueGitHub();
    expect(await runPipeline(ENV, { ...deps(dataDir(), down), github: gh2.client })).toBe(0);
    expect(out.join("\n")).toMatch(/no complete stored data to fall back on/);
    expect(gh2.calls).toEqual(["list marker-owed", "label #1 overdue", "comment #1"]);
  });

  it("a GitHub failure is logged and the exit code is unchanged (0 and 1)", async () => {
    expect(await runPipeline(ENV, { ...deps(dataDir(), fixtureFetch().fetch), github: overdueGitHub(true).client })).toBe(0);
    expect(out.join("\n")).toMatch(/overdue check failed \(the refresh is unaffected\): .*HTTP 502/);
    const jump = fixtureFetch(editSeries("GBP", (field) => [
      { Tarih: "26-11-2026", [field]: "50" },
      { Tarih: "27-11-2026", [field]: "61" },
    ]));
    expect(await runPipeline(ENV, { ...deps(dataDir(), jump.fetch), github: overdueGitHub(true).client })).toBe(1);
  });

  it("no client: skipped with one log line", async () => {
    expect(await runPipeline(ENV, deps(dataDir(), fixtureFetch().fetch))).toBe(0);
    expect(out.filter((l) => l.includes("overdue check skipped"))).toHaveLength(1);
  });

  it("does not run when another run holds the lock", async () => {
    const dir = dataDir();
    writeFileSync(join(dir, ".pipeline.lock"), "");
    const gh = overdueGitHub();
    expect(await runPipeline(ENV, { ...deps(dir, fixtureFetch().fetch), github: gh.client })).toBe(1);
    expect(gh.calls).toEqual([]);
  });
});

describe("runPipeline: marker-owed alerts for passed calendar events (Story 4.7)", () => {
  // NOW is 2026-11-27 in Istanbul: 2026-11-03 and 2026-11-20 have passed, 2026-11-27 is today, 2026-10-27 is 31 days back.
  const TCMB_URL = "https://www.tcmb.gov.tr/wps/wcm/connect/tr/tcmb+tr/main+menu/duyurular/takvim";
  const TUIK_URL = "https://www.tuik.gov.tr/Kurumsal/Veri_Takvimi";
  const calendar = [
    { id: "tcmb-decision-2026-10-27", type: "tcmb-decision", date: "2026-10-27", officialUrl: TCMB_URL },
    { id: "cpi-release-2026-11-03", type: "cpi-release", date: "2026-11-03", officialUrl: TUIK_URL },
    { id: "tcmb-decision-2026-11-20", type: "tcmb-decision", date: "2026-11-20", officialUrl: TCMB_URL },
    { id: "tcmb-decision-2026-11-27", type: "tcmb-decision", date: "2026-11-27", officialUrl: TCMB_URL },
  ];
  const calendarText = `${JSON.stringify(calendar, null, 2)}\n`;
  const withCalendar = () => {
    const dir = dataDir();
    writeFileSync(join(dir, "calendar", "events.json"), calendarText);
    return dir;
  };

  /** An in-memory GitHub remembering created issues; `fail` makes every call throw. */
  function calendarGitHub(fail = false) {
    const created: { title: string; body: string }[] = [];
    const client: GitHubClient = {
      async listIssueTitles() {
        if (fail) throw new Error("GitHub GET /repos/o/r/issues: HTTP 503");
        return created.map((c) => c.title);
      },
      async createIssue({ title, body }) {
        if (fail) throw new Error("GitHub POST /repos/o/r/issues: HTTP 503");
        created.push({ title, body });
      },
      listOpenIssues: async () => [],
      addLabels: async () => {},
      createComment: async () => {},
    };
    return { client, created };
  }

  /** An Events dir with `id`: published (EN fact-checked and language-reviewed) or, with `published: false`, a draft. */
  function publishedEvent(id: string, rateDate: string, published = true): string {
    const events = tempDir();
    mkdirSync(join(events, id));
    writeFileSync(
      join(events, id, "meta.yaml"),
      [
        "type: tcmb-decision",
        "scope: lira-wide",
        `date: "${rateDate}"`,
        `rateDate: "${rateDate}"`,
        "causeUnclear: true",
        "sources:",
        "  - id: off",
        "    kind: official",
        '    title: "Synthetic"',
        `    url: "${TCMB_URL}"`,
        '    accessed: "2026-11-25"',
        "",
      ].join("\n"),
    );
    const flag = String(published);
    writeFileSync(join(events, id, "en.md"), `---\ntitle: "Synthetic"\nfactChecked: ${flag}\nlanguageReviewed: ${flag}\n---\n\nBody.\n`);
    return events;
  }

  it("opens one issue per passed entry in the 30-day window while MARKER_ALERTS_FROM is null; a rerun opens none", async () => {
    const dir = withCalendar();
    const gh = calendarGitHub();
    const run = () => runPipeline(ENV, { ...deps(dir, fixtureFetch().fetch), github: gh.client, eventsDir: tempDir(), markerAlertsFrom: null });
    expect(await run()).toBe(0);
    expect(gh.created.map((c) => c.title)).toEqual(["Marker owed: cpi-release-2026-11-03", "Marker owed: tcmb-decision-2026-11-20"]);
    expect(gh.created[1]!.body).toContain("**Target date:** 2026-11-27");
    expect(out.filter((l) => l.includes("marker-owed alerts are off"))).toHaveLength(1);
    expect(readFileSync(join(dir, "calendar", "events.json"), "utf8")).toBe(calendarText);
    out = [];
    expect(await run()).toBe(0);
    expect(out.join("\n")).toMatch(/no new data/);
    expect(gh.created).toHaveLength(2);
    expect(readFileSync(join(dir, "calendar", "events.json"), "utf8")).toBe(calendarText);
  });

  it("a published Event with the calendar id clears the debt", async () => {
    const gh = calendarGitHub();
    const events = publishedEvent("tcmb-decision-2026-11-20", "2026-11-20");
    expect(await runPipeline(ENV, { ...deps(withCalendar(), fixtureFetch().fetch), github: gh.client, eventsDir: events, markerAlertsFrom: null })).toBe(0);
    expect(gh.created.map((c) => c.title)).toEqual(["Marker owed: cpi-release-2026-11-03"]);
  });

  it("a draft Event with the calendar id does not clear the debt", async () => {
    const gh = calendarGitHub();
    const events = publishedEvent("tcmb-decision-2026-11-20", "2026-11-20", false);
    expect(await runPipeline(ENV, { ...deps(withCalendar(), fixtureFetch().fetch), github: gh.client, eventsDir: events, markerAlertsFrom: null })).toBe(0);
    expect(gh.created.map((c) => c.title)).toEqual(["Marker owed: cpi-release-2026-11-03", "Marker owed: tcmb-decision-2026-11-20"]);
  });

  it("runs after an unchanged run too", async () => {
    const dir = withCalendar();
    expect(await runPipeline(ENV, { ...deps(dir, fixtureFetch().fetch), github: null, markerAlertsFrom: null })).toBe(0);
    out = [];
    const gh = calendarGitHub();
    expect(await runPipeline(ENV, { ...deps(dir, fixtureFetch().fetch), github: gh.client, eventsDir: tempDir(), markerAlertsFrom: null })).toBe(0);
    expect(out.join("\n")).toMatch(/no new data/);
    expect(gh.created.map((c) => c.title)).toEqual(["Marker owed: cpi-release-2026-11-03", "Marker owed: tcmb-decision-2026-11-20"]);
  });

  it("an invalid calendar: one skip line, no issue, exit 0", async () => {
    const dir = dataDir();
    writeFileSync(join(dir, "calendar", "events.json"), '[{"id":"x"}]\n');
    const gh = calendarGitHub();
    expect(await runPipeline(ENV, { ...deps(dir, fixtureFetch().fetch), github: gh.client, eventsDir: tempDir(), markerAlertsFrom: null })).toBe(0);
    expect(gh.created).toEqual([]);
    expect(out.filter((l) => l.includes("calendar marker-owed alerts skipped: calendar/events.json is missing or invalid"))).toHaveLength(1);
  });

  it("GitHub throwing: logged, exit 0 and the data still written", async () => {
    const dir = withCalendar();
    const gh = calendarGitHub(true);
    expect(await runPipeline(ENV, { ...deps(dir, fixtureFetch().fetch), github: gh.client, eventsDir: tempDir(), markerAlertsFrom: null })).toBe(0);
    expect(out.join("\n")).toMatch(/wrote 23 files/);
    expect(readdirSync(dir).sort()).toEqual(["calendar", "derived", "latest.json", "meta.json", "rates", "series"]);
    expect(out.join("\n")).toMatch(/calendar marker-owed alerts failed \(the refresh is unaffected\): .*HTTP 503/);
  });

  it("without a client: one skip line; without a calendar: nothing opened", async () => {
    expect(await runPipeline(ENV, { ...deps(withCalendar(), fixtureFetch().fetch), github: null, markerAlertsFrom: null })).toBe(0);
    expect(out.filter((l) => l.includes("calendar marker-owed alerts skipped: no GitHub client"))).toHaveLength(1);
    out = [];
    const dir = dataDir();
    rmSync(join(dir, "calendar", "events.json"));
    const gh = calendarGitHub();
    expect(await runPipeline(ENV, { ...deps(dir, fixtureFetch().fetch), github: gh.client, eventsDir: tempDir(), markerAlertsFrom: null })).toBe(0);
    expect(gh.created).toEqual([]);
    expect(out.filter((l) => l.includes("calendar marker-owed alerts skipped: calendar/events.json is missing or invalid"))).toHaveLength(1);
  });
});
