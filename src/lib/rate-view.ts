/**
 * View logic for the Rate header and the Change badge (Story 1.13). Pure: Rate records in, display
 * text out. All number and date text comes from src/i18n/format.ts; labels from src/i18n/{lang}.json.
 */
import type { Locale } from "../../site.config";
import { formatList, formatPercent, formatRate, formatRateDate } from "../i18n/format";
import { t } from "../i18n/t";
import { pctChange, previousRateDate } from "./analytics/change";
import { byCode } from "./currencies";
import type { Rate } from "./data/schemas";
import { SOURCE_IDS, sourceById, type SourceId } from "./sources";

export type ChangeDirection = "up" | "down" | "flat";

export interface ChangeBadgeView {
  readonly direction: ChangeDirection;
  /** The decorative arrow (shown `aria-hidden`), `null` when flat. */
  readonly arrow: "▲" | "▼" | null;
  /** The signed change, e.g. "+2.1%"; "0.0%" when flat. */
  readonly percent: string;
  /** "vs 26 Nov 2026". */
  readonly vs: string;
  /** The accessible name, e.g. "USD/TRY rose 2.1% since 26 Nov 2026". */
  readonly label: string;
}

/**
 * The Change badge for `latest` against `previous`, or `null` when there is nothing to compare
 * (no previous Rate, one that is not dated before `latest`, or one from another Data Source: a
 * TCMB EVDS → ECB switch is not a market move). A change that rounds to 0.0% is "flat".
 */
export function changeBadgeView(lang: Locale, latest: Rate, previous: Rate | null): ChangeBadgeView | null {
  if (previous === null || previous.source !== latest.source) return null;
  const pct = pctChange(previous.value, latest.value);
  const prevDate = previousRateDate([previous], latest.date);
  if (pct === null || prevDate === null) return null;

  const date = formatRateDate(prevDate, lang);
  const magnitude = formatPercent(pct, lang, { signed: false });
  const flat = magnitude === formatPercent(0, lang, { signed: false });
  const direction: ChangeDirection = flat ? "flat" : pct > 0 ? "up" : "down";
  const pair = latest.pair;
  const label =
    direction === "flat"
      ? t(lang, "Change.flat", { pair, date })
      : t(lang, direction === "up" ? "Change.rose" : "Change.fell", { pair, pct: magnitude, date });
  return {
    direction,
    arrow: direction === "up" ? "▲" : direction === "down" ? "▼" : null,
    percent: formatPercent(flat ? 0 : pct, lang),
    vs: t(lang, "Change.vs", { date }),
    label,
  };
}

/** The Rate value as shown in the header, e.g. "34.7140". */
export function rateValueText(lang: Locale, latest: Rate): string {
  return formatRate(latest.value, lang);
}

/** The parts of the source and date caption, so the source name can be a link (Story 3.4). */
export interface RateCaptionParts {
  /** The Data Source label, e.g. "TCMB EVDS". */
  readonly source: string;
  /** The separator between source and date. */
  readonly separator: " · ";
  /** The Rate Date, e.g. "27 Nov 2026". */
  readonly date: string;
}

/** The source and date caption in parts: `{ source: "TCMB EVDS", separator: " · ", date: "27 Nov 2026" }`. */
export function rateCaptionParts(lang: Locale, latest: Rate): RateCaptionParts {
  return { source: sourceById(latest.source).label, separator: " · ", date: formatRateDate(latest.date, lang) };
}

/** The source and date caption, e.g. "TCMB EVDS · 27 Nov 2026". */
export function rateCaption(lang: Locale, latest: Rate): string {
  const { source, separator, date } = rateCaptionParts(lang, latest);
  return `${source}${separator}${date}`;
}

const isSourceId = (id: string): id is SourceId => (SOURCE_IDS as readonly string[]).includes(id);

/** One `inputs` entry as text: "ECB:EUR/USD" → "ECB EUR/USD"; anything else is shown as stored. */
export function inputLabel(input: string): string {
  const colon = input.indexOf(":");
  if (colon <= 0) return input;
  const prefix = input.slice(0, colon);
  return isSourceId(prefix) ? `${sourceById(prefix).label} ${input.slice(colon + 1)}` : input;
}

export type DerivedCaption =
  /** A USD-pegged currency: show the reviewed `derived-peg` fixed text. */
  | { readonly kind: "peg" }
  /** Another derived Rate: "Calculated from ECB EUR/GBP and ECB EUR/TRY." */
  | { readonly kind: "calculated"; readonly text: string };

/**
 * The derived-rate caption for `latest`, or `null` for a direct Rate. Pegged currencies always get
 * the `derived-peg` fixed text; other derived Rates name their inputs.
 */
export function derivedCaption(lang: Locale, latest: Rate): DerivedCaption | null {
  const base = latest.pair.split("/")[0] ?? "";
  if (byCode(base)?.peg) return { kind: "peg" };
  if (latest.method !== "derived") return null;
  const inputs = formatList((latest.inputs ?? []).map(inputLabel), lang);
  return { kind: "calculated", text: t(lang, "Rate.calculatedFrom", { inputs }) };
}
