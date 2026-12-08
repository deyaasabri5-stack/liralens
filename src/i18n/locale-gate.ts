/**
 * The locale enablement gate (Story 7.2), run by scripts/check-locales.ts in `npm run lint` and
 * `npm run build`. Pure: the caller passes the configured locales (site.config.ts, before any
 * fixture switch), the parsed review record src/i18n/ui-review.json, every UI dictionary that
 * exists, the SHA-256 of each reviewed-language file's bytes, and the fixture switch value.
 *
 * - Key parity: every dictionary (tr, en, ar, ru), enabled or not, has exactly en.json's keys, no
 *   empty label, and the same `{placeholder}` set per key.
 * - The review record is `{ "ar": null | sha256hex, "ru": null | sha256hex }`: the SHA-256 of the
 *   reviewed file's text with line endings normalised to `\n` (CRLF → LF, so a Windows checkout
 *   hashes the same), see `reviewText`. Any later edit to the text un-reviews the file. A reviewer
 *   records it with `node -e` or `shasum -a 256` on an LF file, in a commit carrying
 *   "Language-Reviewed: ar.json" / "Language-Reviewed: ru.json".
 * - `ar`/`ru` may be configured only when their recorded hash matches the current file.
 * - The configured list names only known locales.
 * - The fixture switch (`PUBLIC_LL_FIXTURE_LOCALES`) is test-only: any value, from the environment
 *   or a `.env*` file, fails the gate.
 *
 * Plain, erasable TypeScript only: the check script loads this file with Node's type stripping.
 */

import { FIXTURE_ADS_ENV, FIXTURE_ANALYTICS_ENV, FIXTURE_DONATIONS_ENV, FIXTURE_LOCALES_ENV, LOCALE_CODES } from "../../site.config.ts";

/** The languages whose UI file must be Language-Reviewed before they may be enabled. */
export const REVIEWED_UI_LANGS = ["ar", "ru"] as const;

export const REVIEW_FILE = "src/i18n/ui-review.json";

export type Messages = Readonly<Record<string, string>>;

/** The text whose SHA-256 the review record stores: line endings normalised to `\n`. */
export function reviewText(raw: string): string {
  return raw.replace(/\r\n/g, "\n");
}

/** Matches one `{name}` placeholder (also used by `t()` in t.ts). */
export const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9]*)\}/g;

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

export interface LocaleGateInput {
  /** `siteConfig` `locales.enabled` as written in site.config.ts (no fixture locales). */
  readonly configured: readonly string[];
  /** The parsed src/i18n/ui-review.json. */
  readonly review: unknown;
  /** The parsed UI dictionaries by locale; `undefined` when a known locale's file is missing. */
  readonly dicts: Readonly<Record<string, Messages | undefined>>;
  /** SHA-256 hex of each reviewed language's current file bytes; absent when the file is missing. */
  readonly hashes: Readonly<Record<string, string | undefined>>;
  /** The value of PUBLIC_LL_FIXTURE_LOCALES in this run's environment, if any. */
  readonly fixtureEnv?: string | undefined;
  /**
   * Its value as Vite would load it from `.env*` files, by mode (e.g. `production`), if any: those
   * reach `import.meta.env` in the build without being in the environment.
   */
  readonly fixtureEnvFiles?: Readonly<Record<string, string | undefined>>;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const SHA256_HEX = /^[0-9a-f]{64}$/;

/**
 * A test-only fixture switch `name` (Stories 8.2, 8.3): any value, from the environment (`fromEnv`)
 * or a `.env*` file Vite would load (`fromFiles`, by mode), is an error, so a real build can never
 * turn a feature on behind site.config.ts's back.
 */
export function fixtureSwitchErrors(
  name: string,
  fromEnv: string | undefined,
  fromFiles: Readonly<Record<string, string | undefined>> = {},
): string[] {
  const errors: string[] = [];
  for (const [mode, value] of Object.entries(fromFiles)) {
    if (value !== undefined && value.trim() !== "") {
      errors.push(
        `${name} is set in a .env file for Vite mode "${mode}" (${JSON.stringify(value)}): it is test-only and must never be in .env, .env.local or .env.${mode}`,
      );
    }
  }
  if (fromEnv !== undefined && fromEnv.trim() !== "") {
    errors.push(
      `${name} is set (${JSON.stringify(fromEnv)}): it is test-only (playwright.config.ts FIXTURE_ENV) and must never be set for npm run lint or npm run build`,
    );
  }
  return errors;
}

/** Story 8.2 (D2): the analytics fixture switch (`PUBLIC_LL_FIXTURE_ANALYTICS`) is test-only too. */
export function fixtureAnalyticsErrors(fromEnv: string | undefined, fromFiles: Readonly<Record<string, string | undefined>> = {}): string[] {
  return fixtureSwitchErrors(FIXTURE_ANALYTICS_ENV, fromEnv, fromFiles);
}

/** Story 8.3 (D1): the ads fixture switch (`PUBLIC_LL_FIXTURE_ADS`) is test-only too. */
export function fixtureAdsErrors(fromEnv: string | undefined, fromFiles: Readonly<Record<string, string | undefined>> = {}): string[] {
  return fixtureSwitchErrors(FIXTURE_ADS_ENV, fromEnv, fromFiles);
}

/** Story 8.3 (D1): the donations fixture switch (`PUBLIC_LL_FIXTURE_DONATIONS`) is test-only too. */
export function fixtureDonationsErrors(fromEnv: string | undefined, fromFiles: Readonly<Record<string, string | undefined>> = {}): string[] {
  return fixtureSwitchErrors(FIXTURE_DONATIONS_ENV, fromEnv, fromFiles);
}

/** Every problem the gate finds, one string each (empty when all is well). */
export function localeGateErrors(input: LocaleGateInput): string[] {
  const { configured, review, dicts, hashes, fixtureEnv, fixtureEnvFiles = {} } = input;
  const errors: string[] = [];

  for (const [mode, value] of Object.entries(fixtureEnvFiles)) {
    if (value !== undefined && value.trim() !== "") {
      errors.push(
        `${FIXTURE_LOCALES_ENV} is set in a .env file for Vite mode "${mode}" (${JSON.stringify(value)}): it is test-only and must never be in .env, .env.local or .env.${mode}`,
      );
    }
  }

  if (fixtureEnv !== undefined && fixtureEnv.trim() !== "") {
    errors.push(
      `${FIXTURE_LOCALES_ENV} is set (${JSON.stringify(fixtureEnv)}): it is test-only (playwright.config.ts FIXTURE_ENV) and must never be set for npm run lint or npm run build`,
    );
  }

  const known: readonly string[] = LOCALE_CODES;
  for (const code of configured) {
    if (!known.includes(code)) {
      errors.push(`site.config.ts locales.enabled lists "${code}", which is not a known locale (${LOCALE_CODES.join(", ")})`);
    }
  }

  const reference = dicts.en;
  if (!reference) {
    errors.push("en: no src/i18n/en.json dictionary (the reference key set)");
  } else {
    const others: Record<string, Messages | undefined> = {};
    for (const code of LOCALE_CODES) if (code !== "en") others[code] = dicts[code];
    for (const [code, dict] of Object.entries(dicts)) if (code !== "en" && !known.includes(code)) others[code] = dict;
    errors.push(...keyParityErrors(reference, others));
  }

  const recorded = new Map<string, string | null>();
  if (!isRecord(review)) {
    errors.push(`${REVIEW_FILE}: not an object { "ar": null | sha256, "ru": null | sha256 }`);
  } else {
    for (const key of Object.keys(review)) {
      if (!(REVIEWED_UI_LANGS as readonly string[]).includes(key)) {
        errors.push(`${REVIEW_FILE}: unexpected key "${key}" (only ${REVIEWED_UI_LANGS.join(", ")})`);
      }
    }
    for (const lang of REVIEWED_UI_LANGS) {
      const value = review[lang];
      if (value === null) recorded.set(lang, null);
      else if (typeof value === "string" && SHA256_HEX.test(value)) recorded.set(lang, value);
      else errors.push(`${REVIEW_FILE}: "${lang}" must be null or the lowercase SHA-256 hex of the reviewed ${lang}.json`);
    }
  }

  for (const lang of REVIEWED_UI_LANGS) {
    if (!configured.includes(lang)) continue;
    if (!recorded.has(lang)) continue; // the shape error above already fails the gate
    const hash = recorded.get(lang);
    if (hash === null || hash === undefined) {
      errors.push(
        `${lang}.json is not Language-Reviewed (${REVIEW_FILE} "${lang}" is null), but ${lang} is enabled in site.config.ts`,
      );
    } else if (hashes[lang] !== hash) {
      errors.push(
        `${lang}.json changed since its Language-Review (its SHA-256 no longer matches ${REVIEW_FILE}), but ${lang} is enabled in site.config.ts`,
      );
    }
  }
  return errors;
}
