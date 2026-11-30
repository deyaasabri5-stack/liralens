/**
 * Pure language-preference resolvers (Story 1.10). No storage or browser access: callers pass the
 * stored language (from src/lib/prefs.ts) and `navigator.languages`.
 */
import { siteConfig, type Locale } from "../../site.config";
import { isEnabledLocale } from "./locales";

/**
 * The browser's language: the first entry of `languages` whose primary subtag (case-insensitive)
 * is an enabled locale, so `["de-DE", "en"]` gives `"en"`. `null` when none is enabled.
 */
export function browserLocale(languages: readonly string[]): Locale | null {
  for (const tag of languages) {
    if (typeof tag !== "string") continue;
    const primary = tag.split(/[-_]/, 1)[0]!.trim().toLowerCase();
    if (isEnabledLocale(primary)) return primary;
  }
  return null;
}

/** Where `/` sends the visitor: the remembered language, else the browser language, else the default. */
export function rootLocale(stored: Locale | null, languages: readonly string[]): Locale {
  if (stored !== null && isEnabledLocale(stored)) return stored;
  return browserLocale(languages) ?? siteConfig.locales.default;
}

/**
 * The language to suggest on a page in `addressLang`: the preferred one (remembered, else browser).
 * `null` when the notice was dismissed, nothing is preferred, or the page is already in it.
 */
export function suggestedLocale(
  addressLang: Locale,
  stored: Locale | null,
  languages: readonly string[],
  dismissed: boolean,
): Locale | null {
  if (dismissed) return null;
  const preferred = stored !== null && isEnabledLocale(stored) ? stored : browserLocale(languages);
  if (preferred === null || preferred === addressLang) return null;
  return preferred;
}
