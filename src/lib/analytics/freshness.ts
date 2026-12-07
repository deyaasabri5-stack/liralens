/**
 * Freshness and the stale-data rule (FR-4, AD-10). Pure functions, no I/O.
 *
 * - "Today" and the time of day are Europe/Istanbul, read through `Intl`.
 * - A weekday counts as a missed publishing day only once 16:30 Istanbul has passed on it, and only
 *   if it is not a holiday in that source's own calendar.
 * - Stale = 2 or more missed days of the source in use (the source with the latest Rate Date).
 * - Rate Dates stay `YYYY-MM-DD` strings. Weekday math builds UTC-noon dates from the parsed ISO
 *   parts only; no local `Date` is ever made from a Rate Date.
 *
 * May import only `../currencies.ts` and types from `../data/schemas.ts` (enforced by scripts/lint.mjs).
 */
import type { CalendarFile, MetaFile, RateSourceId } from "../data/schemas.ts";
/** One pair's entry in `meta.json`: the latest Rate Date per source. */
export type PairMeta = MetaFile["pairs"][string];
/** Holiday calendars by source, e.g. `{ TCMB_EVDS: tcmb.json, ECB: target.json }`. Both are required. */
export type Calendars = Readonly<Record<RateSourceId, CalendarFile>>;

/** Number of missed publishing days at which a source counts as stale. */
export const STALE_AFTER_MISSED_DAYS = 2;
/** Istanbul time of day after which today counts as a publishing day (16:30). */
export const PUBLISH_CUTOFF = { hour: 16, minute: 30 } as const;
/** `PUBLISH_CUTOFF` in seconds after Istanbul midnight. */
const PUBLISH_CUTOFF_SECONDS = (PUBLISH_CUTOFF.hour * 60 + PUBLISH_CUTOFF.minute) * 60;
/** The primary Data Source; ECB is only the backup. */
const PRIMARY_SOURCE: RateSourceId = "TCMB_EVDS";
const BACKUP_SOURCE: RateSourceId = "ECB";
const TIME_ZONE = "Europe/Istanbul";
const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

const istanbulFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

/** Istanbul calendar date (`YYYY-MM-DD`) and seconds since Istanbul midnight at `now`. */
function istanbulNow(now: Date): { date: string; seconds: number } {
  if (Number.isNaN(now.getTime())) throw new Error("Invalid `now` date");
  const parts: Record<string, string> = {};
  for (const p of istanbulFormat.formatToParts(now)) parts[p.type] = p.value;
  const hour = Number(parts.hour) % 24;
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    seconds: (hour * 60 + Number(parts.minute)) * 60 + Number(parts.second),
  };
}

/** UTC noon of an ISO date, from its parsed parts. */
function utcNoon(iso: string): number {
  const m = ISO_DATE.exec(iso);
  if (!m) throw new Error(`Expected a date as YYYY-MM-DD, got ${JSON.stringify(iso)}`);
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12);
  if (new Date(ms).toISOString().slice(0, 10) !== iso) throw new Error(`Not a calendar date: ${iso}`);
  return ms;
}

/** The ISO date of a UTC-noon timestamp. */
const isoOf = (utcNoonMs: number): string => new Date(utcNoonMs).toISOString().slice(0, 10);

/** The calendar date in Europe/Istanbul at `now`, as `YYYY-MM-DD`. */
export function todayIstanbul(now: Date): string {
  return istanbulNow(now).date;
}

/**
 * The publishing days `source` has missed since `latestDate`, ascending: weekdays after
 * `latestDate` up to today (Istanbul) that are not holidays in `source`'s entries of `calendar`.
 * Today counts only after 16:30 Istanbul. Throws when a year in that span has no calendar entry
 * for `source`, so a forgotten year can never silently mean "no holidays".
 */
export function missedPublishingDates(latestDate: string, calendar: CalendarFile, now: Date, source: RateSourceId): string[] {
  const entries = calendar.filter((e) => e.source === source);
  const holidays = new Set(entries.flatMap((e) => e.holidays));
  const years = new Set(entries.map((e) => e.year));
  const { date: today, seconds } = istanbulNow(now);
  const start = utcNoon(latestDate) + DAY_MS;
  const end = utcNoon(today);
  const lastYear = Number(today.slice(0, 4));
  for (let y = Number(isoOf(start).slice(0, 4)); start <= end && y <= lastYear; y += 1) {
    if (!years.has(y)) throw new Error(`No ${source} holiday calendar entry for ${y}; add it to data/calendar/`);
  }
  const missed: string[] = [];
  for (let t = start; t <= end; t += DAY_MS) {
    const d = new Date(t);
    const iso = isoOf(t);
    const weekday = d.getUTCDay();
    if (weekday === 0 || weekday === 6 || holidays.has(iso)) continue;
    if (iso === today && seconds <= PUBLISH_CUTOFF_SECONDS) continue;
    missed.push(iso);
  }
  return missed;
}

/** The number of publishing days `source` has missed since `latestDate`: see `missedPublishingDates`. */
export function missedPublishingDays(latestDate: string, calendar: CalendarFile, now: Date, source: RateSourceId): number {
  return missedPublishingDates(latestDate, calendar, now, source).length;
}

/**
 * The source in use for a pair: the one with the latest Rate Date. On a tie EVDS wins, since EVDS
 * records overwrite ECB ones. `null` when the pair has no dates at all.
 */
export function sourceInUse(pairMeta: PairMeta): { source: RateSourceId; date: string } | null {
  let best: { source: RateSourceId; date: string } | null = null;
  for (const [source, date] of Object.entries(pairMeta) as [RateSourceId, string | undefined][]) {
    if (date === undefined) continue;
    if (best === null || date > best.date || (date === best.date && source === PRIMARY_SOURCE)) best = { source, date };
  }
  return best;
}

/**
 * True when the source in use for this pair has missed 2 or more of its own publishing days,
 * judged with that source's calendar only. A pair with no Rate Date at all is stale. Throws when
 * either calendar is missing.
 */
export function isStale(pairMeta: PairMeta, calendars: Calendars, now: Date): boolean {
  for (const source of [PRIMARY_SOURCE, BACKUP_SOURCE]) {
    if (!Array.isArray(calendars[source])) throw new Error(`Missing the ${source} holiday calendar`);
  }
  const inUse = sourceInUse(pairMeta);
  if (!inUse) return true;
  return missedPublishingDays(inUse.date, calendars[inUse.source], now, inUse.source) >= STALE_AFTER_MISSED_DAYS;
}

/**
 * The date the Stale banner names for the displayed pairs (AD-10): the source-in-use Rate Date of
 * every stale pair, the oldest when several are stale; `null` when none is stale. A pair with no
 * meta entry (or no Rate Date at all) is ignored: with no Rate there is nothing to warn about, and
 * the "no rate yet" text covers it. The build default and the browser re-judge both use this, so
 * there is one freshness rule. Throws like `isStale` (a missing calendar, a year with no entry).
 */
export function staleBannerDate(
  pairMetas: readonly (PairMeta | null | undefined)[],
  calendars: Calendars,
  now: Date,
): string | null {
  let oldest: string | null = null;
  for (const pairMeta of pairMetas) {
    if (!pairMeta) continue;
    const inUse = sourceInUse(pairMeta);
    if (!inUse || !isStale(pairMeta, calendars, now)) continue;
    if (oldest === null || inUse.date < oldest) oldest = inUse.date;
  }
  return oldest;
}
