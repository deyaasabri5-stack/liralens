/**
 * The Navigation bar items (Story 1.9, UX-DR: Navigation bar). This list is the only place that
 * decides which items the bar shows; it lists only items whose pages exist (Charts since 1.13,
 * Ahead in Epic 4, Learn in Epic 6). Paths come from src/lib/routes.ts.
 */
import type { Locale } from "../../site.config";
import type { MessageKey } from "../i18n/t";
import { currenciesPath, currencyPathPrefix, homePath } from "./routes";

/** Icons the shell can draw (src/components/Icon.astro). */
export type IconName = "home" | "chart" | "globe" | "close" | "error" | "warning" | "chevron" | "external" | "share";

export interface NavItemDef {
  readonly id: string;
  /** i18n key of the visible label. */
  readonly labelKey: MessageKey;
  /** Builds the item's address for a language. */
  readonly path: (lang: Locale) => string;
  readonly icon: IconName;
  /** The item is also current on every page whose address starts with this prefix. */
  readonly sectionPrefix?: (lang: Locale) => string;
}

export const NAV_ITEMS = [
  { id: "home", labelKey: "Nav.home", path: homePath, icon: "home" },
  // Charts: the Currencies list and every Currency page under it.
  { id: "charts", labelKey: "Nav.charts", path: currenciesPath, icon: "chart", sectionPrefix: currencyPathPrefix },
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
 * on pages that match no item. An item is current on its own address and, when it has a
 * `sectionPrefix`, on any page below that prefix.
 */
export function navItems(lang: Locale, currentPath?: string): NavItem[] {
  const here = currentPath === undefined ? undefined : normalizePath(currentPath);
  return NAV_ITEMS.map((item: NavItemDef) => {
    const { id, labelKey, icon } = item;
    const href = item.path(lang);
    const prefix = item.sectionPrefix?.(lang);
    const current =
      here !== undefined && (normalizePath(href) === here || (prefix !== undefined && here.startsWith(prefix) && here !== prefix));
    return { id, labelKey, href, icon, current };
  });
}
