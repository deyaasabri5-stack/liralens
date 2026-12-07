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
import type { Calendars } from "../analytics/freshness.ts";
import { CalendarFile, LargeMovesFile, LatestFile, MetaFile, OutlookFile, RatesFile, SeriesFile, SeriesId, UpcomingCalendarFile } from "./schemas.ts";

export interface SiteData {
  /** Per pair, the latest Rate and the previous one; `{}` when data/latest.json does not exist. */
  readonly latest: LatestFile;
  /** Latest Rate Date per pair and source; `null` when data/meta.json does not exist. */
  readonly meta: MetaFile | null;
  /** Both holiday calendars (calendar/tcmb.json, calendar/target.json); `null` when either is missing. */
  readonly calendars: Calendars | null;
}

/**
 * The build's clock for build-time defaults such as the Stale banner (Story 1.16):
 * `LL_BUILD_NOW` (an ISO date-time; the e2e fixture build pins it so its default state is fixed),
 * else the current time. Throws on a value that is not a date-time.
 */
export function buildNow(): Date {
  const raw = process.env.LL_BUILD_NOW;
  if (!raw) return new Date();
  const now = new Date(raw);
  if (Number.isNaN(now.getTime())) throw new Error(`LL_BUILD_NOW: not a date-time: ${JSON.stringify(raw)}`);
  return now;
}

/** The data directory the build reads: `LL_DATA_DIR`, else `data`. */
export function dataDir(): string {
  return process.env.LL_DATA_DIR || "data";
}

/** `derived/outlook-{code}.json` (Story 5.3), the code in lowercase. */
const OUTLOOK_FILE = /^derived\/outlook-([a-z]{3,6})\.json$/;

/** `series/{id}.json` (Story 5.7), `id` a `SeriesId`. */
const SERIES_FILE = /^series\/([a-z][a-z-]*)\.json$/;

/**
 * The schema for a data file, by its path relative to the data directory ("/" separators), or
 * `null` when no data file may live at that path.
 */
function schemaFor(rel: string): z.ZodType | null {
  if (rel === "latest.json") return LatestFile;
  if (rel === "meta.json") return MetaFile;
  if (rel === "derived/large-moves.json") return LargeMovesFile;
  if (OUTLOOK_FILE.test(rel)) return OutlookFile;
  const seriesId = SERIES_FILE.exec(rel)?.[1];
  if (seriesId !== undefined && SeriesId.safeParse(seriesId).success) return SeriesFile;
  if (/^rates\/[A-Z]{3,6}\.json$/.test(rel)) return RatesFile;
  // Before the holiday-calendar rule: events.json is the Upcoming Event calendar (Story 4.1).
  if (rel === "calendar/events.json") return UpcomingCalendarFile;
  if (/^calendar\/[a-z]+\.json$/.test(rel)) return CalendarFile;
  return null;
}

/**
 * Parses and validates the text of the data file at `rel` (relative to the data directory).
 * Throws an error naming `file` (the path shown to the user) when the path has no schema, the text
 * is not JSON, or the value fails its schema. A `rates/{CODE}.json` file must hold `{CODE}/TRY`, and
 * a `derived/outlook-{code}.json` file `{CODE}/TRY`, and every record of a `series/{id}.json` file
 * the series `{id}`.
 */
export function parseDataFile(rel: string, text: string, file: string = rel): unknown {
  const schema = schemaFor(rel);
  if (!schema) {
    throw new Error(`${file}: not a known data file (expected latest.json, meta.json, rates/{CODE}.json, calendar/events.json, calendar/{name}.json, derived/large-moves.json, derived/outlook-{code}.json or series/{id}.json)`);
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
  const outlookCode = OUTLOOK_FILE.exec(rel)?.[1]?.toUpperCase();
  if (outlookCode !== undefined) {
    const pair = (result.data as OutlookFile).pair;
    if (pair !== `${outlookCode}/TRY`) throw new Error(`${file}: holds ${pair} but its name says ${outlookCode}/TRY`);
  }
  const seriesId = SERIES_FILE.exec(rel)?.[1];
  if (seriesId !== undefined) {
    const other = (result.data as SeriesFile).find((o) => o.series !== seriesId);
    if (other !== undefined) throw new Error(`${file}: holds ${other.series} but its name says ${seriesId}`);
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

/**
 * The published history of one pair, `rates/{CODE}.json` (Story 2.6: an Event page draws its centred
 * chart only when the pair has Rates near the Event), or `null` when the file does not exist.
 * Throws, naming the file, on invalid data.
 */
export function loadRatesFile(code: string, dir: string = dataDir()): RatesFile | null {
  return (readDataFile(dir, `rates/${code}.json`) as RatesFile | undefined) ?? null;
}

/**
 * One pair's Outlook file, `derived/outlook-{code}.json` with the code in lowercase (Story 5.4: the
 * Sources & Method backtest tables), or `null` when the file does not exist. Throws, naming the
 * file, on invalid data.
 */
export function loadOutlookFile(code: string, dir: string = dataDir()): OutlookFile | null {
  return (readDataFile(dir, `derived/outlook-${code.toLowerCase()}.json`) as OutlookFile | undefined) ?? null;
}

/**
 * One series file, `series/{id}.json` (Story 5.7: the Survey Marker panel on the USD/TRY Outlook),
 * or `[]` when the file does not exist. Throws, naming the file, on invalid data.
 */
export function loadSeriesFile(id: SeriesId, dir: string = dataDir()): SeriesFile {
  return (readDataFile(dir, `series/${id}.json`) as SeriesFile | undefined) ?? [];
}

/**
 * The Upcoming Event calendar, `calendar/events.json` (Story 4.1; read by the What's Ahead page,
 * Story 4.3), or `[]` when the file does not exist. Throws, naming the file, on invalid data.
 */
export function loadUpcomingCalendar(dir: string = dataDir()): UpcomingCalendarFile {
  return (readDataFile(dir, "calendar/events.json") as UpcomingCalendarFile | undefined) ?? [];
}

/** The latest Rates, meta and holiday calendars for the build. Throws, naming the file, on invalid data. */
export function loadSiteData(dir: string = dataDir()): SiteData {
  const latest = readDataFile(dir, "latest.json") as LatestFile | undefined;
  const meta = readDataFile(dir, "meta.json") as MetaFile | undefined;
  const tcmb = readDataFile(dir, "calendar/tcmb.json") as CalendarFile | undefined;
  const target = readDataFile(dir, "calendar/target.json") as CalendarFile | undefined;
  const calendars = tcmb && target ? { TCMB_EVDS: tcmb, ECB: target } : null;
  return { latest: latest ?? {}, meta: meta ?? null, calendars };
}
