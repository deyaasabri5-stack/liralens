/**
 * The translation fallback for reviewed content (AD-9, Story 1.11). Pure: no `astro:` import, so it
 * is unit-tested directly. `item` maps each content language to its entry; a language that is absent
 * has no file, and one whose `publishable` is false has not passed review. Neither is ever shown.
 */
import type { LocaleCode } from "../../i18n/locales";

/** A content language: every language the locale table describes, enabled or not. */
export type ContentLang = LocaleCode;

/** One language's entry: whether it passed review, plus whatever the caller carries. */
export type TranslationEntry<T extends object = object> = { readonly publishable: boolean } & T;

/** An item's entries by language; absent = no file in that language. */
export type TranslationItem<T extends object = object> = Partial<Record<ContentLang, TranslationEntry<T>>>;

export interface ResolvedTranslation<T extends object = object> {
  /** The entry shown. */
  readonly value: TranslationEntry<T>;
  /** The language of `value`; differs from the requested one when `fallback` is true. */
  readonly shownLang: ContentLang;
  /** True when the requested language was missing or unpublishable. */
  readonly fallback: boolean;
}

/** The languages tried, in order, for each requested language. */
export const FALLBACK_CHAINS: Readonly<Record<ContentLang, readonly ContentLang[]>> = {
  tr: ["tr", "en"],
  en: ["en", "tr"],
  ar: ["ar", "en", "tr"],
  ru: ["ru", "en", "tr"],
};

/**
 * The first publishable entry along `lang`'s fallback chain, or `null` when none is publishable.
 * Throws for a language the chain table does not know.
 */
export function resolveTranslation<T extends object>(
  item: TranslationItem<T>,
  lang: ContentLang,
): ResolvedTranslation<T> | null {
  const chain = Object.hasOwn(FALLBACK_CHAINS, lang) ? FALLBACK_CHAINS[lang] : undefined;
  if (!chain) throw new Error(`resolveTranslation: unknown content language ${JSON.stringify(lang)}`);
  for (const candidate of chain) {
    const entry = Object.hasOwn(item, candidate) ? item[candidate] : undefined;
    if (entry?.publishable === true) return { value: entry, shownLang: candidate, fallback: candidate !== lang };
  }
  return null;
}
