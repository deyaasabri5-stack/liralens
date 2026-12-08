/**
 * The Navigation bar items (Story 1.9, UX-DR: Navigation bar). This list is the only place that
 * decides which items the bar shows; it lists only items whose pages exist (Charts since 1.13,
 * Ahead in Epic 4, Learn in Epic 6, Events since the owner asked for the news in the main nav). Paths come from src/lib/routes.ts.
 */
import type { Locale } from "../../site.config";
import type { MessageKey } from "../i18n/t";
import { aheadPath, currenciesPath, currencyPathPrefix, eventsPath, homePath, learnIndexPath, liraPath } from "./routes";

/** Icons the shell can draw (src/components/Icon.astro). */
export type IconName = "home" | "chart" | "globe" | "close" | "error" | "warning" | "chevron" | "external" | "share" | "calendar" | "info" | "book" | "history";

/** Items shown only while their page is built; the caller says which are (`navItems` `shown`). */
export type NavGate = "events" | "ahead" | "learn";

export interface NavItemDef {
  readonly id: string;
  /** i18n key of the visible label. */
  readonly labelKey: MessageKey;
  /** Builds the item's address for a language. */
  readonly path: (lang: Locale) => string;
  readonly icon: IconName;
  /** The item is also current on every page whose address starts with this prefix. */
  readonly sectionPrefix?: (lang: Locale) => string;
  /** Other pages (exact addresses) on which the item is also current. */
  readonly alsoCurrentOn?: (lang: Locale) => readonly string[];
  /** Shown only while `shown[gate]` is true (a page that may not be built). */
  readonly gate?: NavGate;
}

export const NAV_ITEMS = [
  { id: "home", labelKey: "Nav.home", path: homePath, icon: "home" },
  // Charts: the Currencies list, every Currency page under it and the Turkish lira page (its first entry).
  {
    id: "charts",
    labelKey: "Nav.charts",
    path: currenciesPath,
    icon: "chart",
    sectionPrefix: currencyPathPrefix,
    alsoCurrentOn: (lang: Locale) => [liraPath(lang)],
  },
  // Events: the Events list and every Event page under it, only while the list shows an Event (the
  // list page is always built, but an empty one is a thin noindex page, so the bar never points at it).
  {
    id: "events",
    labelKey: "Nav.events",
    path: (lang: Locale) => eventsPath(lang),
    icon: "history",
    sectionPrefix: (lang: Locale) => eventsPath(lang),
    gate: "events",
  },
  // What's Ahead (Story 4.3): only while the page is built (`aheadPageExists()`, D1).
  { id: "ahead", labelKey: "Nav.ahead", path: aheadPath, icon: "calendar", gate: "ahead" },
  // Learn (Story 6.2): the index and every Article under it, only while the index lists an Article.
  { id: "learn", labelKey: "Nav.learn", path: learnIndexPath, icon: "book", sectionPrefix: learnIndexPath, gate: "learn" },
] as const satisfies readonly NavItemDef[];

export interface NavItem {
  readonly id: string;
  readonly labelKey: MessageKey;
  readonly href: string;
  readonly icon: IconName;
  /** True when the item's address is the current page (rendered as `aria-current="page"`). */
  readonly current: boolean;
}

/** `path` with any `index.html` dropped and exactly one trailing slash, for comparison. */
export function normalizePath(path: string): string {
  const bare = path.replace(/[?#].*$/, "").replace(/\/index\.html$/, "/");
  return bare.endsWith("/") ? bare : `${bare}/`;
}

/**
 * The bar's items for `lang`. `currentPath` is the page's own path (`Astro.url.pathname`); omit it
 * on pages that match no item. An item is current on its own address, on any `alsoCurrentOn` address
 * and, when it has a `sectionPrefix`, on any page below that prefix. A gated item shows only while `shown[gate]` is
 * true (default: hidden), so the bar never links to a page that is not built.
 */
export function navItems(lang: Locale, currentPath?: string, shown: Readonly<Partial<Record<NavGate, boolean>>> = {}): NavItem[] {
  const here = currentPath === undefined ? undefined : normalizePath(currentPath);
  return NAV_ITEMS.flatMap((item: NavItemDef) => {
    if (item.gate !== undefined && shown[item.gate] !== true) return [];
    const { id, labelKey, icon } = item;
    const href = item.path(lang);
    const prefix = item.sectionPrefix?.(lang);
    const also = item.alsoCurrentOn?.(lang).map(normalizePath) ?? [];
    const current =
      here !== undefined &&
      (normalizePath(href) === here || also.includes(here) || (prefix !== undefined && here.startsWith(prefix) && here !== prefix));
    return [{ id, labelKey, href, icon, current }];
  });
}
