/**
 * Story 1.5: the ECB backup for missed EVDS days, end to end through runPipeline() with the
 * synthetic EVDS and ECB fixtures (no network).
 */
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { parseEcbCsv } from "../../pipeline/ecb";
import { roundValue } from "../../pipeline/fetch-evds";
import { runPipeline, type PipelineDeps } from "../../pipeline/run";
import { launchCurrencies } from "../../src/lib/currencies";
import { LatestFile, MetaFile, RatesFile, type Rate } from "../../src/lib/data/schemas";
import { ECB_FIXTURE, dataDirWithCalendars, fixtureFetch, isEcbUrl, snapshot } from "./pipeline-helpers";

// Every EVDS series verified, as after the live probe.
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

const ENV = { EVDS_KEY: "TESTKEY123" };
/** Istanbul is UTC+3 all year. */
const ist = (local: string) => new Date(`${local}+03:00`).toISOString();
const FILLED = ["EUR", "USD", "GBP", "JOD", "BHD", "OMR"];
const NOT_FILLED = ["AZN", "RUB", "KZT", "SAR", "AED", "QAR", "KWD"];

let out: string[];
beforeEach(() => {
  out = [];
});

function deps(dataDir: string, f: typeof fetch, now: string): PipelineDeps {
  return { fetch: f, now: () => new Date(now), dataDir, log: (s) => out.push(s), error: (s) => out.push(s) };
}

/**
 * EVDS fixtures with the given `DD-MM-YYYY` EVDS rows removed from every series. EVDS files each
 * bulletin under the next row's date, so removing rows 27 and 30 Nov removes the bulletins of 26 and 27 Nov.
 */
const evdsWithout =
  (...days: string[]) =>
  (_: string, body: { items: Record<string, unknown>[] }) => ({
    ...body,
    totalCount: undefined,
    items: body.items.filter((i) => !days.includes(String(i.Tarih))),
  });

const rates = (dir: string, code: string): Rate[] => RatesFile.parse(JSON.parse(readFileSync(join(dir, "rates", `${code}.json`), "utf8")));
const meta = (dir: string) => MetaFile.parse(JSON.parse(readFileSync(join(dir, "meta.json"), "utf8")));

/** The fixture's ECB value of `currency` per EUR on `date`. */
function ecb(currency: string, date: string): number {
  const o = parseEcbCsv(readFileSync(ECB_FIXTURE, "utf8"))!.find((x) => x.currency === currency && x.date === date);
  if (!o || o.value === null) throw new Error(`no fixture value for ${currency} ${date}`);
  return o.value;
}

/** Every written file passes its Zod schema. */
function expectValidFiles(dir: string): void {
  for (const c of launchCurrencies()) rates(dir, c.code);
  LatestFile.parse(JSON.parse(readFileSync(join(dir, "latest.json"), "utf8")));
  meta(dir);
}

describe("ECB backup for missed EVDS days", () => {
  it("two missed days (EVDS ends Wed, Fri 17:00): ECB fills Thu and Fri for EUR, USD, GBP, JOD, BHD and OMR only", async () => {
    const dir = dataDirWithCalendars();
    const f = fixtureFetch(evdsWithout("27-11-2026", "30-11-2026"));
    expect(await runPipeline(ENV, deps(dir, f.fetch, ist("2026-11-27T17:00:00")))).toBe(0);
    expectValidFiles(dir);
    expect(f.ecbCalls()).toHaveLength(1);
    expect(f.ecbCalls()[0]!.url).toContain("startPeriod=2026-11-26&endPeriod=2026-11-27");

    for (const date of ["2026-11-26", "2026-11-27"]) {
      const tryPerEur = ecb("TRY", date);
      expect(rates(dir, "EUR").find((r) => r.date === date)).toEqual({
        pair: "EUR/TRY",
        date,
        value: roundValue(tryPerEur),
        source: "ECB",
        method: "direct",
        series: "EXR.D.TRY.EUR.SP00.A",
      });
      for (const code of ["USD", "GBP"]) {
        expect(rates(dir, code).find((r) => r.date === date)).toEqual({
          pair: `${code}/TRY`,
          date,
          value: roundValue(tryPerEur / ecb(code, date)),
          source: "ECB",
          method: "derived",
          inputs: ["ECB:EUR/TRY", `ECB:EUR/${code}`],
        });
      }
      const usd = rates(dir, "USD").find((r) => r.date === date)!;
      for (const c of launchCurrencies().filter((x) => x.peg)) {
        expect(rates(dir, c.code).find((r) => r.date === date)).toEqual({
          pair: `${c.code}/TRY`,
          date,
          value: roundValue(usd.value / c.peg!.per),
          source: "ECB",
          method: "derived",
          inputs: ["USD/TRY", "ECB:EUR/TRY", "ECB:EUR/USD", `peg:${c.code}`],
        });
      }
    }
    for (const code of NOT_FILLED) {
      expect(rates(dir, code).every((r) => r.source === "TCMB_EVDS")).toBe(true);
      expect(rates(dir, code).at(-1)!.date).toBe("2026-11-25");
    }
    // Story 5.1: on days where USD/TRY and EUR/TRY are both ECB, the Lira Basket is an ECB Rate.
    for (const date of ["2026-11-26", "2026-11-27"]) {
      const usd = rates(dir, "USD").find((r) => r.date === date)!;
      const eur = rates(dir, "EUR").find((r) => r.date === date)!;
      expect(rates(dir, "BASKET").find((r) => r.date === date)).toEqual({
        pair: "BASKET/TRY",
        date,
        value: roundValue(0.5 * usd.value + 0.5 * eur.value),
        source: "ECB",
        method: "derived",
        inputs: ["ECB:USD/TRY", "ECB:EUR/TRY"],
      });
    }
    expect(meta(dir).pairs["BASKET/TRY"]).toEqual({ TCMB_EVDS: "2026-11-25", ECB: "2026-11-27" });

    const m = meta(dir);
    for (const code of FILLED) expect(m.pairs[`${code}/TRY`]).toEqual({ TCMB_EVDS: "2026-11-25", ECB: "2026-11-27" });
    for (const code of NOT_FILLED) expect(m.pairs[`${code}/TRY`]).toEqual({ TCMB_EVDS: "2026-11-25" });
    const latest = LatestFile.parse(JSON.parse(readFileSync(join(dir, "latest.json"), "utf8")));
    expect(latest["EUR/TRY"]!.latest.source).toBe("ECB");
    expect(latest["SAR/TRY"]!.latest.date).toBe("2026-11-25");
  });

  it("a later EVDS run replaces every ECB record it covers and recomputes the derived records", async () => {
    const dir = dataDirWithCalendars();
    await runPipeline(ENV, deps(dir, fixtureFetch(evdsWithout("27-11-2026", "30-11-2026")).fetch, ist("2026-11-27T17:00:00")));
    expect(rates(dir, "JOD").some((r) => r.source === "ECB")).toBe(true);

    const f = fixtureFetch();
    expect(await runPipeline(ENV, deps(dir, f.fetch, ist("2026-11-27T18:00:00")))).toBe(0);
    expect(f.ecbCalls()).toHaveLength(0);
    expectValidFiles(dir);
    for (const c of launchCurrencies()) {
      expect(rates(dir, c.code).every((r) => r.source === "TCMB_EVDS")).toBe(true);
      expect(meta(dir).pairs[`${c.code}/TRY`]).toEqual({ TCMB_EVDS: "2026-11-27" });
    }
    const usd = rates(dir, "USD");
    for (const c of launchCurrencies().filter((x) => x.peg)) {
      expect(rates(dir, c.code).find((r) => r.date === "2026-11-26")).toEqual({
        pair: `${c.code}/TRY`,
        date: "2026-11-26",
        value: roundValue(usd.find((r) => r.date === "2026-11-26")!.value / c.peg!.per),
        source: "TCMB_EVDS",
        method: "derived",
        inputs: ["USD/TRY", `peg:${c.code}`],
      });
    }
  });

  it("EVDS covering only some ECB days: no ECB record remains for a date EVDS covers", async () => {
    const dir = dataDirWithCalendars();
    await runPipeline(ENV, deps(dir, fixtureFetch(evdsWithout("27-11-2026", "30-11-2026")).fetch, ist("2026-11-27T17:00:00")));
    // EVDS now has Thursday, still not Friday.
    expect(await runPipeline(ENV, deps(dir, fixtureFetch(evdsWithout("30-11-2026")).fetch, ist("2026-11-27T17:30:00")))).toBe(0);
    for (const code of FILLED) {
      const series = rates(dir, code);
      expect(series.find((r) => r.date === "2026-11-26")!.source).toBe("TCMB_EVDS");
      expect(series.find((r) => r.date === "2026-11-27")!.source).toBe("ECB");
      expect(meta(dir).pairs[`${code}/TRY`]).toEqual({ TCMB_EVDS: "2026-11-26", ECB: "2026-11-27" });
    }
  });

  it("a missed TCMB day that is a TARGET holiday gets no ECB record", async () => {
    const dir = dataDirWithCalendars();
    // The recorded ECB answer ends on 2026-12-07, so made-up rows (values near the recorded ones) stand
    // in for 24 and 28 December. A bogus 2026-12-25 row proves the date is filtered by the TARGET
    // calendar, not by the reply.
    const row = (cur: string, date: string, v: string) => `EXR.D.${cur}.EUR.SP00.A,D,${cur},EUR,SP00,A,${date},${v}\r\n`;
    const extra = ["2026-12-24", "2026-12-25", "2026-12-28"].map((d) => row("TRY", d, "55.4") + row("USD", d, "1.08") + row("GBP", d, "0.834")).join("");
    const f = fixtureFetch(undefined, (csv) => (csv === null ? null : `${csv}${extra}`));
    expect(await runPipeline(ENV, deps(dir, f.fetch, ist("2026-12-28T17:00:00")))).toBe(0);
    expectValidFiles(dir);
    for (const code of FILLED) {
      const dates = rates(dir, code).map((r) => r.date);
      expect(dates).not.toContain("2026-12-25");
      expect(dates).toContain("2026-12-24");
      expect(dates).toContain("2026-12-28");
    }
  });

  it("asks nothing of the ECB for currencies with ecbFallback none, and when nothing is missed", async () => {
    const dir = dataDirWithCalendars();
    const f = fixtureFetch();
    // EVDS is current (Fri rate, Fri 18:00), then Monday before 16:30.
    expect(await runPipeline(ENV, deps(dir, f.fetch, ist("2026-11-27T18:00:00")))).toBe(0);
    expect(await runPipeline(ENV, deps(dir, f.fetch, ist("2026-11-30T16:00:00")))).toBe(0);
    expect(f.ecbCalls()).toHaveLength(0);
    expect(f.calls.length).toBeGreaterThan(0);
    for (const c of launchCurrencies()) expect(meta(dir).pairs[`${c.code}/TRY`]).toEqual({ TCMB_EVDS: "2026-11-27" });
  });

  it("only SAR missed (ecbFallback none): no SAR record added and no ECB request", async () => {
    const dir = dataDirWithCalendars();
    // EVDS 30 Nov holds the bulletin of Fri 27 Nov.
    const f = fixtureFetch((series, body) => (series === "TP.DK.SAR.A" ? evdsWithout("30-11-2026")(series, body) : body));
    expect(await runPipeline(ENV, deps(dir, f.fetch, ist("2026-11-27T17:00:00")))).toBe(0);
    expect(f.ecbCalls()).toHaveLength(0);
    expect(rates(dir, "SAR").at(-1)!.date).toBe("2026-11-26");
    expect(meta(dir).pairs["SAR/TRY"]).toEqual({ TCMB_EVDS: "2026-11-26" });
  });

  it("EVDS down, ECB up: keeps the stored EVDS records and fills the missed days from the ECB", async () => {
    const dir = dataDirWithCalendars();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch, ist("2026-11-27T18:00:00")));
    const storedSar = readFileSync(join(dir, "rates", "SAR.json"), "utf8");
    const storedUsd = rates(dir, "USD");
    const storedOutlooks = snapshot(join(dir, "derived"), { accept: (n) => n.startsWith("outlook-") });
    expect(Object.keys(storedOutlooks).sort()).toEqual(["outlook-basket.json", "outlook-eur.json", "outlook-gbp.json", "outlook-usd.json"]);

    const ok = fixtureFetch();
    const evdsDown = (async (input: string | URL | Request, init?: RequestInit) =>
      String(input).includes("evds") ? new Response("down", { status: 503 }) : ok.fetch(input, init)) as typeof fetch;
    expect(await runPipeline(ENV, deps(dir, evdsDown, ist("2026-12-01T17:00:00")))).toBe(0);
    expect(out.join("\n")).toMatch(/EVDS unavailable \(.*HTTP 503.*\); keeping the stored EVDS records/);
    expectValidFiles(dir);
    expect(readFileSync(join(dir, "rates", "SAR.json"), "utf8")).toBe(storedSar);
    const usd = rates(dir, "USD");
    expect(usd.slice(0, storedUsd.length)).toEqual(storedUsd);
    expect(usd.slice(storedUsd.length).map((r) => `${r.date} ${r.source}`)).toEqual(["2026-11-30 ECB", "2026-12-01 ECB"]);
    for (const code of FILLED) expect(meta(dir).pairs[`${code}/TRY`]).toEqual({ TCMB_EVDS: "2026-11-27", ECB: "2026-12-01" });
    // Story 5.3: the stored Outlook files are kept byte-identical, with one log line.
    expect(snapshot(join(dir, "derived"), { accept: (n) => n.startsWith("outlook-") })).toEqual(storedOutlooks);
    expect(out.filter((l) => /stored Outlook files are kept unchanged/.test(l))).toHaveLength(1);
  });

  it("both down: exit 0, data/ unchanged, reasons logged", async () => {
    const dir = dataDirWithCalendars();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch, ist("2026-11-27T18:00:00")));
    const before = snapshot(dir, { dirs: true });
    const down = (async () => new Response("down", { status: 503 })) as typeof fetch;
    out = [];
    expect(await runPipeline(ENV, deps(dir, down, ist("2026-12-01T17:00:00")))).toBe(0);
    expect(snapshot(dir, { dirs: true })).toEqual(before);
    const logs = out.join("\n");
    expect(logs).toMatch(/EVDS unavailable/);
    expect(logs).toMatch(/ECB unavailable \(ECB: HTTP 503/);
    expect(logs).toMatch(/nothing written, data\/ is unchanged/);
  });

  it("ECB down, EVDS up: writes the EVDS data and keeps stored ECB records it does not cover", async () => {
    const dir = dataDirWithCalendars();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch, ist("2026-11-30T17:00:00")));
    expect(rates(dir, "EUR").at(-1)).toMatchObject({ date: "2026-11-30", source: "ECB" });
    // Next day: EVDS still ends Friday (the shrink guard ignores the stored ECB Monday), the ECB is down.
    const f = fixtureFetch(undefined, () => new Response("down", { status: 503 }));
    expect(await runPipeline(ENV, deps(dir, f.fetch, ist("2026-12-01T17:00:00")))).toBe(0);
    expect(out.join("\n")).toMatch(/ECB unavailable/);
    expect(rates(dir, "EUR").at(-1)).toMatchObject({ date: "2026-11-30", source: "ECB" });
    expect(meta(dir).pairs["EUR/TRY"]).toEqual({ TCMB_EVDS: "2026-11-27", ECB: "2026-11-30" });
  });

  it("an ECB client 4xx: EVDS data still written, status printed, then exit 1", async () => {
    for (const status of [400, 401, 403]) {
      const dir = dataDirWithCalendars();
      out = [];
      const f = fixtureFetch(undefined, () => new Response("Forbidden", { status }));
      expect(await runPipeline(ENV, deps(dir, f.fetch, ist("2026-12-01T17:00:00")))).toBe(1);
      expect(out.join("\n")).toMatch(new RegExp(`ECB backup skipped: ECB: HTTP ${status}`));
      expectValidFiles(dir);
      for (const c of launchCurrencies()) expect(meta(dir).pairs[`${c.code}/TRY`]).toEqual({ TCMB_EVDS: "2026-11-27" });
    }
  });

  it("an ECB 404 (no data yet): EVDS written, days unfilled, exit 0", async () => {
    const dir = dataDirWithCalendars();
    const f = fixtureFetch(undefined, () => null);
    expect(await runPipeline(ENV, deps(dir, f.fetch, ist("2026-12-01T17:00:00")))).toBe(0);
    expect(f.ecbCalls()).toHaveLength(1);
    expectValidFiles(dir);
    for (const c of launchCurrencies()) expect(meta(dir).pairs[`${c.code}/TRY`]).toEqual({ TCMB_EVDS: "2026-11-27" });
  });

  it("a calendar lacking a year skips the ECB backup but still writes the EVDS data", async () => {
    const dir = dataDirWithCalendars();
    writeFileSync(join(dir, "calendar", "target.json"), '[{ "source": "ECB", "year": 2027, "holidays": [] }]\n');
    const f = fixtureFetch();
    expect(await runPipeline(ENV, deps(dir, f.fetch, ist("2026-12-01T17:00:00")))).toBe(0);
    expect(out.join("\n")).toMatch(/ECB backup skipped: No ECB holiday calendar entry for 2026/);
    expect(f.ecbCalls()).toHaveLength(0);
    expectValidFiles(dir);
    for (const c of launchCurrencies()) expect(meta(dir).pairs[`${c.code}/TRY`]).toEqual({ TCMB_EVDS: "2026-11-27" });
  });

  it("never replaces a stored ECB record with a newer ECB value", async () => {
    const dir = dataDirWithCalendars();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch, ist("2026-11-30T17:00:00")));
    const storedMonday = rates(dir, "EUR").find((r) => r.date === "2026-11-30")!;
    // The ECB now reports a different TRY rate for Monday; Tuesday is new.
    const revised = fixtureFetch(undefined, (csv) => csv && csv.replace(/(EXR\.D\.TRY\.EUR\.SP00\.A,D,TRY,EUR,SP00,A,2026-11-30,)[\d.]+/, "$150.5"));
    expect(await runPipeline(ENV, deps(dir, revised.fetch, ist("2026-12-01T17:00:00")))).toBe(0);
    expect(rates(dir, "EUR").find((r) => r.date === "2026-11-30")).toEqual(storedMonday);
    expect(rates(dir, "EUR").at(-1)).toMatchObject({ date: "2026-12-01", source: "ECB" });
  });

  it("ECB partial data (USD missing for a date): EUR and GBP filled, USD and the pegs not", async () => {
    const dir = dataDirWithCalendars();
    const f = fixtureFetch(undefined, (csv) => csv && csv.replace(/EXR\.D\.USD\.EUR\.SP00\.A,D,USD,EUR,SP00,A,2026-11-30,[\d.]+\r\n/, ""));
    expect(await runPipeline(ENV, deps(dir, f.fetch, ist("2026-11-30T17:00:00")))).toBe(0);
    expectValidFiles(dir);
    for (const code of ["EUR", "GBP"]) expect(rates(dir, code).at(-1)).toMatchObject({ date: "2026-11-30", source: "ECB" });
    for (const code of ["USD", "JOD", "BHD", "OMR"]) {
      expect(rates(dir, code).at(-1)).toMatchObject({ date: "2026-11-27", source: "TCMB_EVDS" });
      expect(meta(dir).pairs[`${code}/TRY`]).toEqual({ TCMB_EVDS: "2026-11-27" });
    }
  });

  it("EVDS down with incomplete stored data: exit 0, nothing written, reason logged", async () => {
    const dir = dataDirWithCalendars();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch, ist("2026-11-27T18:00:00")));
    rmSync(join(dir, "rates", "SAR.json"));
    const before = snapshot(dir, { dirs: true });
    const ok = fixtureFetch();
    const evdsDown = (async (input: string | URL | Request, init?: RequestInit) =>
      isEcbUrl(String(input)) ? ok.fetch(input, init) : new Response("down", { status: 503 })) as typeof fetch;
    out = [];
    expect(await runPipeline(ENV, deps(dir, evdsDown, ist("2026-12-01T17:00:00")))).toBe(0);
    expect(snapshot(dir, { dirs: true })).toEqual(before);
    expect(out.join("\n")).toMatch(/no complete stored data/);
  });

  it("is byte-identical on a re-run with the same ECB fill", async () => {
    const dir = dataDirWithCalendars();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch, ist("2026-12-01T17:00:00")));
    const first = snapshot(dir);
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch, ist("2026-12-01T18:37:00")))).toBe(0);
    expect(snapshot(dir)).toEqual(first);
    expect(out.join("\n")).toMatch(/no new data/);
  });

  it("refuses when a stored rates file is not valid", async () => {
    const dir = dataDirWithCalendars();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch, ist("2026-11-27T18:00:00")));
    writeFileSync(join(dir, "rates", "KWD.json"), "[]\n");
    out = [];
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch, ist("2026-11-27T18:00:00")))).toBe(1);
    expect(out.join("\n")).toMatch(/KWD\/TRY -: stored rates\/KWD\.json does not match its schema/);
  });

  it("refuses when a stored rates file holds the wrong pair", async () => {
    const dir = dataDirWithCalendars();
    await runPipeline(ENV, deps(dir, fixtureFetch().fetch, ist("2026-11-27T18:00:00")));
    writeFileSync(join(dir, "rates", "KWD.json"), readFileSync(join(dir, "rates", "QAR.json"), "utf8"));
    const before = snapshot(dir, { dirs: true });
    out = [];
    expect(await runPipeline(ENV, deps(dir, fixtureFetch().fetch, ist("2026-11-27T18:00:00")))).toBe(1);
    expect(out.join("\n")).toMatch(/KWD\/TRY -: stored rates\/KWD\.json holds QAR\/TRY/);
    expect(snapshot(dir, { dirs: true })).toEqual(before);
  });
});
