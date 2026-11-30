/**
 * The only URL builder (AD-9). Pages and components never hand-write internal paths
 * (enforced by scripts/lint.mjs). Every path ends with a slash to match `trailingSlash: "always"`.
 * `lang` is typed to enabled locales only; helpers still assert at runtime and throw for a
 * disabled locale or an unknown currency code.
 */
import type { Locale } from "../../site.config";
import { assertEnabledLocale, isEnabledLocale } from "../i18n/locales";
import { byCode } from "./currencies";

/** Reserved currency-page slug for the Lira Basket. */
export const BASKET_SLUG = "basket";

/** `/{lang}/` */
export function homePath(lang: Locale): string {
  return `/${assertEnabledLocale(lang)}/`;
}

/** `/{lang}/currencies/` */
export function currenciesPath(lang: Locale): string {
  return `/${assertEnabledLocale(lang)}/currencies/`;
}

/** `/{lang}/currency/{code-lowercase}/`. `code` is a registry code or `BASKET` (case-insensitive). */
export function currencyPath(lang: Locale, code: string): string {
  const locale = assertEnabledLocale(lang);
  let slug: string;
  if (code.toLowerCase() === BASKET_SLUG) {
    slug = BASKET_SLUG;
  } else {
    const currency = byCode(code);
    if (!currency) {
      throw new Error(
        `currencyPath: ${JSON.stringify(code)} is not a registry currency code (src/lib/currencies.ts) or "BASKET"`,
      );
    }
    slug = currency.code.toLowerCase();
  }
  return `/${locale}/currency/${slug}/`;
}

/** `/{lang}/currency/`: every Currency page's address starts with this (for nav matching). */
export function currencyPathPrefix(lang: Locale): string {
  return `/${assertEnabledLocale(lang)}/currency/`;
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
