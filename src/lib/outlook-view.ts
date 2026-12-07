/**
 * View logic for the Outlook page (Story 5.5, FR-16, FR-18, FR-20). Pure: one pair's Outlook file
 * (`data/derived/outlook-{code}.json`), its rates file, the registry and BAND_CONFIG in, everything
 * the page shows out, formatted through src/i18n/format.ts. Nothing here computes a band or a
 * status: the No-Change Line, the band edges, the end dates and the statuses come only from the
 * file that `buildOutlook()` wrote.
 *
 * - Held horizons (`status: "held"`) are left out of everything: chart data, summary and table
 *   (Story 5.5 D3: a held band is never published, even for a moment). Caution horizons are shown
 *   like passed ones.
 * - Story 5.6: one Horizon chip per horizon in the file (held ones included, marked held), the
 *   summary of every visible horizon (the browser swaps them when a chip is selected; it never
 *   builds one), and a note per caution or held horizon, in horizon order. A caution note names
 *   every failed period of the reported run with its hit rate, formatted as on Sources & Method.
 * - The selected horizon is the first visible one in `HORIZON_PREFERENCE` (20, then 5, then 60).
 *   With every horizon held there is none: the chart shows history and the No-Change Line only and
 *   the summary is its first sentence.
 * - The chart's inline data holds the last `HISTORY_RECORDS` records of the pair's rates file dated
 *   on or before `asOf`, plus the visible bands with their labels: the browser only draws it.
 */
import type { Locale } from "../../site.config";
import { formatList, formatPercent, formatRate, formatRateDate, formatWholeNumber, formatWholePercent } from "../i18n/format";
import { isolateFor } from "../i18n/bidi";
import { t } from "../i18n/t";
import { BAND_CONFIG } from "./analytics/outlook";
import { byCode } from "./currencies";
import type { OutlookFile, OutlookHorizon, Rate } from "./data/schemas";
import { fillPlaceholders } from "./fill-placeholders";
import { periodLabel } from "./outlook-method-view";
import { sourceLabel } from "./sources";

/** The order a horizon is selected in: 20 trading days, else 5, else 60 (Story 5.5). */
export const HORIZON_PREFERENCE = [20, 5, 60] as const;

/** How many of the pair's most recent records (dated on or before `asOf`) the chart draws as history. */
export const HISTORY_RECORDS = 120;

/** Every placeholder the Outlook explanation (`outlook-explanation`) may use. */
export const OUTLOOK_EXPLANATION_PLACEHOLDERS = ["pair", "days"] as const;
export type OutlookExplanationPlaceholder = (typeof OUTLOOK_EXPLANATION_PLACEHOLDERS)[number];

/**
 * Every placeholder the all-held explanation (`outlook-explanation-all-held`, user decision
 * 2026-12-07) may use: no horizon is shown, so only the pair.
 */
export const OUTLOOK_ALL_HELD_PLACEHOLDERS = ["pair"] as const;
export type OutlookAllHeldPlaceholder = (typeof OUTLOOK_ALL_HELD_PLACEHOLDERS)[number];

/** One visible (not held) horizon, with its band. */
export interface VisibleHorizon {
  readonly days: number;
  readonly endDate: string;
  readonly lower: number;
  readonly upper: number;
  readonly selected: boolean;
  /** "20 trading days". */
  readonly label: string;
  readonly endDateText: string;
  readonly lowerText: string;
  readonly upperText: string;
  /** The text summary while this horizon is selected. */
  readonly summary: string;
}

/** One band as the chart draws it. */
export interface OutlookChartBand {
  readonly days: number;
  readonly endDate: string;
  readonly lower: number;
  readonly upper: number;
  /** The edge label ("20 trading days: 33.9000–35.6000"), drawn while this band is selected. */
  readonly label: string;
}

/** One Horizon chip (Story 5.6): a native radio. */
export interface OutlookChip {
  readonly days: number;
  /** The visible text: "20". */
  readonly text: string;
  /** The accessible name: "20 trading days". */
  readonly name: string;
  readonly status: OutlookHorizon["status"];
  readonly checked: boolean;
  /** The id of this horizon's caution or held note (its `aria-describedby`), or `null` (pass). */
  readonly noteId: string | null;
  /** The text summary while this chip is selected; `null` for a held chip (never selected). */
  readonly summary: string | null;
}

/** A caution or held note under the chips (Story 5.6), always shown. */
export interface OutlookNote {
  readonly days: number;
  readonly id: string;
  readonly kind: "caution" | "held";
  /** "20 trading days": the note starts with it. */
  readonly label: string;
  readonly text: string;
  /** The text of the link to the backtest results ("See the test results →", "See why →"). */
  readonly linkText: string;
}

/** The chart's inline data (JSON): drawn as is, never recomputed. */
export interface OutlookChartData {
  readonly lang: Locale;
  /** The latest EVDS Rate Date: where the No-Change Line and the bands start. */
  readonly asOf: string;
  readonly noChange: number;
  /** Where the No-Change Line ends: the furthest visible end date (the furthest end date of any horizon when all are held). */
  readonly lineEnd: string;
  /** `[date, value]`, ascending. */
  readonly history: readonly (readonly [string, number])[];
  /** The visible bands, ascending days. */
  readonly bands: readonly OutlookChartBand[];
  /** The band selected by default (solid and labelled), or `null` when every horizon is held. */
  readonly selectedDays: number | null;
}

/** One row of the "View as table" table. */
export interface OutlookTableRow {
  readonly days: number;
  readonly label: string;
  readonly endDate: string;
  readonly endDateText: string;
  readonly lower: string;
  readonly upper: string;
  readonly noChange: string;
}

export interface OutlookTable {
  readonly caption: string;
  /** Horizon, End date, Lower, Upper, No-Change Line. */
  readonly headers: readonly string[];
  readonly rows: readonly OutlookTableRow[];
}

/** Everything one Outlook page shows. */
export interface OutlookView {
  readonly code: string;
  readonly pair: string;
  /** "USD/TRY Outlook": the h1 and the page part of the title. */
  readonly title: string;
  /** The plot's accessible name: "USD/TRY Outlook chart". */
  readonly chartName: string;
  /** The selected horizon's days, or `null` when every horizon is held. */
  readonly selectedDays: number | null;
  readonly horizons: readonly VisibleHorizon[];
  /** One chip per horizon of the file, ascending days (Story 5.6). */
  readonly chips: readonly OutlookChip[];
  /** The caution and held notes, in horizon order (Story 5.6). */
  readonly notes: readonly OutlookNote[];
  /** Every horizon is held: no band is drawn and the table is not shown. */
  readonly allHeld: boolean;
  /** "No shaded area is shown for USD/TRY right now: …" while `allHeld`, else `null`. */
  readonly allHeldText: string | null;
  readonly noChangeText: string;
  readonly summary: string;
  readonly table: OutlookTable;
  /** "TCMB EVDS · 25 Nov 2026". */
  readonly caption: string;
  readonly explanationVars: Readonly<Record<OutlookExplanationPlaceholder, string>>;
  readonly chartData: OutlookChartData;
}

/** "How many of 10 cases": (upper − lower percentile) × 10, from BAND_CONFIG (8 for 10th–90th). */
export function casesInTen(): number {
  const { lower, upper } = BAND_CONFIG.percentiles;
  const n = (upper - lower) * 10;
  const rounded = Math.round(n);
  if (Math.abs(n - rounded) > 1e-9) throw new RangeError(`BAND_CONFIG percentiles do not give a whole number of 10 cases: ${n}`);
  return rounded;
}

/** The selected horizon among `visible` days: the first of `HORIZON_PREFERENCE`, then any other, ascending. */
export function selectHorizon(visible: readonly number[]): number | null {
  for (const days of HORIZON_PREFERENCE) if (visible.includes(days)) return days;
  return [...visible].sort((a, b) => a - b)[0] ?? null;
}

/** The last `HISTORY_RECORDS` records of `rates` dated on or before `asOf`, as `[date, value]`. */
export function outlookHistory(rates: readonly Rate[], asOf: string): [string, number][] {
  return rates
    .filter((r) => r.date <= asOf)
    .slice(-HISTORY_RECORDS)
    .map((r) => [r.date, r.value]);
}

/**
 * The view of `code`'s Outlook `file` in `lang`. `rates` is the pair's rates file (`null` when it
 * does not exist: no history is drawn). Throws when `code` has no Outlook or the file is another pair's.
 */
export function outlookView(code: string, file: OutlookFile, rates: readonly Rate[] | null, lang: Locale): OutlookView {
  const currency = byCode(code);
  if (!currency?.outlook) throw new Error(`outlookView: ${JSON.stringify(code)} has no Outlook (outlook: true in src/lib/currencies.ts)`);
  const pair = `${currency.code}/TRY`;
  if (file.pair !== pair) throw new Error(`outlookView: the ${pair} Outlook file holds ${file.pair}`);

  const shown = file.horizons.filter((h) => h.status !== "held" && h.lower !== null && h.upper !== null);
  const selectedDays = selectHorizon(shown.map((h) => h.days));
  const daysText = (days: number) => t(lang, "Outlook.tradingDays", { days: formatWholeNumber(days, lang) });
  const noChangeText = formatRate(file.noChange, lang);
  const first = t(lang, "Outlook.summaryNoChange", { noChange: noChangeText });
  const horizons: VisibleHorizon[] = shown.map((h) => {
    const lowerText = formatRate(h.lower as number, lang);
    const upperText = formatRate(h.upper as number, lang);
    return {
      days: h.days,
      endDate: h.endDate,
      lower: h.lower as number,
      upper: h.upper as number,
      selected: h.days === selectedDays,
      label: daysText(h.days),
      endDateText: formatRateDate(h.endDate, lang),
      lowerText,
      upperText,
      summary: `${first} ${t(lang, "Outlook.summaryBand", {
        days: formatWholeNumber(h.days, lang),
        lower: lowerText,
        upper: upperText,
        n: formatWholeNumber(casesInTen(), lang),
        total: formatWholeNumber(10, lang),
      })}`,
    };
  });
  const selected = horizons.find((h) => h.selected) ?? null;
  const summary = selected === null ? first : selected.summary;

  const noteIdOf = (days: number) => `outlook-note-${currency.code.toLowerCase()}-${days}`;
  const notes: OutlookNote[] = file.horizons.flatMap((h): OutlookNote[] => {
    if (h.status === "pass") return [];
    const base = { days: h.days, id: noteIdOf(h.days), label: daysText(h.days) };
    if (h.status === "held") return [{ ...base, kind: "held", text: t(lang, "Outlook.held"), linkText: t(lang, "Outlook.heldLink") }];
    return [{ ...base, kind: "caution", text: cautionText(pair, h, lang), linkText: t(lang, "Outlook.cautionLink") }];
  });
  const chips: OutlookChip[] = file.horizons.map((h) => {
    const visible = horizons.find((v) => v.days === h.days) ?? null;
    return {
      days: h.days,
      text: formatWholeNumber(h.days, lang),
      name: daysText(h.days),
      status: visible === null ? "held" : h.status,
      checked: h.days === selectedDays,
      noteId: notes.find((n) => n.days === h.days)?.id ?? null,
      summary: visible?.summary ?? null,
    };
  });
  const allHeld = horizons.length === 0;

  const furthest = (dates: readonly string[]) => dates.reduce((a, b) => (b > a ? b : a), file.asOf);
  const lineEnd = horizons.length > 0 ? furthest(horizons.map((h) => h.endDate)) : furthest(file.horizons.map((h) => h.endDate));

  const asOfText = formatRateDate(file.asOf, lang);
  return {
    code: currency.code,
    pair,
    title: t(lang, "Outlook.title", { pair }),
    chartName: t(lang, "Outlook.chartName", { pair }),
    selectedDays,
    horizons,
    chips,
    notes,
    allHeld,
    allHeldText: allHeld ? t(lang, "Outlook.allHeld", { pair }) : null,
    noChangeText,
    summary,
    table: {
      caption: t(lang, "Outlook.tableCaption", { pair, date: asOfText }),
      headers: [
        t(lang, "Outlook.colHorizon"),
        t(lang, "Outlook.colEndDate"),
        t(lang, "Outlook.colLower"),
        t(lang, "Outlook.colUpper"),
        t(lang, "Outlook.colNoChange"),
      ],
      rows: horizons.map((h) => ({
        days: h.days,
        label: h.label,
        endDate: h.endDate,
        endDateText: h.endDateText,
        lower: h.lowerText,
        upper: h.upperText,
        noChange: noChangeText,
      })),
    },
    caption: `${isolateFor(lang, sourceLabel("TCMB_EVDS", lang))} · ${isolateFor(lang, asOfText)}`,
    explanationVars: outlookExplanationVars(pair, selectedDays, lang),
    chartData: {
      lang,
      asOf: file.asOf,
      noChange: file.noChange,
      lineEnd,
      history: rates === null ? [] : outlookHistory(rates, file.asOf),
      bands: horizons.map((h) => ({
        days: h.days,
        endDate: h.endDate,
        lower: h.lower,
        upper: h.upper,
        label: t(lang, "Outlook.bandLabel", { days: formatWholeNumber(h.days, lang), lower: h.lowerText, upper: h.upperText }),
      })),
      selectedDays,
    },
  };
}

/**
 * The caution text of horizon `h` (status caution) in `lang`: every period of the reported run
 * that did not pass, with its hit rate formatted as in the Sources & Method backtest table, and the
 * target from BAND_CONFIG. Throws, naming the pair, when no tested period failed (nothing to disclose).
 */
export function cautionText(pair: string, h: OutlookHorizon, lang: Locale): string {
  const failed = h.hitRate.filter((p) => !p.passed && p.hitRate !== null);
  if (failed.length === 0) throw new Error(`cautionText: ${pair} ${h.days} trading days is a caution with no failed tested period`);
  const target = formatWholePercent(BAND_CONFIG.hitRate.target / 100, lang);
  const rate = (value: number) => formatPercent(value, lang, { signed: false });
  const [only] = failed;
  if (failed.length === 1 && only !== undefined) {
    return t(lang, "Outlook.cautionOne", { period: periodLabel(only.start, only.end, lang), hitRate: rate(only.hitRate as number), target });
  }
  const results = formatList(
    failed.map((p) => t(lang, "Outlook.cautionResult", { period: periodLabel(p.start, p.end, lang), hitRate: rate(p.hitRate as number) })),
    lang,
  );
  return t(lang, "Outlook.cautionMany", { results, target });
}

/**
 * The explanation's placeholder values in `lang` (the language it is shown in): the pair and the
 * selected horizon's days (the first of `HORIZON_PREFERENCE` when every horizon is held).
 */
export function outlookExplanationVars(
  pair: string,
  selectedDays: number | null,
  lang: Locale,
): Record<OutlookExplanationPlaceholder, string> {
  return { pair, days: formatWholeNumber(selectedDays ?? HORIZON_PREFERENCE[0], lang) };
}

/**
 * The rendered explanation `html` (fixed text `outlook-explanation`, shown in `lang`) with its
 * placeholders filled. Throws, naming the file, on an unknown placeholder or a leftover brace.
 */
export function outlookExplanationHtml(html: string, vars: Readonly<Record<OutlookExplanationPlaceholder, string>>, lang: Locale): string {
  return fillPlaceholders(html, vars, `src/content/fixed/outlook-explanation/${lang}.md`);
}

/**
 * The rendered all-held explanation `html` (fixed text `outlook-explanation-all-held`, shown in
 * `lang`) with `{pair}` filled. Throws, naming the file, on an unknown placeholder (e.g. `{days}`:
 * no horizon is shown) or a leftover brace.
 */
export function outlookAllHeldExplanationHtml(html: string, pair: string, lang: Locale): string {
  const vars: Record<OutlookAllHeldPlaceholder, string> = { pair };
  return fillPlaceholders(html, vars, `src/content/fixed/outlook-explanation-all-held/${lang}.md`);
}
