/**
 * UI label lookup (AD-9). Labels live only in src/i18n/{lang}.json under `{ComponentName}.{term}`
 * keys; `en.json` is the reference key set. Importing this module checks key parity for every
 * dictionary in the build (all four outside Vite builds; see `DICTIONARIES`), so a page build fails naming
 * the locale and key when the sets differ. A label may hold `{name}` placeholders, filled by `t(lang, key, vars)`; parity also requires every locale to use
 * the same placeholder set for a key.
 */
import type { Locale } from "../../site.config";
import ar from "./ar.json";
import en from "./en.json";
import ru from "./ru.json";
import tr from "./tr.json";
import { isolateFor } from "./bidi.ts";
import { PLACEHOLDER, keyParityErrors, placeholdersOf, type Messages } from "./locale-gate.ts";

export type MessageKey = keyof typeof en;
export type { Messages };
export { keyParityErrors, placeholdersOf };

// Build constants from astro.config.mjs `vite.define` (Story 7.2): true only when that locale is
// effectively enabled. Undefined outside Vite builds (Vitest), where all four dictionaries load.
declare const __LL_DICT_AR__: boolean | undefined;
declare const __LL_DICT_RU__: boolean | undefined;
const HAS_AR = typeof __LL_DICT_AR__ === "undefined" ? true : __LL_DICT_AR__;
const HAS_RU = typeof __LL_DICT_RU__ === "undefined" ? true : __LL_DICT_RU__;

/**
 * The dictionaries bundled into this build, by locale. AR and RU are agent-written and not yet
 * Language-Reviewed: a build includes them only when that locale is enabled (scripts/check-locales.ts
 * allows enabling only after review), so the real TR/EN build ships no AR/RU labels. Parity over all
 * four files is checked by scripts/check-locales.ts and the unit tests.
 */
export const DICTIONARIES: Readonly<Partial<Record<Locale, Messages>>> = {
  en,
  tr,
  ...(HAS_AR ? { ar } : {}),
  ...(HAS_RU ? { ru } : {}),
};

/** Throws, listing every difference, unless every dictionary's key set matches en.json. */
export function assertKeyParity(
  reference: Messages = en,
  dicts: Readonly<Record<string, Messages | undefined>> = DICTIONARIES,
): void {
  const errors = keyParityErrors(reference, dicts);
  if (errors.length > 0) throw new Error(`i18n key parity failed:\n  - ${errors.join("\n  - ")}`);
}

assertKeyParity();

/** Values for a label's `{name}` placeholders. */
export type MessageVars = Readonly<Record<string, string | number>>;

/** Options of `t()`. */
export interface TOptions {
  /**
   * `false` leaves filled values bare in Arabic too. Only for text that is not shown on a page and
   * must stay machine-readable, e.g. the page address in the Report an error mail body.
   */
  readonly isolate?: boolean;
}

/**
 * The label for `key` in `lang`, with each `{name}` placeholder replaced from `vars`. Throws for a
 * missing key or locale and for a placeholder `vars` does not fill; never returns the raw key.
 * In Arabic every filled value is bidi-isolated (U+2068…U+2069, Story 7.6), so pair codes, numbers,
 * percentages and dates keep their order inside Arabic text; other languages get no isolates.
 */
export function t(lang: Locale, key: MessageKey, vars?: MessageVars, options?: TOptions): string {
  const dict = Object.hasOwn(DICTIONARIES, lang) ? DICTIONARIES[lang] : undefined;
  if (!dict) throw new Error(`t: no dictionary for locale ${JSON.stringify(lang)}`);
  const value = Object.hasOwn(dict, key) ? dict[key] : undefined;
  if (typeof value !== "string" || value === "") {
    throw new Error(`t: missing i18n key ${JSON.stringify(key)} for locale ${JSON.stringify(lang)}`);
  }
  return value.replace(PLACEHOLDER, (_match, name: string) => {
    if (vars === undefined || !Object.hasOwn(vars, name)) {
      throw new Error(`t: missing value for {${name}} in i18n key ${JSON.stringify(key)} (${lang})`);
    }
    return options?.isolate === false ? String(vars[name]) : isolateFor(lang, String(vars[name]));
  });
}
