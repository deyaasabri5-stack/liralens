/**
 * UI label lookup (AD-9). Labels live only in src/i18n/{lang}.json under `{ComponentName}.{term}`
 * keys; `en.json` is the reference key set. Importing this module checks key parity for every
 * enabled locale, so a page build fails naming the key when the sets differ.
 */
import { siteConfig, type Locale } from "../../site.config";
import en from "./en.json";
import tr from "./tr.json";

export type MessageKey = keyof typeof en;
export type Messages = Readonly<Record<string, string>>;

/** Every dictionary that exists, by locale. A locale without a file here has no labels yet. */
const DICTIONARIES: Readonly<Record<string, Messages>> = { en, tr };

/**
 * Differences between `reference` and each dictionary in `dicts`, as readable messages naming the
 * locale and the key. Empty when every key set matches the reference exactly.
 */
export function keyParityErrors(reference: Messages, dicts: Readonly<Record<string, Messages | undefined>>): string[] {
  const refKeys = Object.keys(reference);
  const errors: string[] = [];
  for (const [lang, dict] of Object.entries(dicts)) {
    if (!dict) {
      errors.push(`${lang}: no src/i18n/${lang}.json dictionary`);
      continue;
    }
    for (const key of refKeys) if (!Object.hasOwn(dict, key)) errors.push(`${lang}.json is missing key "${key}"`);
    for (const key of Object.keys(dict)) {
      if (!Object.hasOwn(reference, key)) errors.push(`${lang}.json has key "${key}" that en.json lacks`);
    }
    for (const [key, value] of Object.entries(dict)) {
      if (typeof value !== "string" || value.trim() === "") errors.push(`${lang}.json key "${key}" is empty`);
    }
  }
  return errors;
}

/** Throws, listing every difference, unless each enabled locale's key set matches en.json. */
export function assertKeyParity(
  reference: Messages = en,
  dicts: Readonly<Record<string, Messages | undefined>> = Object.fromEntries(
    siteConfig.locales.enabled.map((lang) => [lang, DICTIONARIES[lang]]),
  ),
): void {
  const errors = keyParityErrors(reference, dicts);
  if (errors.length > 0) throw new Error(`i18n key parity failed:\n  - ${errors.join("\n  - ")}`);
}

assertKeyParity();

/** The label for `key` in `lang`. Throws for a missing key or locale; never returns the raw key. */
export function t(lang: Locale, key: MessageKey): string {
  const dict = DICTIONARIES[lang];
  if (!dict) throw new Error(`t: no dictionary for locale ${JSON.stringify(lang)}`);
  const value = Object.hasOwn(dict, key) ? dict[key] : undefined;
  if (typeof value !== "string" || value === "") {
    throw new Error(`t: missing i18n key ${JSON.stringify(key)} for locale ${JSON.stringify(lang)}`);
  }
  return value;
}
