#!/usr/bin/env node
// External link check (Story 8.9, D4), run by hand as `npm run links:check`: before launch, then
// monthly (docs/launch/checklist.md). It is NOT part of lint, build, test, e2e, CI, data refresh or
// deploy, since it reaches the real internet; its unit test (tests/unit/external-links.test.ts) runs
// only against a local mock server on 127.0.0.1.
//
// It collects every external URL the site shows, deduplicated with where each is used:
//   - Event, Upcoming note and Learn Article meta.yaml `sources[].url`, and the http(s) URLs in their
//     `{lang}.md` bodies (externalUrls);
//   - the http(s) URLs in the bodies of the fixed texts (src/content/fixed) and the trust pages
//     (LL_PAGES_DIR or src/content/pages), and in the string values of src/i18n/{lang}.json;
//   - src/lib/sources.ts SOURCES[].url and termsUrl;
//   - src/lib/calendars.ts CALENDARS[].calendarUrl;
//   - data/calendar/events.json officialUrl.
// Each URL gets a HEAD request (a GET when HEAD answers 405, 403 or 501); redirects are followed by
// hand, at most 5 hops; OK means the final answer is 2xx. Timeout 15 s per request, 4 at a time.
// A final 401, 403 or 429 is "blocked" (often a bot wall on an official site), not broken: it is
// listed separately ("blocked, check in a browser") and does not fail the run.
// The User-Agent is generic (LiraLens-LinkCheck/1.0): no name, e-mail or personal URL.
// Prints every broken URL (status or reason, where used); exits 1 if any is broken.
// LL_I18N_DIR overrides src/i18n.
//
// Directories, as the other checks read them: EVENTS_DIR then LL_EVENTS_DIR, LL_UPCOMING_DIR,
// LEARN_DIR then LL_LEARN_DIR, LL_DATA_DIR (defaults under the repository).
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { LOCALES } from "../src/i18n/locales.ts";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CALENDARS } from "../src/lib/calendars.ts";
import { externalUrls } from "../src/lib/content/translation-checks.ts";
import { SOURCES } from "../src/lib/sources.ts";
import { DEFAULT_CONTENT_DIRS, readCollection } from "./check-content.ts";

/** The generic User-Agent of every request: no personal data. */
export const USER_AGENT = "LiraLens-LinkCheck/1.0";
export const DEFAULT_TIMEOUT_MS = 15_000;
export const DEFAULT_CONCURRENCY = 4;
export const MAX_REDIRECTS = 5;
/** HEAD answers that may mean "HEAD not supported here": retried with GET. */
const HEAD_FALLBACK = new Set([403, 405, 501]);
/** Final answers that usually mean a bot wall, not a dead link: reported as blocked, not broken. */
export const BLOCKED_STATUSES: ReadonlySet<number> = new Set([401, 403, 429]);

const ROOT = fileURLToPath(new URL("..", import.meta.url));
export const DEFAULT_DATA_DIR = join(ROOT, "data");

/** One external URL and every place it is used. */
export interface UrlUse {
  readonly url: string;
  readonly usedIn: readonly string[];
}

export interface CollectOptions {
  readonly eventsDir?: string;
  readonly upcomingDir?: string;
  readonly learnDir?: string;
  /** The fixed texts (src/content/fixed only, no overlay). */
  readonly fixedDir?: string;
  readonly pagesDir?: string;
  /** The UI locale files `{lang}.json`. */
  readonly i18nDir?: string;
  readonly dataDir?: string;
  /** The data sources (default: src/lib/sources.ts SOURCES). */
  readonly sources?: readonly { readonly id: string; readonly url: string; readonly termsUrl: string }[];
  /** The official calendars (default: src/lib/calendars.ts CALENDARS). */
  readonly calendars?: Readonly<Record<string, { readonly calendarUrl: string }>>;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isExternal = (u: string): boolean => /^https?:\/\//i.test(u);

/** Every external URL the site shows, sorted, each with where it is used. */
export function collectExternalUrls(opts: CollectOptions = {}): UrlUse[] {
  const {
    eventsDir = DEFAULT_CONTENT_DIRS.events,
    upcomingDir = DEFAULT_CONTENT_DIRS.upcoming,
    learnDir = DEFAULT_CONTENT_DIRS.learn,
    fixedDir = DEFAULT_CONTENT_DIRS.fixed,
    pagesDir = DEFAULT_CONTENT_DIRS.pages,
    i18nDir = DEFAULT_CONTENT_DIRS.i18n,
    dataDir = DEFAULT_DATA_DIR,
    sources = SOURCES,
    calendars = CALENDARS,
  } = opts;
  const uses = new Map<string, Set<string>>();
  const add = (url: unknown, where: string): void => {
    if (typeof url !== "string" || !isExternal(url)) return;
    const set = uses.get(url) ?? new Set<string>();
    set.add(where);
    uses.set(url, set);
  };
  for (const [dir, collection] of [
    [eventsDir, "events"],
    [upcomingDir, "upcoming"],
    [learnDir, "learn"],
  ] as const) {
    for (const item of readCollection(dir, collection)) {
      const list = isRecord(item.meta) && Array.isArray(item.meta.sources) ? item.meta.sources : [];
      list.forEach((s, i) => {
        if (isRecord(s)) add(s.url, `${item.metaPath} sources[${i}]${typeof s.id === "string" ? ` (${s.id})` : ""}`);
      });
      for (const file of item.files) for (const url of externalUrls(file.body)) add(url, `${file.path} (body)`);
    }
  }
  for (const [dir, collection] of [
    [fixedDir, "fixed"],
    [pagesDir, "pages"],
  ] as const) {
    for (const item of readCollection(dir, collection)) {
      for (const file of item.files) for (const url of externalUrls(file.body)) add(url, `${file.path} (body)`);
    }
  }
  for (const { code } of LOCALES) {
    const file = join(i18nDir, `${code}.json`);
    if (!existsSync(file)) continue;
    const messages = JSON.parse(readFileSync(file, "utf8")) as unknown;
    if (!isRecord(messages)) continue;
    for (const [key, value] of Object.entries(messages)) {
      if (typeof value === "string") for (const url of externalUrls(value)) add(url, `src/i18n/${code}.json ${key}`);
    }
  }
  for (const s of sources) {
    add(s.url, `src/lib/sources.ts SOURCES ${s.id} url`);
    add(s.termsUrl, `src/lib/sources.ts SOURCES ${s.id} termsUrl`);
  }
  for (const [type, c] of Object.entries(calendars)) add(c.calendarUrl, `src/lib/calendars.ts CALENDARS ${type} calendarUrl`);
  const eventsFile = join(dataDir, "calendar", "events.json");
  if (existsSync(eventsFile)) {
    const entries = JSON.parse(readFileSync(eventsFile, "utf8")) as unknown;
    if (Array.isArray(entries)) {
      for (const e of entries) {
        if (isRecord(e)) add(e.officialUrl, `data/calendar/events.json ${String(e.id)} officialUrl`);
      }
    }
  }
  return [...uses.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([url, set]) => ({ url, usedIn: [...set].sort() }));
}

/** The outcome for one URL. */
export interface LinkResult {
  readonly url: string;
  readonly ok: boolean;
  /** True when the final answer is 401, 403 or 429 (a likely bot wall): not ok, but not counted as broken. */
  readonly blocked?: boolean;
  /** The final HTTP status, when there was one. */
  readonly status?: number;
  /** Why it is broken: the status, a timeout, a redirect problem or a network error. */
  readonly reason?: string;
}

export interface CheckOptions {
  /** The fetch to use (default: the global fetch). */
  readonly fetchImpl?: typeof fetch;
  readonly timeoutMs?: number;
  readonly concurrency?: number;
}

/** One request with the generic User-Agent, no automatic redirect and a timeout. */
async function request(fetchImpl: typeof fetch, url: string, method: "HEAD" | "GET", timeoutMs: number): Promise<Response> {
  const res = await fetchImpl(url, {
    method,
    redirect: "manual",
    headers: { "user-agent": USER_AGENT, accept: "*/*" },
    signal: AbortSignal.timeout(timeoutMs),
  });
  // Nothing in the body is needed: release the connection.
  await res.body?.cancel().catch(() => undefined);
  return res;
}

/** Why a request failed, in a few words. */
function failure(err: unknown, timeoutMs: number): string {
  const e = err as { name?: string; message?: string; cause?: { code?: string; message?: string } };
  if (e.name === "TimeoutError" || e.name === "AbortError") return `timeout after ${timeoutMs} ms`;
  return e.cause?.code ?? e.cause?.message ?? e.message ?? String(err);
}

/** Checks one URL: HEAD (GET on 405/403/501), redirects followed by hand up to {@link MAX_REDIRECTS} hops. */
export async function checkLink(url: string, options: CheckOptions = {}): Promise<LinkResult> {
  const { fetchImpl = fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  const seen = new Set<string>();
  let current = url;
  for (let hop = 0; ; hop++) {
    seen.add(current);
    let res: Response;
    try {
      res = await request(fetchImpl, current, "HEAD", timeoutMs);
      if (HEAD_FALLBACK.has(res.status)) res = await request(fetchImpl, current, "GET", timeoutMs);
    } catch (err) {
      return { url, ok: false, reason: failure(err, timeoutMs) };
    }
    if (res.status >= 200 && res.status < 300) return { url, ok: true, status: res.status };
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) return { url, ok: false, status: res.status, reason: `HTTP ${res.status} without a Location header` };
      let next: string;
      try {
        next = new URL(location, current).href;
      } catch {
        return { url, ok: false, status: res.status, reason: `HTTP ${res.status} to an invalid Location ${JSON.stringify(location)}` };
      }
      if (seen.has(next)) return { url, ok: false, status: res.status, reason: `redirect loop at ${next}` };
      if (hop + 1 > MAX_REDIRECTS) return { url, ok: false, status: res.status, reason: `more than ${MAX_REDIRECTS} redirects` };
      current = next;
      continue;
    }
    const reason = `HTTP ${res.status}${current === url ? "" : ` (after redirect to ${current})`}`;
    if (BLOCKED_STATUSES.has(res.status)) return { url, ok: false, blocked: true, status: res.status, reason };
    return { url, ok: false, status: res.status, reason };
  }
}

/** Checks every URL, `concurrency` at a time; results in the order of `urls`. */
export async function checkLinks(urls: readonly string[], options: CheckOptions = {}): Promise<LinkResult[]> {
  const concurrency = Math.max(1, options.concurrency ?? DEFAULT_CONCURRENCY);
  const results: LinkResult[] = new Array(urls.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < urls.length) {
      const i = next++;
      results[i] = await checkLink(urls[i] as string, options);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, urls.length) }, worker));
  return results;
}

/** The broken URLs (not ok and not blocked) as printed lines: URL, status or reason, where used. */
export function formatBroken(results: readonly LinkResult[], uses: readonly UrlUse[]): string[] {
  return formatLines(results.filter((r) => !r.ok && r.blocked !== true), uses);
}

/** The blocked URLs (final 401, 403 or 429) as printed lines, to check in a browser. */
export function formatBlocked(results: readonly LinkResult[], uses: readonly UrlUse[]): string[] {
  return formatLines(results.filter((r) => r.blocked === true), uses);
}

function formatLines(results: readonly LinkResult[], uses: readonly UrlUse[]): string[] {
  const where = new Map(uses.map((u) => [u.url, u.usedIn]));
  return results.map((r) => `  - ${r.url}: ${r.reason ?? `HTTP ${r.status}`}; used in: ${(where.get(r.url) ?? []).join("; ")}`);
}

const isMain = (() => {
  try {
    return realpathSync(process.argv[1] ?? "") === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  const uses = collectExternalUrls({
    eventsDir: process.env.EVENTS_DIR || process.env.LL_EVENTS_DIR || DEFAULT_CONTENT_DIRS.events,
    upcomingDir: process.env.LL_UPCOMING_DIR || DEFAULT_CONTENT_DIRS.upcoming,
    learnDir: process.env.LEARN_DIR || process.env.LL_LEARN_DIR || DEFAULT_CONTENT_DIRS.learn,
    pagesDir: process.env.LL_PAGES_DIR || DEFAULT_CONTENT_DIRS.pages,
    i18nDir: process.env.LL_I18N_DIR || DEFAULT_CONTENT_DIRS.i18n,
    dataDir: process.env.LL_DATA_DIR || DEFAULT_DATA_DIR,
  });
  console.log(`links:check: checking ${uses.length} external URL(s)…`);
  const results = await checkLinks(uses.map((u) => u.url));
  const broken = formatBroken(results, uses);
  const blocked = formatBlocked(results, uses);
  if (blocked.length > 0) {
    console.warn(`links:check: ${blocked.length} blocked link(s) (401/403/429, often a bot wall): check in a browser`);
    for (const line of blocked) console.warn(line);
  }
  if (broken.length > 0) {
    console.error(`links:check: ${broken.length} broken link(s)`);
    for (const line of broken) console.error(line);
    process.exit(1);
  }
  console.log(`links:check: ok (${uses.length} URL(s))`);
}
