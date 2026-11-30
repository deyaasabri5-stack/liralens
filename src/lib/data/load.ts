/**
 * Build-time reading of data/ (Story 1.13). Pages call `loadSiteData()`; astro.config.mjs uses
 * `dataFiles()` and `parseDataFile()` to validate and copy every data file to `{outDir}/data/`.
 *
 * Every file is checked against its AD-14 schema (src/lib/data/schemas.ts). A missing file means
 * "no data yet"; a file that exists but is not valid JSON or fails its schema throws, naming the
 * file, so the build fails rather than publishing a wrong number.
 *
 * The data directory is `process.env.LL_DATA_DIR`, default `data` when unset or empty (relative to the working
 * directory). The e2e fixture build points it at tests/fixtures/site-data.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { z } from "astro/zod";
import { CalendarFile, LatestFile, MetaFile, RatesFile } from "./schemas.ts";

export interface SiteData {
  /** Per pair, the latest Rate and the previous one; `{}` when data/latest.json does not exist. */
  readonly latest: LatestFile;
  /** Latest Rate Date per pair and source; `null` when data/meta.json does not exist. */
  readonly meta: MetaFile | null;
}

/** The data directory the build reads: `LL_DATA_DIR`, else `data`. */
export function dataDir(): string {
  return process.env.LL_DATA_DIR || "data";
}

/**
 * The schema for a data file, by its path relative to the data directory ("/" separators), or
 * `null` when no data file may live at that path.
 */
function schemaFor(rel: string): z.ZodType | null {
  if (rel === "latest.json") return LatestFile;
  if (rel === "meta.json") return MetaFile;
  if (/^rates\/[A-Z]{3,6}\.json$/.test(rel)) return RatesFile;
  if (/^calendar\/[a-z]+\.json$/.test(rel)) return CalendarFile;
  return null;
}

/**
 * Parses and validates the text of the data file at `rel` (relative to the data directory).
 * Throws an error naming `file` (the path shown to the user) when the path has no schema, the text
 * is not JSON, or the value fails its schema. A `rates/{CODE}.json` file must hold `{CODE}/TRY`.
 */
export function parseDataFile(rel: string, text: string, file: string = rel): unknown {
  const schema = schemaFor(rel);
  if (!schema) {
    throw new Error(`${file}: not a known data file (expected latest.json, meta.json, rates/{CODE}.json or calendar/{name}.json)`);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    throw new Error(`${file}: not valid JSON (${(err as Error).message})`);
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    throw new Error(`${file}: does not match its schema (src/lib/data/schemas.ts):\n  - ${issues.join("\n  - ")}`);
  }
  const code = /^rates\/([A-Z]{3,6})\.json$/.exec(rel)?.[1];
  if (code !== undefined) {
    const pair = (result.data as RatesFile)[0]?.pair;
    if (pair !== `${code}/TRY`) throw new Error(`${file}: holds ${pair} but its name says ${code}/TRY`);
  }
  return result.data;
}

/** Reads and validates `rel` under `dir`; `undefined` when the file does not exist. */
function readDataFile(dir: string, rel: string): unknown {
  const file = join(dir, ...rel.split("/"));
  if (!existsSync(file)) return undefined;
  return parseDataFile(rel, readFileSync(file, "utf8"), file);
}

/**
 * Every `*.json` file under `dir`, as sorted paths relative to it with "/" separators. Hidden
 * entries (a leftover `.staging-*` directory) and symlinks are skipped. `[]` when `dir` is missing.
 */
export function dataFiles(dir: string = dataDir()): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.isSymbolicLink()) continue;
      const full = join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith(".json")) out.push(relative(dir, full).split(sep).join("/"));
    }
  };
  if (statSync(dir).isDirectory()) walk(dir);
  return out.sort();
}

/** The latest Rates and meta for the build. Throws, naming the file, on invalid data. */
export function loadSiteData(dir: string = dataDir()): SiteData {
  const latest = readDataFile(dir, "latest.json") as LatestFile | undefined;
  const meta = readDataFile(dir, "meta.json") as MetaFile | undefined;
  return { latest: latest ?? {}, meta: meta ?? null };
}
