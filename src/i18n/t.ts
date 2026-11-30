/**
 * UI label lookup (AD-9). Labels live only in src/i18n/{lang}.json under `{ComponentName}.{term}`
 * keys; `en.json` is the reference key set. Importing this module checks key parity for every
 * enabled locale, so a page build fails naming the key when the sets differ. A label may hold
 * `{name}` placeholders, filled by `t(lang, key, vars)`; parity also requires every locale to use
 * the same placeholder set for a key.
 */
import { siteConfig, type Locale } from "../../site.config";
import en from "./en.json";
import tr from "./tr.json";

export type MessageKey = keyof typeof en;
export type Messages = Readonly<Record<string, string>>;

/** Every dictionary that exists, by locale. A locale without a file here has no labels yet. */
const DICTIONARIES: Readonly<Record<string, Messages>> = { en, tr };

/** Matches one `{name}` placeholder. */
const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9]*)\}/g;

/** The placeholder names in `label`, sorted and without duplicates. */
export function placeholdersOf(label: string): string[] {
  return [...new Set([...label.matchAll(PLACEHOLDER)].map((m) => m[1] as string))].sort();
}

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
      if (typeof value !== "string" || value.trim() === "") {
        errors.push(`${lang}.json key "${key}" is empty`);
        continue;
      }
      const ref = Object.hasOwn(reference, key) ? reference[key] : undefined;
      if (typeof ref !== "string") continue;
      const mine = placeholdersOf(value).join(", ");
      const theirs = placeholdersOf(ref).join(", ");
      if (mine !== theirs) {
        errors.push(`${lang}.json key "${key}" has placeholders {${mine}} but en.json has {${theirs}}`);
      }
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

/** Values for a label's `{name}` placeholders. */
export type MessageVars = Readonly<Record<string, string | number>>;

/**
 * The label for `key` in `lang`, with each `{name}` placeholder replaced from `vars`. Throws for a
 * missing key or locale and for a placeholder `vars` does not fill; never returns the raw key.
 */
export function t(lang: Locale, key: MessageKey, vars?: MessageVars): string {
  const dict = DICTIONARIES[lang];
  if (!dict) throw new Error(`t: no dictionary for locale ${JSON.stringify(lang)}`);
  const value = Object.hasOwn(dict, key) ? dict[key] : undefined;
  if (typeof value !== "string" || value === "") {
    throw new Error(`t: missing i18n key ${JSON.stringify(key)} for locale ${JSON.stringify(lang)}`);
  }
  return value.replace(PLACEHOLDER, (_match, name: string) => {
    if (vars === undefined || !Object.hasOwn(vars, name)) {
      throw new Error(`t: missing value for {${name}} in i18n key ${JSON.stringify(key)} (${lang})`);
    }
    return String(vars[name]);
  });
}
