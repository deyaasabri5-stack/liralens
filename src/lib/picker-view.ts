/**
 * View logic for the currency picker (Story 1.15). Pure: a query in, the codes to show and the
 * text to say out. Runs in the browser on every keystroke; tests run it in Node.
 * Matching: src/i18n/search.ts. Names: src/i18n/currency-names.json via `currencyName`.
 */
import type { Locale } from "../../site.config";
import { currencyName } from "../i18n/currency-name";
import { matchesSearch } from "../i18n/search";
import { t } from "../i18n/t";
import { phase2Currencies, convertibleCurrencies } from "./currencies";

/** What the picker shows for a query. */
export type PickerResults =
  /** Matching Supported Currencies (TRY + Launch), in registry order. */
  | { readonly kind: "list"; readonly codes: readonly string[] }
  /** No Supported Currency matches, but these Phase-2 Currencies do (registry order). */
  | { readonly kind: "phase2"; readonly codes: readonly string[] }
  /** Nothing matches. */
  | { readonly kind: "none" };

/** The texts a currency is found by: its code and its native, tr, en, ar and ru names. */
export function pickerHaystacks(code: string): string[] {
  return [
    code,
    currencyName(code, "native"),
    currencyName(code, "tr"),
    currencyName(code, "en"),
    currencyName(code, "ar"),
    currencyName(code, "ru"),
  ];
}

const matching = (query: string, codes: readonly string[]) => codes.filter((code) => matchesSearch(query, pickerHaystacks(code)));

/**
 * The picker's result for `query`. Names in every language are searched whatever `lang` is; `lang`
 * is the Interface Language the result is shown in (see `pickerMessage`).
 */
export function pickerResults(query: string, _lang: Locale): PickerResults {
  const list = matching(query, convertibleCurrencies().map((c) => c.code));
  if (list.length > 0) return { kind: "list", codes: list };
  const later = matching(query, phase2Currencies().map((c) => c.code));
  return later.length > 0 ? { kind: "phase2", codes: later } : { kind: "none" };
}

/** `Picker.countOne` / `Picker.countOther`: "1 currency", "14 currencies". */
export function countText(lang: Locale, count: number): string {
  return count === 1 ? t(lang, "Picker.countOne") : t(lang, "Picker.countOther", { count });
}

/** One `Picker.phase2` line per code, naming it in the Interface Language. */
export function phase2Lines(lang: Locale, codes: readonly string[]): string[] {
  return codes.map((code) => t(lang, "Picker.phase2", { name: currencyName(code, lang) }));
}

/** What the picker says instead of rows: the Phase-2 lines, the no-match line, or nothing for a list. */
export function pickerMessage(lang: Locale, results: PickerResults): string[] {
  if (results.kind === "phase2") return phase2Lines(lang, results.codes);
  if (results.kind === "none") return [t(lang, "Picker.none")];
  return [];
}

/** What the picker's live region says: the count, or the message lines. */
export function pickerAnnouncement(lang: Locale, results: PickerResults): string {
  return results.kind === "list" ? countText(lang, results.codes.length) : pickerMessage(lang, results).join(" ");
}

/** Keys that move the active row. */
export type PickerKey = "ArrowDown" | "ArrowUp" | "Home" | "End";

/**
 * The active row index after `key`, among `count` visible rows (no wrap). `current` is -1 when no
 * row is active; returns -1 when there are no rows.
 */
export function nextActive(current: number, key: PickerKey, count: number): number {
  if (count <= 0) return -1;
  switch (key) {
    case "Home":
      return 0;
    case "End":
      return count - 1;
    case "ArrowDown":
      return current < 0 ? 0 : Math.min(current + 1, count - 1);
    case "ArrowUp":
      return current < 0 ? 0 : Math.max(current - 1, 0);
  }
}
