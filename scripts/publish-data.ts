/**
 * Publishes the data directory into the build output (Story 1.13). It lives outside src/ and
 * pipeline/ because only pipeline/write.ts may write files there; this writes only to `outDir`.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { dataFiles, parseDataFile } from "../src/lib/data/load.ts";
import type { RatesFile } from "../src/lib/data/schemas.ts";

/** The history files that must start with the new lira (FR-6, AD-2, NFR-C7). */
export const NEW_LIRA_FILES = ["rates/USD.json", "rates/EUR.json", "rates/GBP.json"] as const;
/** Those files must start on or before this Rate Date (the first TCMB publishing day of 2005). */
export const HISTORY_START_BY = "2005-01-03";
/** No record in those files may be dated before this day (old-lira, TRL, values). */
export const NEW_LIRA_FROM = "2005-01-01";

/**
 * The 2005 build check (Story 2.1): for each of `rates/USD.json`, `EUR.json` and `GBP.json` present
 * in `files` (path relative to the data directory → parsed records), an error naming the file and
 * date when its first date is after 2005-01-03 or any record is dated before 2005-01-01. An absent
 * file is not an error (real history arrives with the EVDS backfill).
 */
export function historyStartErrors(files: ReadonlyMap<string, RatesFile>): string[] {
  const errors: string[] = [];
  for (const rel of NEW_LIRA_FILES) {
    const records = files.get(rel);
    if (records === undefined) continue;
    const first = records[0]?.date;
    if (first !== undefined && first > HISTORY_START_BY) {
      errors.push(`${rel}: history starts ${first}, after ${HISTORY_START_BY}; USD, EUR and GBP must start by ${HISTORY_START_BY}`);
    }
    const old = records.find((r) => r.date < NEW_LIRA_FROM);
    if (old !== undefined) {
      errors.push(`${rel}: record dated ${old.date} is before ${NEW_LIRA_FROM}; old-lira (TRL) values must never reach a chart`);
    }
  }
  return errors;
}

/**
 * Validates every `*.json` under `srcDir` against its schema and the 2005 history check
 * (`historyStartErrors`), and only then copies each, bytes unchanged, to `outDir` with the same
 * subpath. An invalid file throws, naming it, before anything is written. Returns the copied
 * relative paths.
 */
export function publishDataFiles(srcDir: string, outDir: string): string[] {
  const parsed = new Map<string, RatesFile>();
  const files = dataFiles(srcDir).map((rel) => {
    const file = join(srcDir, ...rel.split("/"));
    const text = readFileSync(file, "utf8");
    const data = parseDataFile(rel, text, file);
    if ((NEW_LIRA_FILES as readonly string[]).includes(rel)) parsed.set(rel, data as RatesFile);
    return { rel, text };
  });
  const historyErrors = historyStartErrors(parsed);
  if (historyErrors.length > 0) {
    throw new Error(`History check failed (${srcDir}):\n  - ${historyErrors.join("\n  - ")}`);
  }
  for (const { rel, text } of files) {
    const target = join(outDir, ...rel.split("/"));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
  return files.map((f) => f.rel);
}
