/**
 * View logic for the Rate header and the Change badge (Story 1.13). Pure: Rate records in, display
 * text out. All number and date text comes from src/i18n/format.ts; labels from src/i18n/{lang}.json.
 */
import type { Locale } from "../../site.config";
import { formatIsolatedList, formatPercent, formatRate, formatRateDate, formatWholePercent } from "../i18n/format";
import { currencyName } from "../i18n/currency-name";
import { isolateFor } from "../i18n/bidi";
import { t } from "../i18n/t";
import { pctChange, previousRateDate } from "./analytics/change";
import { BASKET_CODE, basketComponents, byCode } from "./currencies";
import type { Rate } from "./data/schemas";
import { RATE_SOURCE_IDS, sourceLabel, type RateSourceId } from "./sources";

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
  return { source: sourceLabel(latest.source, lang), separator: " · ", date: formatRateDate(latest.date, lang) };
}

/** The source and date caption, e.g. "TCMB EVDS · 27 Nov 2026"; source and date bidi-isolated in Arabic (Story 7.6). */
export function rateCaption(lang: Locale, latest: Rate): string {
  const { source, separator, date } = rateCaptionParts(lang, latest);
  return `${isolateFor(lang, source)}${separator}${isolateFor(lang, date)}`;
}

const isSourceId = (id: string): id is RateSourceId => (RATE_SOURCE_IDS as readonly string[]).includes(id);

/** One `inputs` entry as text: "ECB:EUR/USD" → "ECB EUR/USD"; anything else is shown as stored. */
export function inputLabel(input: string, lang: Locale): string {
  const colon = input.indexOf(":");
  if (colon <= 0) return input;
  const prefix = input.slice(0, colon);
  return isSourceId(prefix) ? `${sourceLabel(prefix, lang)} ${input.slice(colon + 1)}` : input;
}

export type DerivedCaption =
  /** A USD-pegged currency: show the reviewed `derived-peg` fixed text. */
  | { readonly kind: "peg" }
  /** Another derived Rate: "Calculated from ECB EUR/GBP and ECB EUR/TRY." */
  | { readonly kind: "calculated"; readonly text: string };

/**
 * The derived-rate caption for `latest`, or `null` for a direct Rate. Pegged currencies always get
 * the `derived-peg` fixed text; other derived Rates name their inputs. The Lira Basket gets none: its
 * page states the weights in its own caption (`basketCaption`).
 */
export function derivedCaption(lang: Locale, latest: Rate): DerivedCaption | null {
  const base = latest.pair.split("/")[0] ?? "";
  if (base === BASKET_CODE) return null;
  if (byCode(base)?.peg) return { kind: "peg" };
  if (latest.method !== "derived") return null;
  const inputs = formatIsolatedList((latest.inputs ?? []).map((i) => inputLabel(i, lang)), lang);
  return { kind: "calculated", text: t(lang, "Rate.calculatedFrom", { inputs }) };
}

/**
 * The Lira Basket caption (Story 5.1): "Lira Basket = 50% USD + 50% EUR" / "Lira Sepeti = %50 USD +
 * %50 EUR", built from the registry weights in registry order.
 */
export function basketCaption(lang: Locale): string {
  return t(lang, "Currency.basketCaption", { name: currencyName(BASKET_CODE, lang), parts: basketParts(lang) });
}

/** The Lira Basket's weights alone: "50% USD + 50% EUR" / "%50 USD + %50 EUR" (registry order). */
export function basketParts(lang: Locale): string {
  return basketComponents()
    .map((c) => isolateFor(lang, `${formatWholePercent(c.basketWeight, lang)} ${c.code}`))
    .join(" + ");
}
