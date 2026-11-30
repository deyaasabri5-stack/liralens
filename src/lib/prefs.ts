/**
 * The only storage access (AD-9, Story 1.10). Everything the site remembers lives in
 * `localStorage` under three keys; there are no cookies. Every access, including reading
 * `globalThis.localStorage` itself (which throws in some privacy modes), is wrapped in try/catch:
 * reads fall back to their default (`null`/`false`) and writes fail silently.
 */
import type { Locale } from "../../site.config";
import { isEnabledLocale } from "../i18n/locales";
import { byCode } from "./currencies";

export const PREF_KEYS = {
  lang: "ll.lang",
  lastPair: "ll.lastPair",
  langNoticeDismissed: "ll.langNoticeDismissed",
} as const;

export interface Pair {
  readonly from: string;
  readonly to: string;
}

function read(key: string): string | null {
  try {
    const storage = globalThis.localStorage;
    if (!storage) return null;
    const value = storage.getItem(key);
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    globalThis.localStorage?.setItem(key, value);
  } catch {
    // Blocked or full storage: the site simply does not remember.
  }
}

/** The remembered language, or `null` when none is stored, storage is blocked or the value is not an enabled locale. */
export function getLang(): Locale | null {
  const value = read(PREF_KEYS.lang);
  return value !== null && isEnabledLocale(value) ? value : null;
}

/** Remembers `lang`. A value that is not an enabled locale is ignored. */
export function setLang(lang: string): void {
  if (isEnabledLocale(lang)) write(PREF_KEYS.lang, lang);
}

const PAIR_SHAPE = /^([A-Z]{3})\/([A-Z]{3})$/;

/** Parses `"USD/TRY"`: two different registry codes. Anything else is `null`. */
function parsePair(value: string | null): Pair | null {
  const m = value === null ? null : PAIR_SHAPE.exec(value);
  if (!m) return null;
  const from = byCode(m[1]!);
  const to = byCode(m[2]!);
  if (!from || !to || from.code === to.code) return null;
  return { from: from.code, to: to.code };
}

/** The last converted pair, or `null` when none is stored, storage is blocked or the value is corrupt. */
export function getLastPair(): Pair | null {
  return parsePair(read(PREF_KEYS.lastPair));
}

/** Remembers the pair as `"FROM/TO"`. A pair that is not two different registry codes is ignored. */
export function setLastPair(pair: Pair): void {
  const from = byCode(pair.from);
  const to = byCode(pair.to);
  if (!from || !to || from.code === to.code) return;
  write(PREF_KEYS.lastPair, `${from.code}/${to.code}`);
}

/** True once the visitor has dismissed the switch-suggestion notice. */
export function isLangNoticeDismissed(): boolean {
  return read(PREF_KEYS.langNoticeDismissed) === "1";
}

/** Remembers that the switch-suggestion notice was dismissed. */
export function dismissLangNotice(): void {
  write(PREF_KEYS.langNoticeDismissed, "1");
}
