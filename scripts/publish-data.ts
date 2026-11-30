/**
 * Publishes the data directory into the build output (Story 1.13). It lives outside src/ and
 * pipeline/ because only pipeline/write.ts may write files there; this writes only to `outDir`.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { dataFiles, parseDataFile } from "../src/lib/data/load.ts";

/**
 * Validates every `*.json` under `srcDir` against its schema and only then copies each, bytes
 * unchanged, to `outDir` with the same subpath. An invalid file throws, naming it, before anything
 * is written. Returns the copied relative paths.
 */
export function publishDataFiles(srcDir: string, outDir: string): string[] {
  const files = dataFiles(srcDir).map((rel) => {
    const file = join(srcDir, ...rel.split("/"));
    const text = readFileSync(file, "utf8");
    parseDataFile(rel, text, file);
    return { rel, text };
  });
  for (const { rel, text } of files) {
    const target = join(outDir, ...rel.split("/"));
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, text);
  }
  return files.map((f) => f.rel);
}
