/**
 * The only URL builder (AD-9). Pages and components never hand-write internal paths
 * (enforced by scripts/lint.mjs). Every path ends with a slash to match `trailingSlash: "always"`.
 * `lang` is typed to enabled locales only; helpers still assert at runtime and throw for a
 * disabled locale or an unknown currency code.
 */
import type { Locale } from "../../site.config";
import { assertEnabledLocale } from "../i18n/locales";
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
