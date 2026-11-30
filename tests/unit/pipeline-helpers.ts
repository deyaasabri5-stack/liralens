/**
 * Shared helpers for the pipeline tests: a fixture-backed fake `fetch` (no network) and temp dirs.
 * Fixtures in tests/fixtures/evds/ are SYNTHETIC; replace them with recorded responses after the live probe.
 */
import { existsSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const FIXTURES = fileURLToPath(new URL("../fixtures/evds/", import.meta.url));

export interface FetchCall {
  url: string;
  headers: Record<string, string>;
}

/** The synthetic EVDS response for `series` (e.g. `TP.DK.USD.A`). */
export function fixture(series: string): { items: Record<string, unknown>[] } {
  return JSON.parse(readFileSync(join(FIXTURES, `${series.replaceAll(".", "_")}.json`), "utf8"));
}

/**
 * A fake `fetch` serving the fixtures. `edit` may change a series' body before it is served.
 * Records every call so tests can check headers and URLs.
 */
export function fixtureFetch(edit: (series: string, body: { items: Record<string, unknown>[] }) => unknown = (_, b) => b) {
  const calls: FetchCall[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    const series = /series=([^&]+)/.exec(url)?.[1] ?? "";
    return Response.json(edit(series, fixture(series)));
  }) as typeof fetch;
  return { fetch: fn, calls };
}

export function tempDir(prefix = "lira-pipeline-"): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

/**
 * Every file under `dir` as `relative path → content`. With `dirs: true`, directories are listed
 * too (as `path/` → ""), so an empty directory appearing or vanishing shows up. `accept` filters files.
 */
export function snapshot(
  dir: string,
  opts: { dirs?: boolean; accept?: (name: string) => boolean } = {},
  prefix = "",
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const rel = `${prefix}${e.name}`;
    if (e.isDirectory()) {
      if (opts.dirs) out[`${rel}/`] = "";
      Object.assign(out, snapshot(join(dir, e.name), opts, `${rel}/`));
    } else if (!opts.accept || opts.accept(e.name)) {
      out[rel] = readFileSync(join(dir, e.name), "utf8");
    }
  }
  return out;
}
