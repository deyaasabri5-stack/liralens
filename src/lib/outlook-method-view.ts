/**
 * View logic for the Sources & Method "Outlook bands" (#outlook-method) and "Backtest results"
 * (#outlook-backtest) sections (Story 5.4, FR-19, FR-20, FR-28). Pure: BAND_CONFIG, the registry
 * and the Outlook files in, display text out. Nothing here computes a band or a status: those come
 * only from the `data/derived/outlook-{code}.json` files that `buildOutlook()` wrote.
 *
 * The reviewed prose (src/content/fixed/sources-outlook-method/ and sources-outlook-backtest/{lang}.md)
 * holds no numbers: every number is a `{name}` placeholder filled here from BAND_CONFIG and the
 * registry, through src/i18n/format.ts. Anything else in braces fails the build.
 *
 * `assertOutlookFiles` is the backtest gate (FR-19): a page that shows Outlook backtests fails its
 * build, naming the pair and the file, when an `outlook: true` pair has no file or an empty backtest.
 */
import { join } from "node:path";
import type { Locale } from "../../site.config";
import {
  formatExactNumber,
  formatList,
  formatPercent,
  formatRateDate,
  formatRateDateRange,
  formatWholeNumber,
  formatWholePercent,
} from "../i18n/format";
import { t } from "../i18n/t";
import { BAND_CONFIG, type TestPeriod } from "./analytics/outlook";
import { basketComponents, launchCurrencies } from "./currencies";
import type { OutlookFile, OutlookHorizon, OutlookPeriod } from "./data/schemas";
import { fillPlaceholders } from "./fill-placeholders";
import { basketCaption } from "./rate-view";

/** Every placeholder the method prose (`sources-outlook-method`) may use. */
export const OUTLOOK_METHOD_PLACEHOLDERS = [
  "lowerPercentile",
  "upperPercentile",
  "window",
  "horizons",
  "minSample",
  "minSeparate",
  "basket",
  "basketFormula",
] as const;
export type OutlookMethodPlaceholder = (typeof OUTLOOK_METHOD_PLACEHOLDERS)[number];

/** Every placeholder the backtest prose (`sources-outlook-backtest`) may use. */
export const OUTLOOK_BACKTEST_PLACEHOLDERS = [
  "testPeriods",
  "passMin",
  "passMax",
  "target",
  "heldBelow",
  "recentWindow",
  "longestHorizon",
  "separateColumn",
  "passed",
  "caution",
  "held",
] as const;
export type OutlookBacktestPlaceholder = (typeof OUTLOOK_BACKTEST_PLACEHOLDERS)[number];

export type OutlookProseId = "sources-outlook-method" | "sources-outlook-backtest";

/** A hit-rate threshold (in percent) as a whole percent, e.g. 70 → "70%" (en), "%70" (tr). */
const thresholdText = (percent: number, lang: Locale): string => formatWholePercent(percent / 100, lang);

/** The `basketWeight` components of the Lira Basket as "0.5 × USD/TRY + 0.5 × EUR/TRY" (weights exact). */
export function basketFormula(lang: Locale): string {
  return basketComponents()
    .map((c) => `${formatExactNumber(c.basketWeight, lang)} × ${c.code}/TRY`)
    .join(" + ");
}

/** A configured test period as text: the year for a full calendar year, "since …" for an open end, else the date range. */
export function testPeriodLabel(period: TestPeriod, lang: Locale): string {
  if (period.end === null) return t(lang, "Sources.outlookSince", { date: formatRateDate(period.start, lang) });
  return periodLabel(period.start, period.end, lang);
}

/**
 * A backtest period as text: the year when it spans exactly one full calendar year
 * (`YYYY-01-01` … `YYYY-12-31`), else `formatRateDateRange(start, end)`.
 */
export function periodLabel(start: string, end: string, lang: Locale): string {
  const year = start.slice(0, 4);
  if (start === `${year}-01-01` && end === `${year}-12-31`) return year;
  return formatRateDateRange(start, end, lang);
}

/** The value of every method-prose placeholder in `lang` (the language the prose is shown in). */
export function outlookMethodVars(lang: Locale): Record<OutlookMethodPlaceholder, string> {
  const { percentiles, windowDays, horizons, minSample, minSeparate } = BAND_CONFIG;
  return {
    lowerPercentile: formatWholePercent(percentiles.lower, lang),
    upperPercentile: formatWholePercent(percentiles.upper, lang),
    window: formatWholeNumber(windowDays, lang),
    horizons: formatList(horizons.map((h) => formatWholeNumber(h, lang)), lang),
    minSample: formatWholeNumber(minSample, lang),
    minSeparate: formatWholeNumber(minSeparate, lang),
    basket: basketCaption(lang),
    basketFormula: basketFormula(lang),
  };
}

/** The value of every backtest-prose placeholder in `lang` (the language the prose is shown in). */
export function outlookBacktestVars(lang: Locale): Record<OutlookBacktestPlaceholder, string> {
  const { hitRate, recentWindowDays, horizons, testPeriods } = BAND_CONFIG;
  return {
    testPeriods: formatList(testPeriods.map((p) => testPeriodLabel(p, lang)), lang),
    passMin: thresholdText(hitRate.passMin, lang),
    passMax: thresholdText(hitRate.passMax, lang),
    target: thresholdText(hitRate.target, lang),
    heldBelow: thresholdText(hitRate.heldBelow, lang),
    recentWindow: formatWholeNumber(recentWindowDays, lang),
    longestHorizon: formatWholeNumber(Math.max(...horizons), lang),
    separateColumn: t(lang, "Sources.backtestSeparate"),
    passed: t(lang, "Sources.statusPass"),
    caution: t(lang, "Sources.statusCaution"),
    held: t(lang, "Sources.statusHeld"),
  };
}

/**
 * The rendered prose `html` of fixed text `id` shown in `lang`, with its placeholders filled.
 * Throws, naming the file, on an unknown placeholder or a leftover brace.
 */
export function outlookProseHtml(id: OutlookProseId, html: string, lang: Locale): string {
  const vars = id === "sources-outlook-method" ? outlookMethodVars(lang) : outlookBacktestVars(lang);
  return fillPlaceholders(html, vars, `src/content/fixed/${id}/${lang}.md`);
}

/** One row of the method settings table. */
export interface SettingRow {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  /** The value is a formula, shown left to right in every language. */
  readonly ltr?: boolean;
}

/** A percentile fraction as a whole number, e.g. 0.1 → "10"; throws when it is not a whole percentile. */
function percentileNumber(fraction: number, lang: Locale): string {
  const n = Math.round(fraction * 100);
  if (Math.abs(fraction * 100 - n) > 1e-9) throw new RangeError(`Not a whole percentile: ${fraction}`);
  return formatWholeNumber(n, lang);
}

/** The method settings, every value from BAND_CONFIG or the registry. */
export function methodSettingsRows(lang: Locale): SettingRow[] {
  const c = BAND_CONFIG;
  const days = (n: number) => t(lang, "Sources.outlookTradingDays", { n: formatWholeNumber(n, lang) });
  return [
    { key: "window", label: t(lang, "Sources.outlookWindow"), value: days(c.windowDays) },
    { key: "recentWindow", label: t(lang, "Sources.outlookRecentWindow"), value: days(c.recentWindowDays) },
    {
      key: "percentiles",
      label: t(lang, "Sources.outlookPercentiles"),
      value: t(lang, "Sources.outlookPercentilesValue", {
        lower: percentileNumber(c.percentiles.lower, lang),
        upper: percentileNumber(c.percentiles.upper, lang),
        middle: formatWholePercent(c.percentiles.upper - c.percentiles.lower, lang),
      }),
    },
    {
      key: "horizons",
      label: t(lang, "Sources.outlookHorizons"),
      value: t(lang, "Sources.outlookTradingDays", { n: formatList(c.horizons.map((h) => formatWholeNumber(h, lang)), lang) }),
    },
    { key: "tradingDay", label: t(lang, "Sources.outlookTradingDay"), value: t(lang, "Sources.outlookTradingDayValue") },
    { key: "minSample", label: t(lang, "Sources.outlookMinSample"), value: formatWholeNumber(c.minSample, lang) },
    {
      key: "minSeparate",
      label: t(lang, "Sources.outlookMinSeparate"),
      value: t(lang, "Sources.outlookMinSeparateValue", { n: formatWholeNumber(c.minSeparate, lang) }),
    },
    {
      key: "testPeriods",
      label: t(lang, "Sources.outlookTestPeriods"),
      value: formatList(c.testPeriods.map((p) => testPeriodLabel(p, lang)), lang),
    },
    {
      key: "passRule",
      label: t(lang, "Sources.outlookPassRule"),
      value: t(lang, "Sources.outlookPassRuleValue", {
        passMin: thresholdText(c.hitRate.passMin, lang),
        passMax: thresholdText(c.hitRate.passMax, lang),
        target: thresholdText(c.hitRate.target, lang),
        heldBelow: thresholdText(c.hitRate.heldBelow, lang),
      }),
    },
    { key: "basket", label: t(lang, "Sources.outlookBasket"), value: basketCaption(lang) },
    { key: "basketFormula", label: t(lang, "Sources.outlookBasketRate"), value: basketFormula(lang), ltr: true },
  ];
}

/** The verdict of one backtest period, as shown in the Result column. */
export type PeriodResultKind = "in" | "out" | "untested";

/** One row of a backtest table: one period of one run of one horizon. */
export interface BacktestRow {
  /** Whether the row belongs to the reported run or to the retry kept for disclosure. */
  readonly run: "reported" | "retry";
  readonly window: string;
  readonly period: string;
  readonly hitRate: string;
  readonly separate: string;
  readonly result: PeriodResultKind;
  readonly resultText: string;
}

/** One horizon of a backtest table (one `<tbody>`). */
export interface BacktestHorizon {
  readonly days: number;
  readonly label: string;
  readonly status: OutlookHorizon["status"];
  readonly statusText: string;
  /** The reported run's rows first, then the retry run's rows, if any. */
  readonly rows: readonly BacktestRow[];
}

/** One pair's backtest table. */
export interface BacktestTable {
  readonly code: string;
  readonly pair: string;
  readonly captionId: string;
  readonly caption: string;
  readonly horizons: readonly BacktestHorizon[];
}

const STATUS_LABELS = { pass: "Sources.statusPass", caution: "Sources.statusCaution", held: "Sources.statusHeld" } as const;
const RESULT_LABELS = { in: "Sources.resultIn", out: "Sources.resultOut", untested: "Sources.notTested" } as const;

const resultOf = (p: OutlookPeriod): PeriodResultKind => (p.hitRate === null ? "untested" : p.passed ? "in" : "out");

function rowsOf(
  run: BacktestRow["run"],
  window: OutlookHorizon["window"],
  windowDays: number,
  periods: readonly OutlookPeriod[],
  lang: Locale,
): BacktestRow[] {
  const windowName = t(lang, window === "standard" ? "Sources.windowStandard" : "Sources.windowRecent", {
    n: formatWholeNumber(windowDays, lang),
  });
  // A retry row's window did not give the band shown: say so in words.
  const windowText = run === "retry" ? t(lang, "Sources.windowNotUsed", { window: windowName }) : windowName;
  return periods.map((p) => {
    const result = resultOf(p);
    return {
      run,
      window: windowText,
      period: periodLabel(p.start, p.end, lang),
      hitRate: p.hitRate === null ? t(lang, "Sources.notTested") : formatPercent(p.hitRate, lang, { signed: false }),
      separate: p.tested === 0 ? formatWholeNumber(0, lang) : t(lang, "Sources.aboutN", { n: formatWholeNumber(p.separate, lang) }),
      result,
      resultText: t(lang, RESULT_LABELS[result]),
    };
  });
}

/** The backtest table of one pair's Outlook file, in `lang`. */
export function backtestTable(code: string, file: OutlookFile, lang: Locale): BacktestTable {
  const { passMin, passMax, target } = BAND_CONFIG.hitRate;
  return {
    code,
    pair: file.pair,
    captionId: `backtest-${code.toLowerCase()}-caption`,
    caption: t(lang, "Sources.backtestCaption", {
      pair: file.pair,
      passMin: thresholdText(passMin, lang),
      passMax: thresholdText(passMax, lang),
      target: thresholdText(target, lang),
      date: formatRateDate(file.asOf, lang),
    }),
    horizons: file.horizons.map((h) => ({
      days: h.days,
      label: t(lang, "Sources.outlookTradingDays", { n: formatWholeNumber(h.days, lang) }),
      status: h.status,
      statusText: t(lang, STATUS_LABELS[h.status]),
      rows: [
        ...rowsOf("reported", h.window, h.windowDays, h.hitRate, lang),
        ...(h.retry === null ? [] : rowsOf("retry", h.retry.window, h.retry.windowDays, h.retry.hitRate, lang)),
      ],
    })),
  };
}

/** The registry codes with an Outlook (`outlook: true`), in registry order. */
export function outlookCodes(): string[] {
  return launchCurrencies()
    .filter((c) => c.outlook)
    .map((c) => c.code);
}

/** The path of a pair's Outlook file under the data directory `dir`, e.g. `data/derived/outlook-gbp.json`. */
export function outlookFilePath(code: string, dir: string): string {
  return join(dir, "derived", `outlook-${code.toLowerCase()}.json`);
}

/** One pair's Outlook file, checked by `assertOutlookFiles`. */
export interface CheckedOutlook {
  readonly code: string;
  readonly file: OutlookFile;
}

/**
 * The backtest gate (FR-19). `files` maps each `outlook: true` code to its parsed Outlook file, or
 * `null`/absent when the file does not exist; `dir` is the data directory (only for the message).
 * Throws, naming the pair and the file path, when a pair has no file, when its backtest is empty
 * (no tested start in any period of any horizon), or when its horizons are not BAND_CONFIG's.
 * Returns the files in registry order.
 */
export function assertOutlookFiles(files: Readonly<Record<string, OutlookFile | null | undefined>>, dir: string): CheckedOutlook[] {
  const expected = BAND_CONFIG.horizons.join(", ");
  return outlookCodes().map((code) => {
    const pair = `${code}/TRY`;
    const path = outlookFilePath(code, dir);
    const file = files[code];
    if (file === null || file === undefined) {
      throw new Error(`Outlook backtest gate: ${pair} has no Outlook file (${path}); no Outlook is shown without a backtest`);
    }
    const days = file.horizons.map((h) => h.days).join(", ");
    if (days !== expected) {
      throw new Error(`Outlook backtest gate: ${pair} (${path}) has horizons ${days}, but BAND_CONFIG has ${expected}`);
    }
    const tested = file.horizons.reduce((sum, h) => sum + h.hitRate.reduce((s, p) => s + p.tested, 0), 0);
    if (tested === 0) {
      throw new Error(`Outlook backtest gate: ${pair} (${path}) has an empty backtest (no tested start in any period of any horizon)`);
    }
    return { code, file };
  });
}
