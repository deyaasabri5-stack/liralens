/**
 * Shared helpers for the pipeline tests: a fixture-backed fake `fetch` (no network) and temp dirs.
 * Fixtures in tests/fixtures/evds/ and tests/fixtures/ecb/ are SYNTHETIC; replace them with recorded
 * responses after the live probe and the first live ECB check.
 */
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ECB_BASE_URL } from "../../pipeline/config";

export const FIXTURES = fileURLToPath(new URL("../fixtures/evds/", import.meta.url));
export const ECB_FIXTURE = fileURLToPath(new URL("../fixtures/ecb/exr-daily-eur.csv", import.meta.url));
const CALENDARS = fileURLToPath(new URL("../../data/calendar/", import.meta.url));

export interface FetchCall {
  url: string;
  headers: Record<string, string>;
}

/** The synthetic EVDS response for `series` (e.g. `TP.DK.USD.A`). */
export function fixture(series: string): { items: Record<string, unknown>[] } {
  return JSON.parse(readFileSync(join(FIXTURES, `${series.replaceAll(".", "_")}.json`), "utf8"));
}

/**
 * The synthetic ECB SDMX-CSV rows inside `startPeriod`..`endPeriod` of `url` (header kept), or
 * `null` when no row matches (the ECB then answers 404).
 */
export function ecbFixture(url: string): string | null {
  const q = new URL(url).searchParams;
  const start = q.get("startPeriod") ?? "";
  const end = q.get("endPeriod") ?? "9999-12-31";
  const [header, ...rows] = readFileSync(ECB_FIXTURE, "utf8").split("\r\n").filter((l) => l !== "");
  const kept = rows.filter((r) => {
    const date = r.split(",")[6] ?? "";
    return date >= start && date <= end;
  });
  return kept.length === 0 ? null : `${[header, ...kept].join("\r\n")}\r\n`;
}

export const isEcbUrl = (url: string) => url.startsWith(ECB_BASE_URL);

/**
 * A fake `fetch` serving the fixtures. `edit` may change a series' body before it is served; `ecb`
 * may change the ECB CSV (or replace the whole response). Records every call so tests can check
 * headers and URLs.
 */
export function fixtureFetch(
  edit: (series: string, body: { items: Record<string, unknown>[] }) => unknown = (_, b) => b,
  ecb: (csv: string | null, url: string) => string | null | Response = (csv) => csv,
) {
  const calls: FetchCall[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    if (isEcbUrl(url)) {
      const body = ecb(ecbFixture(url), url);
      if (body instanceof Response) return body;
      return body === null ? new Response("No results found.", { status: 404 }) : new Response(body, { headers: { "content-type": "text/csv" } });
    }
    const series = /series=([^&]+)/.exec(url)?.[1] ?? "";
    return Response.json(edit(series, fixture(series)));
  }) as typeof fetch;
  return { fetch: fn, calls, ecbCalls: () => calls.filter((c) => isEcbUrl(c.url)) };
}

/** A temp data dir holding copies of the real holiday calendars and the Upcoming Event calendar (which the pipeline must never touch). */
export function dataDirWithCalendars(): string {
  const dir = tempDir();
  mkdirSync(join(dir, "calendar"));
  for (const name of ["tcmb.json", "target.json", "events.json"]) copyFileSync(join(CALENDARS, name), join(dir, "calendar", name));
  return dir;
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
