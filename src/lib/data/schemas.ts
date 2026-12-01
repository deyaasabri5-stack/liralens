/**
 * Zod schemas for every file in data/ (AD-14). The pipeline validates against these before
 * writing; the site validates against them when reading. No other data shapes exist.
 */
import { z } from "astro/zod";
import { launchCurrencies } from "../currencies.ts";
import { SOURCE_IDS } from "../sources.ts";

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
export const Method = z.enum(["direct", "derived"]);

/** Codes that may appear as `CODE/TRY`: the Launch Currencies plus the Lira Basket (Phase-2 is not convertible). */
const PAIR_BASES = new Set<string>([...launchCurrencies().map((c) => c.code), "BASKET"]);

export const Pair = z.string().refine(
  (p) => {
    const [base, quote, ...rest] = p.split("/");
    return rest.length === 0 && quote === "TRY" && base !== undefined && PAIR_BASES.has(base);
  },
  { message: "Expected CODE/TRY with a Launch Currency code or BASKET" },
);

/** The canonical Rate record (AD-3). `value` is TRY per 1 unit, after the unit multiplier. */
export const Rate = z
  .object({
    pair: Pair,
    date: IsoDate,
    value: z.number().positive() /* Zod 4 numbers reject NaN and ±Infinity */,
    source: SourceId,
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
    pairs: z.record(Pair, z.partialRecord(SourceId, IsoDate)),
  })
  .strict();
export type MetaFile = z.infer<typeof MetaFile>;

/** `data/calendar/tcmb.json` and `data/calendar/target.json`: holidays per source and year, one entry per source+year. */
export const CalendarFile = z.array(
  z
    .object({
      source: SourceId,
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
