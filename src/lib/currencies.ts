/**
 * The only list of currencies in the repository (AD-15).
 *
 * Pipeline, analytics, pages, pickers, routes and i18n checks iterate this registry.
 * No other file may list currency codes (enforced by tests/unit/no-hardcoded-codes.test.ts);
 * names live in src/i18n/currency-names.json.
 *
 * Plain, erasable TypeScript only: pipeline scripts load this file with Node's type stripping.
 */

/**
 * `base` is TRY itself; `launch` are the 13 Launch Currencies plus the Lira Basket (BASKET, which has
 * a Currency page but no published rate of its own and is never convertible); `phase2` are listed
 * but not convertible.
 */
export type CurrencyKind = "base" | "launch" | "phase2";

/** How a pair is filled on a missed EVDS day (AD-4). */
export type EcbFallback = "direct" | "derived" | "none";

export interface EvdsSeries {
  /** EVDS series code for the indicative forex buying rate. */
  readonly code: string;
  /** EVDS unit multiplier: the published value is divided by this before storing. */
  readonly unit: number;
  /**
   * `true` once a live EVDS3 probe (`npm run probe:evds`) has confirmed the code, unit and history
   * (all ten on 2026-12-08, see pipeline/README.md). The pipeline never fetches a `false` entry.
   */
  readonly verified: boolean;
  /**
   * Optional first date (`YYYY-MM-DD`) the pipeline keeps for this series, when EVDS holds stray
   * records before the series really starts. It is a TCMB bulletin date (the Rate Date the site
   * stores, see pipeline/bulletin-dates.ts), not an EVDS row date. Records dated before it are
   * dropped like those before `FIRST_DATE`. Absent: `FIRST_DATE` alone applies.
   */
  readonly since?: string;
}

export interface Peg {
  readonly base: "USD";
  /** Units of this currency per 1 USD. The TRY Rate is USD/TRY ÷ `per`. */
  readonly per: number;
  /** ISO date the peg was last checked against the issuing central bank, or `null` if unconfirmed. */
  readonly verifiedOn: string | null;
}

export interface Currency {
  readonly code: string;
  readonly kind: CurrencyKind;
  readonly evdsSeries: EvdsSeries | null;
  readonly peg: Peg | null;
  readonly ecbFallback: EcbFallback;
  /** Outlook pages and bands are produced for this currency. */
  readonly outlook: boolean;
  /** Display order (1-based). TRY and the Launch Currencies follow the canonical order (UX-DR53). */
  readonly order: number;
  /**
   * BCP 47 language of the `native` name in src/i18n/currency-names.json, so pages can mark it
   * with `lang` when it differs from the page language (Story 1.13).
   */
  readonly nativeLang: string;
  /**
   * Weight of this currency in the Lira Basket (FR-20), as a fraction. Only the Basket components
   * carry one, and the weights sum to 1. This registry is the only place the weights are stated.
   */
  readonly basketWeight?: number;
  /**
   * `"never"`: Lira Lens never shows a street, parallel or black-market figure for this currency
   * (Story 6.8). Content lints (src/lib/content/street-rate-lint.ts) fail on such a figure, and a Learn
   * `streetPremiums` entry may not name it.
   */
  readonly streetFigures?: "never";
  /**
   * Other names people use for this currency when quoting street rates (Story 6.8), matched by the
   * street-rate lint next to the names in src/i18n/currency-names.json.
   */
  readonly streetAliases?: readonly string[];
}

/**
 * EVDS3 series `TP.DK.{CODE}.A`: the indicative forex buying rate in TRY per 1 unit, data group
 * `bie_dkdovizgn` (named "(Archive)" in EVDS3 but still published every working day). Confirmed by the
 * live probe of 2026-12-08 (pipeline/README.md): the names carry no multiplier ("(USD) US Dollar
 * (Buying) (Archive)"; EVDS writes one when there is, as in "(JPY) 100 Japanese Yen"), values are per
 * 1 unit, and every series runs to today. The current group `bie_dkdovytl` (`TP.DK.{CODE}.A.YTL`)
 * has the same values on every date from 2005, except that it repeats the 31 Aug 2017 rate on three
 * holidays TCMB did not publish (30 Aug, 1 and 4 Sep 2017); this group leaves them empty, so it is
 * kept. If TCMB ever stops this group, switch to the `.A.YTL` codes and drop those three dates.
 */
function evds(code: string, since?: string): EvdsSeries {
  return since === undefined ? { code: `TP.DK.${code}.A`, unit: 1, verified: true } : { code: `TP.DK.${code}.A`, unit: 1, verified: true, since };
}

function phase2<C extends string>(
  code: C,
  order: number,
  nativeLang: string,
  extra: Pick<Currency, "streetFigures" | "streetAliases"> = {},
): Currency & { readonly code: C } {
  return { code, kind: "phase2", evdsSeries: null, peg: null, ecbFallback: "none", outlook: false, order, nativeLang, ...extra };
}

export const CURRENCIES = [
  { code: "TRY", kind: "base", evdsSeries: null, peg: null, ecbFallback: "none", outlook: false, order: 1, nativeLang: "tr" },
  // Lira Basket weights: 50% USD + 50% EUR [ASSUMPTION, PRD Q5].
  { code: "USD", kind: "launch", evdsSeries: evds("USD"), peg: null, ecbFallback: "derived", outlook: true, order: 2, nativeLang: "en", basketWeight: 0.5 },
  { code: "EUR", kind: "launch", evdsSeries: evds("EUR"), peg: null, ecbFallback: "direct", outlook: true, order: 3, nativeLang: "en", basketWeight: 0.5 },
  { code: "GBP", kind: "launch", evdsSeries: evds("GBP"), peg: null, ecbFallback: "derived", outlook: true, order: 4, nativeLang: "en" },
  // The Lira Basket (FR-20): derived from the weighted components above, never fetched, never convertible.
  // `ecbFallback: "none"` because the Basket itself is never filled from ECB; on dates where every
  // component is ECB-filled the pipeline still derives an ECB-sourced Basket Rate (pipeline/README.md).
  { code: "BASKET", kind: "launch", evdsSeries: null, peg: null, ecbFallback: "none", outlook: true, order: 5, nativeLang: "tr" },
  { code: "AZN", kind: "launch", evdsSeries: evds("AZN"), peg: null, ecbFallback: "none", outlook: false, order: 6, nativeLang: "az" },
  { code: "RUB", kind: "launch", evdsSeries: evds("RUB"), peg: null, ecbFallback: "none", outlook: false, order: 7, nativeLang: "ru" },
  { code: "KZT", kind: "launch", evdsSeries: evds("KZT"), peg: null, ecbFallback: "none", outlook: false, order: 8, nativeLang: "kk" },
  { code: "SAR", kind: "launch", evdsSeries: evds("SAR"), peg: null, ecbFallback: "none", outlook: false, order: 9, nativeLang: "ar" },
  // EVDS has one AED row (4.7304) before AED first appears in a TCMB bulletin (21.12.2021, checked 2026-12-08).
  { code: "AED", kind: "launch", evdsSeries: evds("AED", "2021-12-21"), peg: null, ecbFallback: "none", outlook: false, order: 10, nativeLang: "ar" },
  // EVDS has a lone 0 for QAR on 2013-08-19 and then nothing until its 2018-07-02 row, which is the
  // TCMB bulletin of 29.06.2018 (checked live 2026-12-08).
  { code: "QAR", kind: "launch", evdsSeries: evds("QAR", "2018-06-29"), peg: null, ecbFallback: "none", outlook: false, order: 11, nativeLang: "ar" },
  { code: "KWD", kind: "launch", evdsSeries: evds("KWD"), peg: null, ecbFallback: "none", outlook: false, order: 12, nativeLang: "ar" },
  {
    code: "JOD",
    kind: "launch",
    evdsSeries: null,
    // Central Bank of Jordan, https://www.cbj.gov.jo/EN/Pages/Exchange_Rate_Policy — checked 2026-11-30:
    // the official foreign-currency table quotes USD at 708 (buy) / 710 (sell) fils, i.e. the 0.709 JOD peg midpoint.
    peg: { base: "USD", per: 0.709, verifiedOn: "2026-11-30" },
    ecbFallback: "derived",
    outlook: false,
    order: 13,
    nativeLang: "ar",
  },
  {
    code: "BHD",
    kind: "launch",
    evdsSeries: null,
    // Central Bank of Bahrain, https://www.cbb.gov.bh/monetary-policy/ — checked 2026-11-30:
    // "Bahrain maintains an exchange rate peg at 0.376 Bahraini dinars to the US dollar."
    peg: { base: "USD", per: 0.376, verifiedOn: "2026-11-30" },
    ecbFallback: "derived",
    outlook: false,
    order: 14,
    nativeLang: "ar",
  },
  {
    code: "OMR",
    kind: "launch",
    evdsSeries: null,
    // Central Bank of Oman, https://cbo.gov.om/Pages/FixedPeg.aspx — NOT CONFIRMED on 2026-11-30:
    // the site failed TLS certificate verification, so the official page could not be read.
    // Re-verify 0.3845 before launch and set verifiedOn (NFR-C6).
    peg: { base: "USD", per: 0.3845, verifiedOn: null },
    ecbFallback: "derived",
    outlook: false,
    order: 15,
    nativeLang: "ar",
  },
  phase2("TMT", 16, "tk"),
  // No street or parallel figure is ever shown for these (Story 6.8). The RU and AR aliases are stems
  // (Story 7.8, agent drafts pending review): each word matches as a word-start prefix, so
  // "сирийск фунт" matches «сирийского фунта» and "ليرة سوري" matches «الليرة السورية».
  phase2("SYP", 17, "ar", { streetFigures: "never", streetAliases: ["Syrian lira", "Suriye poundu", "сирийск фунт", "ليرة سوري"] }),
  // The toman (10 rials) is how prices and street rates are commonly quoted in Iran.
  phase2("IRR", 18, "fa", { streetFigures: "never", streetAliases: ["toman", "tümen", "تومان", "иранск риал", "ريال إيران"] }),
  phase2("UZS", 19, "uz"),
  phase2("AFN", 20, "ps"),
  phase2("IQD", 21, "ar"),
  phase2("EGP", 22, "ar"),
  phase2("DZD", 23, "ar"),
  phase2("MAD", 24, "ar"),
  phase2("TND", 25, "ar"),
  phase2("LYD", 26, "ar"),
  phase2("LBP", 27, "ar"),
  phase2("GEL", 28, "ka"),
] as const satisfies readonly Currency[];

export type CurrencyCode = (typeof CURRENCIES)[number]["code"];

/** All registry codes in display order. */
export function allCurrencies(): readonly Currency[] {
  return [...CURRENCIES].sort((a, b) => a.order - b.order);
}

/** The code of the Lira Basket (FR-20): a launch entry with a Currency page, but no fetched rate and no conversion. */
export const BASKET_CODE = "BASKET";

/** The 13 Launch Currencies plus the Lira Basket (TRY excluded), in display order: every Currency page. */
export function launchCurrencies(): readonly Currency[] {
  return allCurrencies().filter((c) => c.kind === "launch");
}

/**
 * The Launch Currencies with their own published rate (BASKET excluded), in display order: what the
 * pipeline fetches, derives and merges, and what Event filters and calculation tables list.
 */
export function quotedCurrencies(): readonly Currency[] {
  return launchCurrencies().filter((c) => c.code !== BASKET_CODE);
}

/** The Lira Basket components (entries with a `basketWeight`), in registry order. */
export function basketComponents(): readonly (Currency & { readonly basketWeight: number })[] {
  return allCurrencies().filter((c): c is Currency & { readonly basketWeight: number } => c.basketWeight !== undefined);
}

/** The Phase-2 Currencies ("coming later"), in display order. */
export function phase2Currencies(): readonly Currency[] {
  return allCurrencies().filter((c) => c.kind === "phase2");
}

/** TRY plus the Launch Currencies and the Lira Basket, in display order. */
export function supportedCurrencies(): readonly Currency[] {
  return allCurrencies().filter((c) => c.kind !== "phase2");
}

/** Convertible currencies: TRY plus the Launch Currencies, in display order. The Lira Basket is never convertible. */
export function convertibleCurrencies(): readonly Currency[] {
  return supportedCurrencies().filter((c) => c.code !== BASKET_CODE);
}

/**
 * The currencies for which no street, parallel or black-market figure may ever appear (Story 6.8:
 * `streetFigures: "never"`), in display order.
 */
export function streetRestrictedCurrencies(): readonly Currency[] {
  return allCurrencies().filter((c) => c.streetFigures === "never");
}

/** True when `code` is a registry code (as `byCode`) whose street figures are never shown. */
export function isStreetRestricted(code: string): boolean {
  return byCode(code)?.streetFigures === "never";
}

const CODE_SHAPE = /^[A-Za-z]{3}$/;

/**
 * Look up a currency by code (case-insensitive): a 3-letter ASCII code, or `BASKET`. Returns
 * `undefined` for anything else.
 */
export function byCode(code: string): Currency | undefined {
  const upper = code.toUpperCase();
  if (!CODE_SHAPE.test(code) && upper !== BASKET_CODE) return undefined;
  return (CURRENCIES as readonly Currency[]).find((c) => c.code === upper);
}

/** True for registry codes, with the same rules as `byCode` (case-insensitive: 3 ASCII letters or BASKET). */
export function isCurrencyCode(code: string): boolean {
  return byCode(code) !== undefined;
}

/**
 * Returns the EVDS series for `code`, or throws while it is missing or not yet confirmed by the
 * live probe. Fetchers (Story 1.4) must call this so unverified series codes never reach data/.
 * `lookup` (the registry by default) lets tests check the refusal with an unverified entry.
 */
export function assertVerifiedSeries(code: string, lookup: (code: string) => Currency | undefined = byCode): EvdsSeries {
  const currency = lookup(code);
  if (!currency) throw new Error(`Unknown currency code: ${JSON.stringify(code)}`);
  const series = currency.evdsSeries;
  if (!series) throw new Error(`${currency.code} has no EVDS series`);
  if (!series.verified) {
    throw new Error(
      `${currency.code}: EVDS series ${series.code} is not verified yet. Run \`npm run probe:evds\` and set verified: true (see pipeline/README.md).`,
    );
  }
  return series;
}

/** The Converter's pair when the visitor has none remembered (Story 1.14): 1 USD in TRY. */
export const DEFAULT_CONVERTER_PAIR = { from: "USD", to: "TRY" } as const;

/** The currency of Home's Rate header (Story 1.17): USD/TRY, whatever pair the Converter shows. */
export const HOME_RATE_CODE = "USD";

/** The pair Home's Outlook link opens (Story 5.8): the USD/TRY Outlook. */
export const HOME_OUTLOOK_CODE = "USD";
