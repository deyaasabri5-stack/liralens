/**
 * Pure helpers of the History Chart crosshair (Story 2.3): snapping a date to a published Rate
 * Date, the keyboard steps, the Crosshair label lines and the live-region announcement. No DOM and
 * no Plot, so they are unit-tested directly (tests/unit/chart-crosshair.test.ts); only the lazy
 * chart chunk (crosshair-view.ts via rate-chart-draw.ts) imports them in the browser.
 *
 * `records` are ascending by Rate Date (as RatesFile guarantees) and every index returned points at
 * a real record: the crosshair never lands on a weekend, holiday or outage day.
 */
import type { Locale } from "../../../site.config";
import { isolateFor } from "../../i18n/bidi";
import { formatPercent, formatRateDate } from "../../i18n/format";
import { dirOf } from "../../i18n/locales";
import { t } from "../../i18n/t";
import { pctChange, previousRateDate } from "../../lib/analytics/change";
import type { Rate } from "../../lib/data/schemas";
import { derivedCaption } from "../../lib/rate-view";
import { sourceLabel } from "../../lib/sources";
import { formatChartValue, type ChartKind } from "./kind";
import { dayNumber, minusMonths, type Range } from "./range";

/** The keys that move the crosshair on the focused plot. */
export const STEP_KEYS = ["ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End"] as const;
export type StepKey = (typeof STEP_KEYS)[number];
export const isStepKey = (key: string): key is StepKey => (STEP_KEYS as readonly string[]).includes(key);

/** The keys that jump the crosshair to the previous / next Event Marker's day (Story 2.8). */
export const EVENT_STEP_KEYS = ["[", "]"] as const;
export type EventStepKey = (typeof EVENT_STEP_KEYS)[number];
export const isEventStepKey = (key: string): key is EventStepKey => (EVENT_STEP_KEYS as readonly string[]).includes(key);

/** What the crosshair text needs of an Event on the crosshair's day (an EventSliceEntry fits). */
export interface CrosshairEvent {
  readonly title: string;
  /** The language of `title` when it is a fallback (differs from the page language). */
  readonly titleLang?: string;
}

/**
 * The index of the record nearest to `isoDate` by UTC day distance; on a tie the earlier record.
 * Throws for no records.
 */
export function nearestIndex(records: readonly { readonly date: string }[], isoDate: string): number {
  const n = records.length;
  if (n === 0) throw new RangeError("nearestIndex: no records");
  const target = dayNumber(isoDate);
  // First record dated on or after the target (binary search).
  let lo = 0;
  let hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (dayNumber(records[mid]!.date) < target) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return 0;
  if (lo === n) return n - 1;
  const before = target - dayNumber(records[lo - 1]!.date);
  const after = dayNumber(records[lo]!.date) - target;
  return after < before ? lo : lo - 1;
}

/**
 * The index after pressing `key` at `index` (null: no crosshair yet, any step key places it on the
 * last record). ← → move one record; Home/End go to the first/last; PageUp goes to the latest
 * record dated on or before one calendar month earlier (day clamped to the month end), else the
 * first; PageDown to the earliest record on or after one month later, else the last. On range 1M,
 * PageUp/PageDown move `max(1, round(0.1 × n))` records instead. Always clamped to `[0, n-1]`.
 */
export function stepIndex(records: readonly { readonly date: string }[], index: number | null, key: StepKey, range: Range): number {
  const n = records.length;
  if (n === 0) throw new RangeError("stepIndex: no records");
  const last = n - 1;
  if (index === null) return last;
  const i = Math.min(Math.max(0, Math.round(index)), last);
  const clamp = (v: number) => Math.min(Math.max(0, v), last);
  switch (key) {
    case "ArrowLeft":
      return clamp(i - 1);
    case "ArrowRight":
      return clamp(i + 1);
    case "Home":
      return 0;
    case "End":
      return last;
    case "PageUp":
    case "PageDown": {
      const up = key === "PageUp";
      if (range === "1M") {
        const step = Math.max(1, Math.round(0.1 * n));
        return clamp(up ? i - step : i + step);
      }
      const target = minusMonths(records[i]!.date, up ? 1 : -1);
      if (up) {
        for (let j = i; j >= 0; j--) if (records[j]!.date <= target) return j;
        return 0;
      }
      for (let j = i; j <= last; j++) if (records[j]!.date >= target) return j;
      return last;
    }
  }
}

/** The derived-rate line of `record`, or null for a direct Rate (same rule as the Rate header). */
export function derivedLine(record: Rate, lang: Locale, pegText: string | null): string | null {
  const derived = derivedCaption(lang, record);
  if (derived === null) return null;
  if (derived.kind === "peg") return pegText && pegText.length > 0 ? pegText : null;
  return derived.text;
}

/**
 * The Crosshair label's lines: the Rate Date, the Rate, the Data Source and, for a derived (or
 * pegged) Rate, the derived line (`pegText` is the reviewed `derived-peg` fixed text, plain).
 * In Arabic the date, Rate and source are bidi-isolated (Story 7.6, D5). For the lira strength index
 * (`kind`), the value has 2 decimals and there is no derived line.
 */
export function crosshairLabel(record: Rate, lang: Locale, pegText: string | null = null, kind: ChartKind = "rate"): string[] {
  // Story 7.6: each value is bidi-isolated in Arabic (the label reads in the page direction).
  const lines = [formatRateDate(record.date, lang), formatChartValue(record.value, lang, kind), sourceLabel(record.source, lang)].map((s) =>
    isolateFor(lang, s),
  );
  const derived = kind === "liraIndex" ? null : derivedLine(record, lang, pegText);
  if (derived !== null) lines.push(derived);
  return lines;
}

/** One Crosshair label line, with the language (and direction) it is shown in when it differs from the page. */
export interface CrosshairLine {
  readonly text: string;
  readonly lang?: string;
  readonly dir?: "ltr" | "rtl";
}

/**
 * `crosshairLabel` as lines for the DOM (Story 7.7, D3): the derived-peg line carries `pegLang`, the
 * language the reviewed `derived-peg` text is shown in when it fell back, plus `dir` when that
 * language's direction differs from the page's (English on an Arabic page).
 */
export function crosshairLabelLines(
  record: Rate,
  lang: Locale,
  pegText: string | null,
  pegLang: Locale | null = null,
  kind: ChartKind = "rate",
): CrosshairLine[] {
  const lines = crosshairLabel(record, lang, pegText, kind);
  const isPeg = derivedCaption(lang, record)?.kind === "peg" && pegText !== null && pegText.length > 0;
  return lines.map((text, i) => {
    if (!isPeg || i !== lines.length - 1 || pegLang === null || pegLang === lang) return { text };
    const dir = dirOf(pegLang);
    return dir === dirOf(lang) ? { text, lang: pegLang } : { text, lang: pegLang, dir };
  });
}

/**
 * The Crosshair label's Event lines (Story 2.8), one per Event on the crosshair's day, after the
 * `crosshairLabel` lines: "Event: {title}", with the title's language for a fallback title.
 */
export function crosshairEventLines(events: readonly CrosshairEvent[], lang: Locale): { text: string; lang?: string }[] {
  return events.map((e) => {
    const text = t(lang, "Chart.eventCell", { title: e.title });
    return e.titleLang === undefined || e.titleLang === lang ? { text } : { text, lang: e.titleLang };
  });
}

/**
 * The Crosshair label's gap line (Story 2.9, FR-12): "No explanation recorded yet for this move." when
 * `unexplained` (the crosshair's day is an unexplained Large Move of the pair and has no Event
 * Marker), else nothing. It goes last, after the `crosshairLabel` and `crosshairEventLines` lines.
 */
export function crosshairGapLines(unexplained: boolean, lang: Locale): string[] {
  return unexplained ? [t(lang, "Chart.noExplanation")] : [];
}

/** Private-use marks standing in for the Event titles while the template is filled (never in a title). */
const titleMark = (i: number) => `\uE000${i}\uE001`;
const TITLE_MARK = /\uE000(\d+)\uE001/;

/** `text` as a part in the page language, or in `partLang` (+ `dir` when its direction differs from the page's). */
function part(text: string, lang: Locale, partLang?: string): CrosshairLine {
  if (partLang === undefined || partLang === lang) return { text };
  const dir = dirOf(partLang as Locale);
  return dir === dirOf(lang) ? { text, lang: partLang } : { text, lang: partLang, dir };
}

/**
 * The live-region text for `records[index]` as parts (Story 7.12, D6): date, Rate per unit, the change
 * from the previous record (omitted with no previous record, no computable change, or a Data Source
 * switch, as the Change badge), the Events on that day (Story 2.8; titles joined by "; ", omitted when
 * none) and the source; a derived Rate appends ". {derived line}". With `unexplained` (Story 2.9) the
 * gap sentence "No explanation recorded yet for this move." comes last, as its own sentence.
 *
 * A part shown in another language than the page's carries that `lang` (plus `dir` when its direction
 * differs, e.g. English on an Arabic page): a fallback Event title (its `titleLang`) and the fallback
 * `derived-peg` text (`pegLang`), so the live region marks the language of each part as the label does.
 * Adjacent page-language parts are merged; the parts' texts joined are `crosshairAnnouncement`.
 *
 * For the lira strength index (`kind`, follow-up of 2026-12-08) the text reads "{date}, index
 * {value}, {change}, source {source}" (its chart has no Events, no derived line and no Large Moves).
 */
export function crosshairAnnouncementParts(
  records: readonly Rate[],
  index: number,
  lang: Locale,
  pegText: string | null = null,
  events: readonly CrosshairEvent[] = [],
  unexplained = false,
  pegLang: Locale | null = null,
  kind: ChartKind = "rate",
): CrosshairLine[] {
  const cur = records[index];
  if (cur === undefined) throw new RangeError(`crosshairAnnouncement: no record at ${index}`);
  const prevDate = previousRateDate(records, cur.date);
  const prev = prevDate === null ? undefined : records.find((r) => r.date === prevDate);
  const pct = prev === undefined || prev.source !== cur.source ? null : pctChange(prev.value, cur.value);
  let change: string | null = null;
  if (pct !== null) {
    const magnitude = formatPercent(pct, lang, { signed: false });
    change =
      magnitude === formatPercent(0, lang, { signed: false })
        ? t(lang, "Chart.crosshairUnchanged")
        : t(lang, pct > 0 ? "Chart.crosshairUp" : "Chart.crosshairDown", { pct: magnitude });
  }
  const vars = {
    date: formatRateDate(cur.date, lang),
    rate: formatChartValue(cur.value, lang, kind),
    code: cur.pair.split("/")[0] ?? cur.pair,
    source: sourceLabel(cur.source, lang),
  };
  if (kind === "liraIndex") {
    const indexVars = { date: vars.date, value: vars.rate, source: vars.source };
    return [
      {
        text: change === null ? t(lang, "Lira.crosshairAnnounceNoChange", indexVars) : t(lang, "Lira.crosshairAnnounce", { ...indexVars, change }),
      },
    ];
  }
  // Each title is filled in as a mark, then split out as its own part.
  const event = events.length === 0 ? null : events.map((_, i) => titleMark(i)).join("; ");
  let text: string;
  if (event === null) {
    text = change === null ? t(lang, "Chart.crosshairAnnounceNoChange", vars) : t(lang, "Chart.crosshairAnnounce", { ...vars, change });
  } else {
    text =
      change === null
        ? t(lang, "Chart.crosshairAnnounceEventNoChange", { ...vars, event })
        : t(lang, "Chart.crosshairAnnounceEvent", { ...vars, change, event });
  }
  const parts: CrosshairLine[] = [];
  const pieces = text.split(TITLE_MARK);
  pieces.forEach((piece, i) => {
    if (i % 2 === 0) {
      if (piece !== "") parts.push({ text: piece });
      return;
    }
    const e = events[Number(piece)]!;
    parts.push(part(e.title, lang, e.titleLang));
  });
  const derived = derivedLine(cur, lang, pegText);
  if (derived !== null) {
    const isPeg = derivedCaption(lang, cur)?.kind === "peg";
    parts.push({ text: ". " }, part(derived, lang, isPeg && pegLang !== null ? pegLang : undefined));
  }
  if (unexplained) {
    const sentence = t(lang, "Chart.noExplanation");
    const sofar = parts.map((p) => p.text).join("");
    parts.push({ text: sofar.endsWith(".") ? ` ${sentence}` : `. ${sentence}` });
  }
  // Merge adjacent page-language parts.
  const merged: CrosshairLine[] = [];
  for (const p of parts) {
    const last = merged.at(-1);
    if (last !== undefined && last.lang === undefined && p.lang === undefined) merged[merged.length - 1] = { text: last.text + p.text };
    else merged.push(p);
  }
  return merged;
}

/** The live-region text for `records[index]`: `crosshairAnnouncementParts` joined (see there). */
export function crosshairAnnouncement(
  records: readonly Rate[],
  index: number,
  lang: Locale,
  pegText: string | null = null,
  events: readonly CrosshairEvent[] = [],
  unexplained = false,
  kind: ChartKind = "rate",
): string {
  return crosshairAnnouncementParts(records, index, lang, pegText, events, unexplained, null, kind)
    .map((p) => p.text)
    .join("");
}
