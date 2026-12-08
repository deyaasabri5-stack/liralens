import { spawnSync } from "node:child_process";
import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkFreshness } from "../../pipeline/check-freshness";
import { quotedCurrencies } from "../../src/lib/currencies";
import { dataDirWithCalendars } from "./pipeline-helpers";

// Story 1.19: the final job of the daily refresh fails when any direct EVDS pair missed 2+ EVDS days.

// `registry.empty` makes quotedCurrencies() return no currencies (the "nothing to judge" case).
const registry = vi.hoisted(() => ({ empty: false }));
vi.mock("../../src/lib/currencies.ts", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../../src/lib/currencies.ts")>();
  return { ...orig, quotedCurrencies: () => (registry.empty ? [] : orig.quotedCurrencies()) };
});

const root = fileURLToPath(new URL("../..", import.meta.url));

const direct = quotedCurrencies().filter((c) => c.evdsSeries !== null);
const pegged = quotedCurrencies().filter((c) => c.evdsSeries === null);

const dirs: string[] = [];
afterEach(() => {
  registry.empty = false;
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

type PairMeta = { TCMB_EVDS?: string; ECB?: string };

/** A temp data dir with the real calendars and a meta.json giving every direct pair `evdsDate`, with `overrides` per pair. */
function dataDir(evdsDate: string, overrides: Record<string, PairMeta> = {}, meta?: string): string {
  const dir = dataDirWithCalendars();
  dirs.push(dir);
  const pairs: Record<string, PairMeta> = {};
  for (const c of direct) pairs[`${c.code}/TRY`] = { TCMB_EVDS: evdsDate };
  Object.assign(pairs, overrides);
  writeFileSync(join(dir, "meta.json"), meta ?? JSON.stringify({ generatedAt: "2026-11-27T15:00:00.000Z", pairs }));
  return dir;
}

/** Istanbul is UTC+3 all year. */
const istanbul = (local: string) => new Date(`${local}+03:00`);
/** Fri 2026-11-27 18:00 Istanbul. */
const FRI_EVENING = istanbul("2026-11-27T18:00:00");

describe("checkFreshness", () => {
  it("passes with one summary line when every pair has today's EVDS rate", () => {
    const r = checkFreshness(dataDir("2026-11-27"), FRI_EVENING);
    expect(r.exitCode).toBe(0);
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0]).toMatch(new RegExp(`all ${direct.length} direct TCMB EVDS pairs are fresh`));
  });

  it("passes with exactly 1 missed day", () => {
    expect(checkFreshness(dataDir("2026-11-26"), FRI_EVENING).exitCode).toBe(0);
  });

  it("fails with 2 missed days, naming pair, latest EVDS date and count", () => {
    const r = checkFreshness(dataDir("2026-11-27", { "KZT/TRY": { TCMB_EVDS: "2026-11-25" } }), FRI_EVENING);
    expect(r.exitCode).toBe(1);
    expect(r.lines).toEqual([
      "check-freshness: KZT/TRY is stale: latest TCMB EVDS Rate Date 2026-11-25, 2 EVDS publishing days missed (stale at 2)",
    ]);
  });

  it("lists every stale pair", () => {
    const r = checkFreshness(dataDir("2026-11-20"), FRI_EVENING);
    expect(r.exitCode).toBe(1);
    expect(r.lines).toHaveLength(direct.length);
    expect(r.lines.every((l) => /2026-11-20, 5 EVDS publishing days missed/.test(l))).toBe(true);
  });

  it("does not count weekends", () => {
    // Friday's rate on Monday morning: nothing missed yet; Monday evening: 1 missed.
    expect(checkFreshness(dataDir("2026-11-27"), istanbul("2026-11-30T10:00:00")).exitCode).toBe(0);
    expect(checkFreshness(dataDir("2026-11-27"), istanbul("2026-11-30T18:00:00")).exitCode).toBe(0);
    expect(checkFreshness(dataDir("2026-11-27"), istanbul("2026-12-01T18:00:00")).exitCode).toBe(1);
  });

  it("does not count Turkish holidays, half-day eves included (no TCMB bulletin on them)", () => {
    // 2026-10-28 (eve) and 2026-10-29 are TCMB holidays: from Tue 10-27, only Fri 10-30 is missed.
    expect(checkFreshness(dataDir("2026-10-27"), istanbul("2026-10-30T18:00:00")).exitCode).toBe(0);
    // From Mon 10-26, Tue 10-27 and Fri 10-30 are missed.
    expect(checkFreshness(dataDir("2026-10-26"), istanbul("2026-10-30T18:00:00")).exitCode).toBe(1);
  });

  it("counts today only after 16:30 Istanbul", () => {
    const dir = dataDir("2026-11-25");
    expect(checkFreshness(dir, istanbul("2026-11-27T16:30:00")).exitCode).toBe(0);
    const after = checkFreshness(dir, istanbul("2026-11-27T16:31:00"));
    expect(after.exitCode).toBe(1);
    expect(after.lines[0]).toMatch(/2 EVDS publishing days missed/);
  });

  it("judges a pair on its EVDS date even when a newer ECB date exists", () => {
    const r = checkFreshness(
      dataDir("2026-11-27", { "EUR/TRY": { TCMB_EVDS: "2026-11-24", ECB: "2026-11-27" } }),
      FRI_EVENING,
    );
    expect(r.exitCode).toBe(1);
    expect(r.lines).toEqual([
      "check-freshness: EUR/TRY is stale: latest TCMB EVDS Rate Date 2026-11-24, 3 EVDS publishing days missed (stale at 2)",
    ]);
  });

  it("fails when meta.json is missing", () => {
    const dir = dataDirWithCalendars();
    dirs.push(dir);
    const r = checkFreshness(dir, FRI_EVENING);
    expect(r.exitCode).toBe(1);
    expect(r.lines).toEqual(["check-freshness: data/meta.json is missing; run `npm run pipeline` and commit data/"]);
  });

  it("fails when meta.json is not JSON or does not match the schema", () => {
    expect(checkFreshness(dataDir("2026-11-27", {}, "{"), FRI_EVENING).lines).toEqual([
      "check-freshness: data/meta.json is not valid JSON",
    ]);
    expect(checkFreshness(dataDir("2026-11-27", {}, JSON.stringify({ pairs: {} })), FRI_EVENING).lines).toEqual([
      "check-freshness: data/meta.json does not match its schema",
    ]);
  });

  it("fails when the TCMB calendar is missing", () => {
    const dir = dataDir("2026-11-27");
    rmSync(join(dir, "calendar", "tcmb.json"));
    const r = checkFreshness(dir, FRI_EVENING);
    expect(r.exitCode).toBe(1);
    expect(r.lines[0]).toMatch(/data\/calendar\/tcmb\.json is missing/);
  });

  it("fails when a pair has no EVDS date (ECB only or absent)", () => {
    const meta = { "USD/TRY": { ECB: "2026-11-27" } };
    const dir = dataDir("2026-11-27", meta);
    const r = checkFreshness(dir, FRI_EVENING);
    expect(r.exitCode).toBe(1);
    expect(r.lines).toEqual(["check-freshness: USD/TRY has no TCMB EVDS Rate Date in data/meta.json"]);
  });

  it("fails when the calendar lacks a year in the span", () => {
    // A fixture calendar with 2027 only, so the test holds after real 2028 holidays are added.
    const dir = dataDir("2027-12-31");
    writeFileSync(join(dir, "calendar", "tcmb.json"), JSON.stringify([{ source: "TCMB_EVDS", year: 2027, holidays: [] }]));
    const r = checkFreshness(dir, istanbul("2028-01-04T18:00:00"));
    expect(r.exitCode).toBe(1);
    expect(r.lines).toHaveLength(direct.length);
    expect(r.lines[0]).toMatch(/cannot count missed days since 2027-12-31: No TCMB_EVDS holiday calendar entry for 2028/);
  });

  it("ignores pegged currencies (no EVDS series), whatever their dates", () => {
    expect(pegged.length).toBeGreaterThan(0);
    const old = Object.fromEntries(pegged.map((c) => [`${c.code}/TRY`, { ECB: "2026-01-05" }]));
    expect(checkFreshness(dataDir("2026-11-27", old), FRI_EVENING).exitCode).toBe(0);
    expect(checkFreshness(dataDir("2026-11-27"), FRI_EVENING).exitCode).toBe(0);
  });

  it("fails when no Launch Currency has an EVDS series", () => {
    const dir = dataDir("2026-11-27");
    registry.empty = true;
    const r = checkFreshness(dir, FRI_EVENING);
    expect(r.exitCode).toBe(1);
    expect(r.lines).toEqual([
      "check-freshness: no Launch Currency has an EVDS series; nothing to judge, so the check cannot pass",
    ]);
  });
});

describe("npm run check:freshness (CLI entry point)", () => {
  it("exits and prints exactly what checkFreshness(data/, now) returns", () => {
    const res = spawnSync(process.execPath, ["pipeline/check-freshness.ts"], { cwd: root, encoding: "utf8" });
    const expected = checkFreshness(join(root, "data"), new Date());
    expect(res.status, res.stdout + res.stderr).toBe(expected.exitCode);
    const [shown, silent] = expected.exitCode === 0 ? [res.stdout, res.stderr] : [res.stderr, res.stdout];
    expect(shown.trimEnd().split("\n")).toEqual(expected.lines);
    expect(silent).toBe("");
  });
});
