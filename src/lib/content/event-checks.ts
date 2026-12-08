/**
 * Cross-file rules for Events (Story 2.4), pure so they are unit-tested directly: the source mix,
 * the inline citations and the rateDate rule. Each returns error messages (empty = ok); the caller
 * prefixes the Event id and file. Dates stay ISO strings; day arithmetic is integer UTC day numbers.
 */
import type { EventMeta } from "./event-schemas.ts";

/** Sources: at least one official and one news source, and the first one is official. */
export function checkSources(meta: Pick<EventMeta, "sources">): string[] {
  const errors: string[] = [];
  const kinds = meta.sources.map((s) => s.kind);
  if (!kinds.includes("official")) errors.push("sources: needs at least one official source");
  if (!kinds.includes("news")) errors.push("sources: needs at least one news source");
  if (meta.sources[0] !== undefined && meta.sources[0].kind !== "official") {
    errors.push(`sources: the first source must be official (it is "${meta.sources[0].id}", kind ${meta.sources[0].kind})`);
  }
  return errors;
}

/** Reference definitions that cite a source: `[r]: #src-{id}` (also `<#src-{id}>`). */
export const REFERENCE_CITATION = /^ {0,3}\[[^\]]+\]:\s*<?#src-([^\s>]*)/gm;

/**
 * The source ids cited in `body`: inline `(#src-{id})` targets and reference definitions
 * `[r]: #src-{id}`. Shared by the Learn citation rules and the translation source-integrity check
 * (Story 7.8).
 */
export function citedSourceIds(body: string): Set<string> {
  return new Set([
    ...[...body.matchAll(/\(\s*#src-([^)\s]*)/g)].map((m) => m[1] ?? ""),
    ...[...body.matchAll(REFERENCE_CITATION)].map((m) => m[1] ?? ""),
  ]);
}

/** Every `(#src-{id})` link target in `body` must name a listed source (Events and Upcoming notes). */
export function checkCitations(body: string, meta: { readonly sources: readonly { readonly id: string }[] }): string[] {
  const ids = new Set(meta.sources.map((s) => s.id));
  const errors: string[] = [];
  for (const m of body.matchAll(/\(\s*#src-([^)\s]*)/g)) {
    const id = m[1] ?? "";
    if (!ids.has(id)) errors.push(`citation (#src-${id}): "${id}" is not a listed source id`);
  }
  return errors;
}

const DAY_MS = 86_400_000;

/** The UTC day number of an ISO date (days since 1970-01-01), from its parts at UTC noon. */
function dayOf(iso: string): number {
  const [y = 0, m = 1, d = 1] = iso.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d, 12) / DAY_MS);
}

/** The ISO date of a UTC day number. */
function isoOf(day: number): string {
  return new Date(day * DAY_MS + DAY_MS / 2).toISOString().slice(0, 10);
}

/** True for Monday to Friday. */
function isWeekday(iso: string): boolean {
  const w = (((dayOf(iso) + 4) % 7) + 7) % 7; // 0 = Sunday; 1970-01-01 was a Thursday.
  return w >= 1 && w <= 5;
}

/** The calendar entries the rateDate rule reads (data/calendar/tcmb.json, any source; TCMB_EVDS used). */
export interface CalendarEntry {
  readonly source: string;
  readonly year: number;
  readonly holidays: readonly string[];
}

export interface RateDateContext {
  /** data/calendar/tcmb.json, or `null` when absent. */
  readonly calendar: readonly CalendarEntry[] | null;
  /** Ascending dates of the `TCMB_EVDS` records in rates/USD.json, or `null` when that file is absent. */
  readonly usdDates: readonly string[] | null;
  /** How the USD file is named in the skip reason (default `rates/USD.json`). */
  readonly usdFile?: string;
}

export type RateDateResult = string[] | { readonly skipped: string };

/**
 * The Rate Date cutoff (Istanbul `HH:MM`, user decision 2026-12-08). TCMB's indicative rate is
 * announced at 15:30, but it reflects interbank prices from about 10:00 to 15:00, so news at 14:00
 * (the scheduled TCMB rate decisions) barely shows in that day's bulletin and shows in the next one:
 * the 2018-09, 2021-11, 2023-06, 2023-08 and 2024-03 decisions moved the lira by under 0.6% in the
 * same-day bulletin, against Large Moves in the next. An Event at or after this time takes the next
 * publishing day. Evidence: _bmad-output/implementation-artifacts/factcheck/events-batch-{2,3}.md.
 */
export const RATE_DATE_CUTOFF = "14:00";

/** True when `time` is at or after {@link RATE_DATE_CUTOFF}, so the next publishing day applies. */
export const takesNextPublishingDay = (time: string | undefined): boolean =>
  time !== undefined && time >= RATE_DATE_CUTOFF;

/**
 * rateDate must be a TCMB publishing day and the first publishing day on or after `date` (after
 * `date` when `time` is at or after {@link RATE_DATE_CUTOFF}). When both years are in the calendar, publishing days are
 * weekdays that are not listed holidays; otherwise they are the USD TCMB_EVDS Rate Dates. Without
 * USD.json the check is skipped with a reason.
 */
export function checkRateDate(
  meta: Pick<EventMeta, "date" | "time" | "rateDate">,
  ctx: RateDateContext,
): RateDateResult {
  const { date, time, rateDate } = meta;
  const strict = takesNextPublishingDay(time);
  const when = strict ? `after ${date} ${time} (at or after ${RATE_DATE_CUTOFF})` : `on or after ${date}`;
  const years = new Map<number, Set<string>>();
  for (const e of ctx.calendar ?? []) {
    if (e.source === "TCMB_EVDS") years.set(e.year, new Set(e.holidays));
  }
  const yearOf = (iso: string): number => Number(iso.slice(0, 4));

  if (years.has(yearOf(date)) && years.has(yearOf(rateDate))) {
    const isPublishing = (iso: string): boolean | undefined => {
      const holidays = years.get(yearOf(iso));
      return holidays === undefined ? undefined : isWeekday(iso) && !holidays.has(iso);
    };
    if (!isPublishing(rateDate)) {
      const why = isWeekday(rateDate) ? "a TCMB holiday" : "a weekend day";
      return [`rateDate ${rateDate} is not a TCMB publishing day (${why})`];
    }
    let expected: string | undefined;
    for (let day = dayOf(date) + (strict ? 1 : 0); ; day++) {
      const iso = isoOf(day);
      const ok = isPublishing(iso);
      if (ok === undefined) break; // ran past the calendar's years
      if (ok) {
        expected = iso;
        break;
      }
    }
    if (expected !== rateDate) {
      return [`rateDate ${rateDate} is not the first TCMB publishing day ${when} (expected ${expected ?? "a day beyond the calendar"})`];
    }
    return [];
  }

  if (ctx.usdDates === null) {
    return { skipped: `${ctx.usdFile ?? "rates/USD.json"} absent (no EVDS history yet)` };
  }
  const usd = ctx.usdDates;
  if (!usd.includes(rateDate)) {
    return [`rateDate ${rateDate} has no TCMB_EVDS USD Rate (not a TCMB publishing day)`];
  }
  const expected = usd.find((d) => (strict ? d > date : d >= date));
  if (expected !== rateDate) {
    return [`rateDate ${rateDate} is not the first TCMB publishing day ${when} (expected ${expected ?? "none in USD.json"})`];
  }
  return [];
}
