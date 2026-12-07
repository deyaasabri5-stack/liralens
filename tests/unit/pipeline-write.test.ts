import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { acquireLock, canonicalRate, isUnchanged, leftoverStaging, serialize, writeDataAtomic } from "../../pipeline/write";
import { snapshot as snap, tempDir } from "./pipeline-helpers";

const snapshot = (dir: string) => snap(dir, { dirs: true });

const root = fileURLToPath(new URL("../..", import.meta.url));

describe("serialize", () => {
  it("is 2-space JSON with a trailing newline", () => {
    expect(serialize({ a: [1] })).toBe('{\n  "a": [\n    1\n  ]\n}\n');
  });

  it("puts Rate keys in canonical order whatever the input order", () => {
    const r = canonicalRate({ series: "S", method: "direct", source: "TCMB_EVDS", value: 1, date: "2026-11-27", pair: "USD/TRY" });
    expect(Object.keys(r)).toEqual(["pair", "date", "value", "source", "method", "series"]);
  });
});

describe("writeDataAtomic", () => {
  it("replaces its files one by one, removes only stale registry rate files, leaves the rest alone", () => {
    const dir = tempDir();
    mkdirSync(join(dir, "calendar"));
    writeFileSync(join(dir, "calendar", "tcmb.json"), "keep\n");
    mkdirSync(join(dir, "rates"));
    writeFileSync(join(dir, "rates", "GEL.json"), "stale registry currency\n");
    writeFileSync(join(dir, "rates", "BASKET.json"), "stale registry entry (the Lira Basket)\n");
    writeFileSync(join(dir, "rates", "XAU.json"), "not ours\n");
    writeFileSync(join(dir, "rates", "notes.txt"), "not ours\n");
    writeFileSync(join(dir, "latest.json"), "old\n");

    const files = new Map([
      ["rates/USD.json", "a\n"],
      ["latest.json", "new\n"],
      ["meta.json", "meta\n"],
    ]);
    expect(isUnchanged(dir, files)).toBe(false);
    writeDataAtomic(dir, files);
    expect(readdirSync(dir).sort()).toEqual(["calendar", "latest.json", "meta.json", "rates"]);
    expect(readdirSync(join(dir, "rates")).sort()).toEqual(["USD.json", "XAU.json", "notes.txt"]);
    expect(readFileSync(join(dir, "latest.json"), "utf8")).toBe("new\n");
    expect(readFileSync(join(dir, "calendar", "tcmb.json"), "utf8")).toBe("keep\n");
    expect(isUnchanged(dir, files)).toBe(true);
    expect(isUnchanged(dir, new Map(files).set("rates/EUR.json", "b\n"))).toBe(false);
    writeFileSync(join(dir, "rates", "EUR.json"), "stale\n");
    expect(isUnchanged(dir, files)).toBe(false);
  });

  it("restores the old state when a swap fails part-way", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "latest.json"), "old latest\n");
    mkdirSync(join(dir, "rates"));
    writeFileSync(join(dir, "rates", "USD.json"), "old\n");
    writeFileSync(join(dir, "rates", "GEL.json"), "stale\n");
    const before = snapshot(dir);

    const files = new Map([
      ["latest.json", "new\n"],
      ["meta.json", "meta\n"],
      ["rates/EUR.json", "e\n"],
      ["rates/USD.json", "u\n"],
    ]);
    // Swaps run in sorted order, then stale removals; fail on the last new file.
    const failing = (from: string, to: string) => {
      if (from.endsWith(join("new", "rates", "USD.json"))) throw new Error("disk full");
      renameSync(from, to);
    };
    expect(() => writeDataAtomic(dir, files, failing)).toThrow("disk full");
    expect(snapshot(dir)).toEqual(before);
  });

  it("a clean rollback leaves no staging; leftoverStaging finds one left by an interrupted write", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "latest.json"), "old\n");
    const failing = (from: string, to: string) => {
      if (from.endsWith(join("new", "meta.json"))) throw new Error("boom");
      renameSync(from, to);
    };
    expect(() => writeDataAtomic(dir, new Map([["latest.json", "n\n"], ["meta.json", "m\n"]]), failing)).toThrow("boom");
    expect(leftoverStaging(dir)).toEqual([]);
    mkdirSync(join(dir, ".staging-abc"));
    expect(leftoverStaging(dir)).toEqual([".staging-abc"]);
  });

  it("takes an exclusive lock and releases it", () => {
    const dir = tempDir();
    const release = acquireLock(dir);
    expect(readdirSync(dir)).toEqual([".pipeline.lock"]);
    expect(() => acquireLock(dir)).toThrow(/another pipeline run is in progress/);
    release();
    expect(readdirSync(dir)).toEqual([]);
    acquireLock(dir)();
  });

  it("leaves data untouched and no staging behind when staging fails", () => {
    const dir = tempDir();
    writeFileSync(join(dir, "latest.json"), "old latest\n");
    const before = snapshot(dir);
    // A path that is both a file and a directory cannot be staged.
    expect(() => writeDataAtomic(dir, new Map([["x", "1"], ["x/y", "2"]]))).toThrow();
    expect(snapshot(dir)).toEqual(before);
  });

  it("only pipeline/write.ts writes files in pipeline/ and src/", () => {
    const res = spawnSync("grep", ["-rln", "writeFile", "pipeline", "src"], { cwd: root, encoding: "utf8" });
    expect(res.stdout.trim().split("\n")).toEqual(["pipeline/write.ts"]);
  });
});
