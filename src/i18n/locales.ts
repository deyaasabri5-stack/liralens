/**
 * The locale table (AD-9). It drives `<html lang dir>` and is the only place that knows each
 * language's writing direction. All four languages are described here so formatters and `dir`
 * handling can support them, but only `siteConfig.locales.enabled` produces pages or links.
 */
import { siteConfig, type Locale } from "../../site.config.ts";

export type Dir = "ltr" | "rtl";

export interface LocaleInfo {
  readonly code: string;
  readonly dir: Dir;
  /** The language's name in its own language, as shown in the language picker. */
  readonly nativeName: string;
}

export const LOCALES = [
  { code: "tr", dir: "ltr", nativeName: "Türkçe" },
  { code: "en", dir: "ltr", nativeName: "English" },
  { code: "ar", dir: "rtl", nativeName: "العربية" },
  { code: "ru", dir: "ltr", nativeName: "Русский" },
] as const satisfies readonly LocaleInfo[];

/**
 * The languages whose pages carry the not-an-official-translation line (Story 7.4, NFR-L8): Base.astro
 * renders it and scripts/check-dist.mjs enforces it for exactly these.
 */
export const UNOFFICIAL_LINE_LANGS: readonly string[] = ["ar", "ru"];

/** Every language the table describes, enabled or not (the same four codes as `Locale`). */
export type LocaleCode = (typeof LOCALES)[number]["code"];

// The table and site.config.ts's `Locale` union must name the same codes.
type _SameCodes = [LocaleCode, Locale] extends [Locale, LocaleCode] ? true : never;
const _sameCodes: _SameCodes = true;
void _sameCodes;

/** The table entry for `code`, or `undefined` for a code the table does not describe. */
export function localeInfo(code: string): LocaleInfo | undefined {
  return LOCALES.find((l) => l.code === code);
}

/** True only for languages listed in `siteConfig.locales.enabled`. */
export function isEnabledLocale(code: string): code is Locale {
  return (siteConfig.locales.enabled as readonly string[]).includes(code);
}

/** Throws a clear error unless `code` is an enabled language; returns it narrowed to `Locale`. */
export function assertEnabledLocale(code: string): Locale {
  if (!isEnabledLocale(code)) {
    const known = localeInfo(code) ? "is not enabled" : "is not a known locale";
    throw new Error(
      `Locale ${JSON.stringify(code)} ${known}; enabled locales are ${siteConfig.locales.enabled.join(", ")} (site.config.ts)`,
    );
  }
  return code;
}

/** The enabled languages' table entries, in `siteConfig.locales.enabled` order. */
export function enabledLocales(): readonly (LocaleInfo & { readonly code: Locale })[] {
  return siteConfig.locales.enabled.map((code) => {
    const info = localeInfo(code);
    if (!info) throw new Error(`Enabled locale ${JSON.stringify(code)} is missing from the locale table`);
    return { ...info, code };
  });
}

/** Writing direction for `code`. Throws for a code the table does not describe. */
export function dirOf(code: string): Dir {
  const info = localeInfo(code);
  if (!info) throw new Error(`Locale ${JSON.stringify(code)} is not in the locale table`);
  return info.dir;
}
