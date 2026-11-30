/**
 * Deterministic serialisation and the all-or-nothing write of `data/` (Story 1.4).
 *
 * This is the only module that writes files into `data/`, and only `run.ts` calls it.
 * Plain, erasable TypeScript only: Node runs pipeline files with built-in type stripping.
 */
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { isCurrencyCode } from "../src/lib/currencies.ts";
import type { Rate } from "../src/lib/data/schemas.ts";

/** Deterministic JSON: 2-space indent and a trailing newline. Key order is the caller's insertion order. */
export function serialize(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** A Rate with its keys in the canonical order (pair, date, value, source, method, inputs, series). */
export function canonicalRate(r: Rate): Rate {
  const out: Rate = { pair: r.pair, date: r.date, value: r.value, source: r.source, method: r.method };
  if (r.inputs !== undefined) out.inputs = [...r.inputs];
  if (r.series !== undefined) out.series = r.series;
  return out;
}

/**
 * The files the pipeline writes, as `relative path → content` (`rates/{CODE}.json`, `latest.json`,
 * `meta.json`). Each is replaced on its own; nothing else in `data/` is touched, except that
 * `rates/{CODE}.json` files of registry currencies the run no longer produces are removed.
 */
export type DataFiles = ReadonlyMap<string, string>;

export const LOCK_FILE = ".pipeline.lock";
export const STAGING_PREFIX = ".staging-";

/** Existing `rates/{CODE}.json` files of registry currencies that `files` does not include. */
export function staleRateFiles(dataDir: string, files: DataFiles): string[] {
  const dir = join(dataDir, "rates");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json") && isCurrencyCode(name.slice(0, -".json".length)))
    .map((name) => `rates/${name}`)
    .filter((path) => !files.has(path))
    .sort();
}

/** True when every file in `files` already exists with the same bytes and no stale rate file remains. */
export function isUnchanged(dataDir: string, files: DataFiles): boolean {
  if (staleRateFiles(dataDir, files).length > 0) return false;
  for (const [path, content] of files) {
    const full = join(dataDir, path);
    if (!existsSync(full) || readFileSync(full, "utf8") !== content) return false;
  }
  return true;
}

/** Staging directories left in `dataDir` by an interrupted write (they may hold the only backup). */
export function leftoverStaging(dataDir: string): string[] {
  if (!existsSync(dataDir)) return [];
  return readdirSync(dataDir).filter((name) => name.startsWith(STAGING_PREFIX)).sort();
}

/**
 * Takes the exclusive pipeline lock (`data/.pipeline.lock`, created with "wx"). Returns the release
 * function; throws when another run holds the lock (or a crashed run left it behind).
 */
export function acquireLock(dataDir: string): () => void {
  mkdirSync(dataDir, { recursive: true });
  const path = join(dataDir, LOCK_FILE);
  let fd: number;
  try {
    fd = openSync(path, "wx");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error(`${path} exists: another pipeline run is in progress. If none is, a run crashed; delete the lock file and re-run.`);
    }
    throw e;
  }
  closeSync(fd);
  return () => rmSync(path, { force: true });
}

/**
 * Writes `files` into `dataDir` all-or-nothing: everything is first written to a staging directory
 * inside `dataDir` (same file system, so renames are atomic), then each file is swapped in by rename
 * and stale registry rate files are moved out. If any step fails, completed steps are undone from
 * their backups and the error is rethrown, so `dataDir` ends up either fully old or fully new. If an
 * undo fails, the staging directory (with the backups) is kept and the next run refuses to start.
 * `rename` is injectable only so tests can force a failure part-way.
 */
export function writeDataAtomic(dataDir: string, files: DataFiles, rename: (from: string, to: string) => void = renameSync): void {
  mkdirSync(dataDir, { recursive: true });
  const staging = mkdtempSync(join(dataDir, STAGING_PREFIX));
  const fresh = join(staging, "new");
  const backup = join(staging, "old");
  const steps: { path: string; hadOld: boolean; movedNew: boolean }[] = [];
  try {
    for (const [path, content] of files) {
      const full = join(fresh, path);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, content, "utf8");
    }
    const removals = staleRateFiles(dataDir, files);
    for (const path of [...[...files.keys()].sort(), ...removals]) {
      const target = join(dataDir, path);
      const step = { path, hadOld: existsSync(target), movedNew: false };
      if (step.hadOld) {
        mkdirSync(dirname(join(backup, path)), { recursive: true });
        rename(target, join(backup, path));
      }
      steps.push(step);
      if (files.has(path)) {
        mkdirSync(dirname(target), { recursive: true });
        rename(join(fresh, path), target);
        step.movedNew = true;
      }
    }
  } catch (e) {
    let restored = true;
    for (const { path, hadOld, movedNew } of steps.reverse()) {
      const target = join(dataDir, path);
      try {
        if (movedNew) rmSync(target, { force: true });
        if (hadOld) renameSync(join(backup, path), target);
      } catch {
        restored = false;
      }
    }
    if (restored) rmSync(staging, { recursive: true, force: true });
    throw e;
  }
  rmSync(staging, { recursive: true, force: true });
}
