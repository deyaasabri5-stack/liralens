/**
 * Zod schemas for every file in data/ (AD-14). The pipeline validates against these before
 * writing; the site validates against them when reading. No other data shapes exist.
 */
import { z } from "astro/zod";
import { BASKET_CODE, launchCurrencies } from "../currencies.ts";
import { RATE_SOURCE_IDS, SOURCE_IDS, sourceById } from "../sources.ts";
import { OFFICIAL_HOST, UPCOMING_EVENT_TYPES, isOfficialUrl } from "../calendars.ts";
import { FIRST_DATE } from "./constants.ts";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** True when `s` is a real calendar date in `YYYY-MM-DD` form (checked in UTC, no time zones). */
function isCalendarDate(s: string): boolean {
  if (!ISO_DATE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** A Rate Date: an ISO `YYYY-MM-DD` string, kept as a string (never a local `Date`). */
export const IsoDate = z.string().refine(isCalendarDate, { message: "Expected a calendar date as YYYY-MM-DD" });

export const SourceId = z.enum(SOURCE_IDS);
export type SourceId = z.infer<typeof SourceId>;
/** The sources a Rate may come from (TCMB EVDS, ECB); never the survey (Story 5.7). */
export const RateSourceId = z.enum(RATE_SOURCE_IDS);
export type RateSourceId = z.infer<typeof RateSourceId>;
export const Method = z.enum(["direct", "derived"]);

/** Codes that may appear as `CODE/TRY`: the Launch Currencies plus the Lira Basket (Phase-2 is not convertible). */
const PAIR_BASES = new Set<string>([...launchCurrencies().map((c) => c.code), BASKET_CODE]);

export const Pair = z.string().refine(
  (p) => {
    const [base, quote, ...rest] = p.split("/");
    return rest.length === 0 && quote === "TRY" && base !== undefined && PAIR_BASES.has(base);
  },
  { message: `Expected CODE/TRY with a Launch Currency code or ${BASKET_CODE}` },
);

/** The canonical Rate record (AD-3). `value` is TRY per 1 unit, after the unit multiplier. */
export const Rate = z
  .object({
    pair: Pair,
    date: IsoDate,
    value: z.number().positive() /* Zod 4 numbers reject NaN and ±Infinity */,
    source: RateSourceId,
    method: Method,
    inputs: z.array(z.string().min(1)).min(1).optional(),
    series: z.string().min(1).optional(),
  })
  .strict()
  .superRefine((r, ctx) => {
    if (r.method === "derived" && r.inputs === undefined) {
      ctx.addIssue({ code: "custom", path: ["inputs"], message: "A derived Rate must name its inputs" });
    }
    if (r.method === "direct" && r.inputs !== undefined) {
      ctx.addIssue({ code: "custom", path: ["inputs"], message: "A direct Rate has no inputs" });
    }
  });
export type Rate = z.infer<typeof Rate>;

/** `data/rates/{CODE}.json`: at least one Rate, one pair, strictly ascending by date (no duplicates). */
export const RatesFile = z.array(Rate).min(1).superRefine((rates, ctx) => {
  const first = rates[0];
  rates.forEach((r, i) => {
    if (first && r.pair !== first.pair) {
      ctx.addIssue({ code: "custom", path: [i, "pair"], message: `Mixed pairs: ${r.pair} in a ${first.pair} file` });
    }
    const prev = rates[i - 1];
    if (prev && !(prev.date < r.date)) {
      ctx.addIssue({ code: "custom", path: [i, "date"], message: `Dates must be strictly ascending (${prev.date} → ${r.date})` });
    }
  });
});
export type RatesFile = z.infer<typeof RatesFile>;

/** One Large Move in `data/derived/large-moves.json` (FR-12): the pair, its Rate Date and the daily change in percent points (4 decimals). */
export const LargeMove = z
  .object({
    pair: Pair,
    date: IsoDate,
    pctChange: z.number() /* Zod 4 numbers reject NaN and ±Infinity */,
  })
  .strict();
export type LargeMove = z.infer<typeof LargeMove>;

/** `data/derived/large-moves.json`: every Large Move, by registry pair order then date (`[]` when there are none). */
export const LargeMovesFile = z.array(LargeMove);
export type LargeMovesFile = z.infer<typeof LargeMovesFile>;

/** One backtest period of an Outlook horizon (Story 5.3): the backtest row plus its verdict. Hit rates in percent, unrounded. */
export const OutlookPeriod = z
  .object({
    period: z.string().min(1),
    start: IsoDate,
    end: IsoDate,
    tested: z.number().int().nonnegative(),
    hits: z.number().int().nonnegative(),
    hitRate: z.number().min(0).max(100).nullable(),
    separate: z.number().int().nonnegative(),
    passed: z.boolean(),
  })
  .strict()
  .superRefine((p, ctx) => {
    if (p.hits > p.tested) ctx.addIssue({ code: "custom", path: ["hits"], message: "hits cannot exceed tested" });
    if ((p.tested === 0) !== (p.hitRate === null)) {
      ctx.addIssue({ code: "custom", path: ["hitRate"], message: "hitRate is null exactly when nothing was tested" });
    }
  });
export type OutlookPeriod = z.infer<typeof OutlookPeriod>;

const BandWindow = z.enum(["standard", "recent"]);

/** One horizon of an Outlook file: the band (or null), its window, its backtest and its status. */
export const OutlookHorizon = z
  .object({
    days: z.number().int().positive(),
    endDate: IsoDate,
    calendarIncomplete: z.boolean(),
    lower: z.number().positive().nullable(),
    upper: z.number().positive().nullable(),
    window: BandWindow,
    windowDays: z.number().int().positive(),
    sampleSize: z.number().int().nonnegative(),
    hitRate: z.array(OutlookPeriod).min(1),
    retry: z
      .object({ window: BandWindow, windowDays: z.number().int().positive(), hitRate: z.array(OutlookPeriod).min(1) })
      .strict()
      .nullable(),
    status: z.enum(["pass", "caution", "held"]),
  })
  .strict()
  .superRefine((h, ctx) => {
    if ((h.lower === null) !== (h.upper === null)) {
      ctx.addIssue({ code: "custom", path: ["upper"], message: "lower and upper must both be numbers or both be null" });
    } else if (h.lower !== null && h.upper !== null && h.lower > h.upper) {
      ctx.addIssue({ code: "custom", path: ["upper"], message: "lower must not exceed upper" });
    }
    if (h.lower === null && h.status !== "held") {
      ctx.addIssue({ code: "custom", path: ["status"], message: "a horizon without a band must be held" });
    }
  });
export type OutlookHorizon = z.infer<typeof OutlookHorizon>;

/**
 * `data/derived/outlook-{code}.json` (Story 5.3, FR-16/FR-19): one pair's No-Change Line and, per
 * horizon in ascending days, its Historical Range Band, backtest and status. Built only by
 * `buildOutlook()` (src/lib/analytics/outlook.ts); pages render it and never recompute it.
 */
export const OutlookFile = z
  .object({
    pair: Pair,
    asOf: IsoDate,
    noChange: z.number().positive(),
    horizons: z.array(OutlookHorizon).min(1),
  })
  .strict()
  .superRefine((f, ctx) => {
    f.horizons.forEach((h, i) => {
      const prev = f.horizons[i - 1];
      if (prev && !(prev.days < h.days)) {
        ctx.addIssue({ code: "custom", path: ["horizons", i, "days"], message: `Horizon days must be strictly ascending (${prev.days} → ${h.days})` });
      }
    });
  });
export type OutlookFile = z.infer<typeof OutlookFile>;

/** `data/latest.json`: per pair, the latest Rate and the previous one (null before a second Rate exists). */
export const LatestFile = z.record(
  Pair,
  z
    .object({ latest: Rate, previous: Rate.nullable() })
    .strict()
    .superRefine((e, ctx) => {
      if (e.previous && e.previous.pair !== e.latest.pair) {
        ctx.addIssue({ code: "custom", path: ["previous", "pair"], message: "previous and latest must be the same pair" });
      }
      if (e.previous && !(e.previous.date < e.latest.date)) {
        ctx.addIssue({ code: "custom", path: ["previous", "date"], message: "previous must be dated before latest" });
      }
    }),
).superRefine((file, ctx) => {
  for (const [key, entry] of Object.entries(file)) {
    if (entry.latest.pair !== key) {
      ctx.addIssue({ code: "custom", path: [key], message: `Key ${key} does not match Rate pair ${entry.latest.pair}` });
    }
  }
});
export type LatestFile = z.infer<typeof LatestFile>;

/** `data/meta.json` (AD-10): per pair, the latest Rate Date per source, plus when the file was generated. */
export const MetaFile = z
  .object({
    generatedAt: z.iso.datetime(),
    pairs: z.record(Pair, z.partialRecord(RateSourceId, IsoDate)),
  })
  .strict();
export type MetaFile = z.infer<typeof MetaFile>;

/** `data/calendar/tcmb.json` and `data/calendar/target.json`: holidays per source and year, one entry per source+year. */
export const CalendarFile = z.array(
  z
    .object({
      source: RateSourceId,
      year: z.number().int().min(2005).max(9999),
      holidays: z.array(IsoDate),
    })
    .strict()
    .superRefine((entry, ctx) => {
      entry.holidays.forEach((d, i) => {
        if (!d.startsWith(`${entry.year}-`)) {
          ctx.addIssue({ code: "custom", path: ["holidays", i], message: `${d} is not in ${entry.year}` });
        }
        const prev = entry.holidays[i - 1];
        if (prev !== undefined && !(prev < d)) {
          ctx.addIssue({ code: "custom", path: ["holidays", i], message: "Holidays must be strictly ascending" });
        }
      });
    }),
).superRefine((entries, ctx) => {
  const seen = new Set<string>();
  entries.forEach((e, i) => {
    const id = `${e.source}:${e.year}`;
    if (seen.has(id)) ctx.addIssue({ code: "custom", path: [i], message: `Duplicate calendar entry for ${e.source} ${e.year}` });
    seen.add(id);
  });
});
export type CalendarFile = z.infer<typeof CalendarFile>;

/**
 * One Upcoming Event in `data/calendar/events.json` (Story 4.1): a scheduled TCMB rate decision or
 * TÜİK CPI release. `date` stays a `YYYY-MM-DD` string; `officialUrl` is an https page on
 * tcmb.gov.tr or tuik.gov.tr (or a subdomain), checked on the parsed hostname.
 */
export const UpcomingEventEntry = z
  .object({
    id: z.string().min(1),
    type: z.enum(UPCOMING_EVENT_TYPES),
    date: IsoDate,
    officialUrl: z.string().refine(isOfficialUrl, { message: "Expected an https URL on tcmb.gov.tr or tuik.gov.tr (or a subdomain)" }),
  })
  .strict();
export type UpcomingEventEntry = z.infer<typeof UpcomingEventEntry>;

/** Same-day order (D5): a rate decision comes before a CPI release. */
const SAME_DAY_RANK: Readonly<Record<UpcomingEventEntry["type"], number>> = { "tcmb-decision": 0, "cpi-release": 1 };

/** `entry {i} ({id})`: how every failure names the bad entry. */
function entryLabel(i: number, raw: unknown): string {
  const id = typeof raw === "object" && raw !== null ? (raw as { id?: unknown }).id : undefined;
  return `entry ${i} (${typeof id === "string" && id !== "" ? id : "no id"})`;
}

/**
 * `data/calendar/events.json` (hand-edited, never written by the pipeline): Upcoming Events with
 * `id === "{type}-{date}"`, `officialUrl` on the type's own host, unique ids, ascending by date and, on the same date, `tcmb-decision`
 * before `cpi-release`. `[]` is valid. Every failure message names the entry by index and id.
 */
export const UpcomingCalendarFile = z
  .array(z.unknown())
  .superRefine((raw, ctx) => {
    const entries: UpcomingEventEntry[] = [];
    raw.forEach((value, i) => {
      const parsed = UpcomingEventEntry.safeParse(value);
      if (parsed.success) {
        entries.push(parsed.data);
        return;
      }
      for (const issue of parsed.error.issues) {
        const where = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
        ctx.addIssue({ code: "custom", path: [i, ...issue.path], message: `${entryLabel(i, value)}: ${where}${issue.message}` });
      }
    });
    if (entries.length !== raw.length) return;
    const seen = new Set<string>();
    entries.forEach((e, i) => {
      const label = entryLabel(i, e);
      if (e.id !== `${e.type}-${e.date}`) {
        ctx.addIssue({ code: "custom", path: [i, "id"], message: `${label}: id must be "${e.type}-${e.date}"` });
      }
      if (!isOfficialUrl(e.officialUrl, [OFFICIAL_HOST[e.type]])) {
        ctx.addIssue({ code: "custom", path: [i, "officialUrl"], message: `${label}: a ${e.type} officialUrl must be on ${OFFICIAL_HOST[e.type]} (or a subdomain)` });
      }
      if (seen.has(e.id)) {
        ctx.addIssue({ code: "custom", path: [i, "id"], message: `${label}: duplicate id` });
      }
      seen.add(e.id);
      const prev = entries[i - 1];
      if (prev === undefined) return;
      if (prev.date > e.date || (prev.date === e.date && SAME_DAY_RANK[prev.type] > SAME_DAY_RANK[e.type])) {
        ctx.addIssue({
          code: "custom",
          path: [i, "date"],
          message: `${label}: dates out of order (${prev.id} comes first; sort by date, tcmb-decision before cpi-release on the same day)`,
        });
      }
    });
  })
  .pipe(z.array(UpcomingEventEntry));
export type UpcomingCalendarFile = z.infer<typeof UpcomingCalendarFile>;

/** The series a `data/series/{id}.json` file may hold (Story 5.7; Epic 6 adds CPI and the policy rate). */
export const SeriesId = z.enum(["cpi-yoy", "policy-rate", "survey-usd-try"]);
export type SeriesId = z.infer<typeof SeriesId>;

/** The survey series shown on the USD/TRY Outlook (Story 5.7): its unit and its only source. */
export const SURVEY_SERIES = { id: "survey-usd-try", unit: "TRY", source: "TCMB_SURVEY" } as const;

/**
 * The official series shown on the Learn charts (Story 6.4), by id: their unit, their only source,
 * the allowed value range (inclusive) and whether every date is the first day of a month (a monthly
 * series). Every Observation of these is dated on or after `FIRST_DATE`. A `cpi-yoy` date is the
 * reference month (its first day), not the day TÜİK released the figure. Neither carries the
 * survey-only `surveyDate` or `targetDate`.
 */
export const OFFICIAL_SERIES = {
  /** TÜİK annual CPI inflation, monthly. */
  "cpi-yoy": { unit: "percent", source: "TUIK_EVDS", min: -50, max: 500, monthly: true },
  /** The TCMB policy rate. */
  "policy-rate": { unit: "percent", source: "TCMB_EVDS", min: 0, max: 200, monthly: false },
} as const satisfies Record<Exclude<SeriesId, "survey-usd-try">, { unit: string; source: SourceId; min: number; max: number; monthly: boolean }>;
export type OfficialSeriesId = keyof typeof OFFICIAL_SERIES;

/**
 * One value of a non-Rate series (Story 5.7; Epic 6's `<SeriesChart>` reuses it). `sourceLabel`
 * repeats the registry label of `source` so a file is readable on its own. A `survey-usd-try`
 * Observation is the year-end (or other target date) expectation of the TCMB Survey of Market
 * Participants: `targetDate` required, `unit` "TRY", `source` "TCMB_SURVEY". EVDS dates each survey
 * by month only, so `date` is the survey month as its first day (`2026-11-01` = the November 2026
 * survey) and `surveyDate`, when present, equals it (user decision 2026-12-08). A `cpi-yoy` or
 * `policy-rate` Observation (Story 6.4) follows its `OFFICIAL_SERIES` rules.
 */
export const Observation = z
  .object({
    series: SeriesId,
    date: IsoDate,
    /* Any finite number (Zod 4 numbers reject NaN and ±Infinity): CPI or a policy rate may be 0 or below. */
    value: z.number(),
    unit: z.string().trim().min(1),
    source: SourceId,
    sourceLabel: z.string().min(1),
    surveyDate: IsoDate.optional(),
    targetDate: IsoDate.optional(),
  })
  .strict()
  .superRefine((o, ctx) => {
    const label = sourceById(o.source).label.en;
    if (o.sourceLabel !== label) {
      ctx.addIssue({ code: "custom", path: ["sourceLabel"], message: `sourceLabel must be the registry label "${label}"` });
    }
    if (o.series === SURVEY_SERIES.id) {
      if (o.targetDate === undefined) {
        ctx.addIssue({ code: "custom", path: ["targetDate"], message: "A survey Observation must name its target date" });
      }
      if (!(o.value > 0)) {
        ctx.addIssue({ code: "custom", path: ["value"], message: "A survey Observation value must be above 0" });
      }
      if (o.unit !== SURVEY_SERIES.unit) {
        ctx.addIssue({ code: "custom", path: ["unit"], message: `A survey Observation is in ${SURVEY_SERIES.unit}` });
      }
      if (o.source !== SURVEY_SERIES.source) {
        ctx.addIssue({ code: "custom", path: ["source"], message: `A survey Observation comes from ${SURVEY_SERIES.source}` });
      }
      if (!o.date.endsWith("-01")) {
        ctx.addIssue({ code: "custom", path: ["date"], message: "A survey Observation is monthly: its date must be the first day of the survey month" });
      }
      if (o.surveyDate !== undefined && o.surveyDate !== o.date) {
        ctx.addIssue({ code: "custom", path: ["surveyDate"], message: "A survey Observation's surveyDate must equal its date (the survey month)" });
      }
    } else {
      const rules = OFFICIAL_SERIES[o.series];
      for (const key of ["surveyDate", "targetDate"] as const) {
        if (o[key] !== undefined) ctx.addIssue({ code: "custom", path: [key], message: `A ${o.series} Observation has no ${key} (survey only)` });
      }
      if (o.unit !== rules.unit) {
        ctx.addIssue({ code: "custom", path: ["unit"], message: `A ${o.series} Observation is in ${rules.unit}` });
      }
      if (o.source !== rules.source) {
        ctx.addIssue({ code: "custom", path: ["source"], message: `A ${o.series} Observation comes from ${rules.source}` });
      }
      if (!(o.value >= rules.min && o.value <= rules.max)) {
        ctx.addIssue({ code: "custom", path: ["value"], message: `A ${o.series} Observation value must be between ${rules.min} and ${rules.max} (got ${o.value})` });
      }
      if (o.date < FIRST_DATE) {
        ctx.addIssue({ code: "custom", path: ["date"], message: `A ${o.series} Observation must be dated on or after ${FIRST_DATE}` });
      }
      if (rules.monthly && !o.date.endsWith("-01")) {
        ctx.addIssue({ code: "custom", path: ["date"], message: `A ${o.series} Observation is monthly: its date must be the first day of the month` });
      }
    }
  });
export type Observation = z.infer<typeof Observation>;

/** `data/series/{id}.json`: Observations of one series, strictly ascending by date (no duplicates). `[]` is valid. */
export const SeriesFile = z.array(Observation).superRefine((obs, ctx) => {
  const first = obs[0];
  obs.forEach((o, i) => {
    if (first && o.series !== first.series) {
      ctx.addIssue({ code: "custom", path: [i, "series"], message: `Mixed series: ${o.series} in a ${first.series} file` });
    }
    const prev = obs[i - 1];
    if (prev && !(prev.date < o.date)) {
      ctx.addIssue({ code: "custom", path: [i, "date"], message: `Dates must be strictly ascending (${prev.date} → ${o.date})` });
    }
  });
});
export type SeriesFile = z.infer<typeof SeriesFile>;
