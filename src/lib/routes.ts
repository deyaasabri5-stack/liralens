/**
 * The only URL builder (AD-9). Pages and components never hand-write internal paths
 * (enforced by scripts/lint.mjs). Every path ends with a slash to match `trailingSlash: "always"`.
 * `lang` is typed to enabled locales only; helpers still assert at runtime and throw for a
 * disabled locale or an unknown currency code.
 */
import type { Locale } from "../../site.config";
import { t, type MessageKey, type MessageVars } from "../i18n/t";
import { assertEnabledLocale, isEnabledLocale } from "../i18n/locales";
import { mailtoHref, siteContact } from "./contact";
import { BASKET_CODE, HOME_OUTLOOK_CODE, byCode } from "./currencies";
import { EVENT_TYPES, type EventTypeName } from "./content/event-types";

/** Currency-page slug of the Lira Basket (its code, `BASKET_CODE` in src/lib/currencies.ts, in lower case). */
export const BASKET_SLUG = BASKET_CODE.toLowerCase();

/** `/{lang}/` */
export function homePath(lang: Locale): string {
  return `/${assertEnabledLocale(lang)}/`;
}

/** `/{lang}/currencies/` */
export function currenciesPath(lang: Locale): string {
  return `/${assertEnabledLocale(lang)}/currencies/`;
}

/**
 * `/{lang}/lira/`: the Turkish lira page (follow-up of 2026-12-08): the lira strength index against the
 * Lira Basket (src/lib/analytics/liraIndex.ts). The first entry of the Charts list.
 */
export function liraPath(lang: Locale): string {
  return `/${assertEnabledLocale(lang)}/lira/`;
}

/** `/{lang}/about/`: About & İletişim (Story 3.1). */
export function aboutPath(lang: Locale): string {
  return `/${assertEnabledLocale(lang)}/about/`;
}

/** The id of the contact section on About & İletişim: the same anchor in every language. */
export const CONTACT_ANCHOR = "contact";

/** `/{lang}/about/#contact`: the İletişim section, linked from the footer of every page (Law 5651). */
export function aboutContactPath(lang: Locale): string {
  return `${aboutPath(lang)}#${CONTACT_ANCHOR}`;
}

/** `/{lang}/privacy/`: the Privacy page (Story 3.2). */
export function privacyPath(lang: Locale): string {
  return `/${assertEnabledLocale(lang)}/privacy/`;
}

/** `/{lang}/terms/`: the Terms of use page (Story 3.3). */
export function termsPath(lang: Locale): string {
  return `/${assertEnabledLocale(lang)}/terms/`;
}

/** `/{lang}/sources/`: the Sources & Method page (Story 3.4). */
export function sourcesPath(lang: Locale): string {
  return `/${assertEnabledLocale(lang)}/sources/`;
}

/**
 * The "Report an error" link (Story 3.7, FR-40, AD-16): `mailto:{contact.email}?subject={s}&body={b}`.
 * The address comes from site.config.ts `contact` (src/lib/contact.ts); the subject is
 * `ReportError.subject` and the body `ReportError.body` with `{url}` = `pageUrl`, both in `lang`, each
 * `encodeURIComponent`-encoded (RFC 6068: a space is `%20`, never `+`). `pageUrl` is the absolute
 * address of the page being viewed (`absoluteUrl` in src/lib/seo.ts), used verbatim, query included;
 * throws unless it parses as an absolute `http:` or `https:` URL (and for a disabled locale).
 */
export function reportErrorHref(lang: Locale, pageUrl: string): string {
  const locale = assertEnabledLocale(lang);
  let protocol: string;
  try {
    protocol = new URL(pageUrl).protocol;
  } catch {
    throw new Error(`reportErrorHref: ${JSON.stringify(pageUrl)} is not an absolute URL`);
  }
  if (protocol !== "http:" && protocol !== "https:") {
    throw new Error(`reportErrorHref: ${JSON.stringify(pageUrl)} is not an http(s) URL`);
  }
  const subject = encodeURIComponent(t(locale, "ReportError.subject"));
  // The address stays bare (no bidi isolates, Story 7.6) so mail apps still recognise it as a link.
  const body = encodeURIComponent(t(locale, "ReportError.body", { url: pageUrl }, { isolate: false }));
  return `${mailtoHref(siteContact().email)}?subject=${subject}&body=${body}`;
}

/** A kebab-case Event id (the same rule as src/lib/content/event-schemas.ts KEBAB_ID). */
const EVENT_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The History Chart ranges a Currency page address may name (the Range chips, lowercase; Story 4.3 D2). */
export const CHART_RANGES = ["1m", "1y", "5y", "all"] as const;
export type ChartRangeParam = (typeof CHART_RANGES)[number];

/** Options of `currencyPath`. */
export interface CurrencyPathOptions {
  /** A Range chip, lowercase (Story 4.3): the chart opens at that range (honoured from Story 4.5). */
  readonly range?: ChartRangeParam;
  /** An Event type, verbatim (Story 4.3): the chart highlights that type's markers (from Story 4.5). */
  readonly type?: EventTypeName;
  /** A kebab-case Event id: the page opens that Event's sheet or side panel (Story 2.10). */
  readonly event?: string;
}

/**
 * `/{lang}/currency/{code-lowercase}/`. `code` is a registry code or `BASKET` (case-insensitive).
 * Query keys, only those set, in the order `range`, `type`, `event`:
 * `range` one of `CHART_RANGES` and `type` an Event type verbatim (Story 4.3, the past-effects link);
 * `event` (Story 2.10) a kebab-case Event id, which opens that Event's sheet. Throws for any other value.
 */
export function currencyPath(lang: Locale, code: string, options: CurrencyPathOptions = {}): string {
  const locale = assertEnabledLocale(lang);
  const currency = byCode(code);
  if (!currency) {
    throw new Error(
      `currencyPath: ${JSON.stringify(code)} is not a registry currency code (src/lib/currencies.ts) or "${BASKET_CODE}"`,
    );
  }
  const slug = currency.code.toLowerCase();
  const path = `/${locale}/currency/${slug}/`;
  const params: string[] = [];
  if (options.range !== undefined) {
    if (!(CHART_RANGES as readonly string[]).includes(options.range)) {
      throw new Error(`currencyPath: ${JSON.stringify(options.range)} is not a range (${CHART_RANGES.join(", ")})`);
    }
    params.push(`range=${options.range}`);
  }
  if (options.type !== undefined) {
    if (!(EVENT_TYPES as readonly string[]).includes(options.type)) {
      throw new Error(`currencyPath: ${JSON.stringify(options.type)} is not an Event type`);
    }
    params.push(`type=${options.type}`);
  }
  if (options.event !== undefined) {
    if (!EVENT_ID.test(options.event)) throw new Error(`currencyPath: ${JSON.stringify(options.event)} is not a kebab-case Event id`);
    params.push(`event=${options.event}`);
  }
  return params.length === 0 ? path : `${path}?${params.join("&")}`;
}

/**
 * `/{lang}/outlook/{slug}/`: a pair's Outlook page (Story 5.5). `code` is a registry code with
 * `outlook: true` (case-insensitive; the slug is the code in lowercase, `BASKET_SLUG` for the Lira
 * Basket). Throws for any other code (and for a disabled locale).
 */
export function outlookPath(lang: Locale, code: string): string {
  const locale = assertEnabledLocale(lang);
  const currency = byCode(code);
  if (!currency?.outlook) {
    throw new Error(`outlookPath: ${JSON.stringify(code)} is not a registry currency code with outlook: true (src/lib/currencies.ts)`);
  }
  const slug = currency.code === BASKET_CODE ? BASKET_SLUG : currency.code.toLowerCase();
  return `/${locale}/outlook/${slug}/`;
}

/**
 * `/{lang}/events/{id}/`: the standalone Event Summary page (Story 2.6). `id` must be a kebab-case
 * Event id; throws otherwise (and for a disabled locale).
 */
export function eventPath(lang: Locale, id: string): string {
  const locale = assertEnabledLocale(lang);
  if (!EVENT_ID.test(id)) throw new Error(`eventPath: ${JSON.stringify(id)} is not a kebab-case Event id`);
  return `/${locale}/events/${id}/`;
}

/**
 * `/{lang}/learn/{id}/`: a Learn Article page (Story 6.1). `id` must be a kebab-case Article id;
 * throws otherwise (and for a disabled locale).
 */
export function learnPath(lang: Locale, id: string): string {
  const locale = assertEnabledLocale(lang);
  if (!EVENT_ID.test(id)) throw new Error(`learnPath: ${JSON.stringify(id)} is not a kebab-case Article id`);
  return `/${locale}/learn/${id}/`;
}

/**
 * `/{lang}/learn/`: the Learn index (Story 6.2). Always built (an empty state when no Article is
 * published); the nav and Home link to it only while it lists an Article (`learnIndexHasArticles`).
 */
export function learnIndexPath(lang: Locale): string {
  return `/${assertEnabledLocale(lang)}/learn/`;
}

/** The filters of the Events list (Story 2.11). */
export interface EventsFilters {
  /** An Event type, verbatim (`tcmb-decision`). */
  readonly type?: EventTypeName;
  /** A registry currency code (case-insensitive); written lowercase (`usd`). */
  readonly pair?: string;
}

/**
 * `/{lang}/events/`: the Events list (Story 2.11). With filters: `?type=…&pair=…`, only the keys that
 * are set, type first; the type verbatim and the pair as the lowercase currency code. Throws for an
 * unknown type or currency code (and for a disabled locale).
 */
export function eventsPath(lang: Locale, filters: EventsFilters = {}): string {
  const path = `/${assertEnabledLocale(lang)}/events/`;
  const params: string[] = [];
  if (filters.type !== undefined) {
    if (!(EVENT_TYPES as readonly string[]).includes(filters.type)) {
      throw new Error(`eventsPath: ${JSON.stringify(filters.type)} is not an Event type`);
    }
    params.push(`type=${filters.type}`);
  }
  if (filters.pair !== undefined) {
    const currency = byCode(filters.pair);
    if (!currency || currency.code === "TRY") {
      throw new Error(`eventsPath: ${JSON.stringify(filters.pair)} is not a registry currency code other than TRY`);
    }
    params.push(`pair=${currency.code.toLowerCase()}`);
  }
  return params.length === 0 ? path : `${path}?${params.join("&")}`;
}

/**
 * `/{lang}/ahead/`: the What's Ahead page (Story 4.3). Built only while `aheadPageExists()`
 * (src/lib/upcoming-view.ts) holds; callers link to it only then.
 */
export function aheadPath(lang: Locale): string {
  return `/${assertEnabledLocale(lang)}/ahead/`;
}

/** `/{lang}/currency/`: every Currency page's address starts with this (for nav matching). */
export function currencyPathPrefix(lang: Locale): string {
  return `/${assertEnabledLocale(lang)}/currency/`;
}

/**
 * `/data/rates/{CODE}.json`: the published history file of one pair (Story 2.1), fetched by the
 * History Chart. `code` is a registry currency code (case-insensitive); throws for anything else.
 */
export function ratesDataPath(code: string): string {
  const currency = byCode(code);
  if (!currency) throw new Error(`ratesDataPath: ${JSON.stringify(code)} is not a registry currency code (src/lib/currencies.ts)`);
  return `/data/rates/${currency.code}.json`;
}

/** The series a `/data/series/{id}.json` file may hold (SeriesId in src/lib/data/schemas.ts, kept free of Zod here). */
export const SERIES_IDS: readonly string[] = ["cpi-yoy", "policy-rate", "survey-usd-try"];

/**
 * `/data/series/{id}.json`: the published Observations of one series (Story 6.5), fetched by the
 * Learn charts (SeriesChart). `id` is a series id (SeriesId); throws for anything else.
 */
export function seriesDataPath(id: string): string {
  if (!SERIES_IDS.includes(id)) throw new Error(`seriesDataPath: ${JSON.stringify(id)} is not a series id (SeriesId in src/lib/data/schemas.ts)`);
  return `/data/series/${id}.json`;
}

/**
 * `/data/derived/large-moves.json`: the published Large Moves of every pair (Story 2.9), fetched by
 * the History Chart for the "No explanation recorded yet" sentence.
 */
export function largeMovesDataPath(): string {
  return "/data/derived/large-moves.json";
}

/** The enabled locale named by the leading `/{lang}/` segment of `path`, or `null` (`/`, `/404.html`). */
export function pathLocale(path: string): Locale | null {
  const code = /^\/([^/?#]+)\//.exec(path)?.[1];
  return code !== undefined && isEnabledLocale(code) ? code : null;
}

/**
 * The same page in `lang`: swaps the leading `/{enabledLocale}/` segment and keeps the rest.
 * Any other path (`/`, `/404.html`) has no per-language twin, so it gives `homePath(lang)`.
 */
export function alternatePath(path: string, lang: Locale): string {
  const target = assertEnabledLocale(lang);
  const current = pathLocale(path);
  if (current === null) return homePath(target);
  return `/${target}/${path.slice(current.length + 2)}`;
}

/**
 * The current address in `target` (Story 7.3): `alternatePath(pathname, target)` plus the unchanged
 * `search` and `hash`, so a Language switcher link follows an address the page changed in the browser
 * (an open Event sheet's `/{lang}/events/{id}/`, Events-list filters). `null` when `pathname` does not
 * start with `/{pageLang}/` (an enabled language) or `target` is not enabled: callers then keep their
 * static link. Pure: callers pass `location.pathname`, `location.search` and `location.hash`.
 */
export function liveAlternateHref(pathname: string, search: string, hash: string, pageLang: string, target: string): string | null {
  const current = pathLocale(pathname);
  if (current === null || current !== pageLang || !isEnabledLocale(target)) return null;
  return `${alternatePath(pathname, target)}${search}${hash}`;
}

/** A link from Home to a whole section (Story 1.17): the Outlook (Epic 5) or Learn (Epic 6). */
export interface HomeSectionLink {
  readonly id: string;
  /** i18n key of the visible label. */
  readonly labelKey: MessageKey;
  /** Values for the label's placeholders, if it has any. */
  readonly labelVars?: MessageVars;
  readonly href: string;
}

/** Which of Home's sections have their pages built for a language (so a link would not be dead). */
export interface HomeSectionsBuilt {
  /**
   * The Turkish lira page shows the index (it has data, `liraIndexNow` in src/lib/lira-view.ts is not
   * null). Optional: absent means false.
   */
  readonly lira?: boolean;
  /** The language's Outlook pages are built (`outlookPagesBuilt(lang)`, src/lib/outlook-links.ts). */
  readonly outlook: boolean;
  /** The language's Learn index lists at least one Article (`learnIndexHasArticles(lang)`, Story 6.2). */
  readonly learn: boolean;
}

/**
 * The section links Home shows for `lang`: only sections whose pages are generated, so never a dead
 * link. The Turkish lira link (follow-up of 2026-12-08) comes first, while `built.lira`. The Outlook link (Story 5.8) opens the `HOME_OUTLOOK_CODE` Outlook while `built.outlook`;
 * the Learn link (Story 6.2) opens the Learn index while `built.learn` (it lists an Article).
 */
export function homeSectionLinks(lang: Locale, built: HomeSectionsBuilt): HomeSectionLink[] {
  assertEnabledLocale(lang);
  const links: HomeSectionLink[] = [];
  if (built.lira === true) {
    links.push({ id: "lira", labelKey: "Home.liraLink", href: liraPath(lang) });
  }
  if (built.outlook) {
    links.push({
      id: "outlook",
      labelKey: "Home.outlookLink",
      labelVars: { pair: `${HOME_OUTLOOK_CODE}/TRY` },
      href: outlookPath(lang, HOME_OUTLOOK_CODE),
    });
  }
  if (built.learn) {
    links.push({ id: "learn", labelKey: "Home.learnLink", href: learnIndexPath(lang) });
  }
  return links;
}
