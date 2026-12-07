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
 * The languages an item must be publishable in (at least one of them) to be shown at all (Story
 * 7.4): an item with neither publishable English nor publishable Turkish is not built in any
 * language, even when an Arabic or Russian entry is publishable.
 */
export const BASE_LANGS: readonly ContentLang[] = ["tr", "en"];

/** True when `item` has a publishable English or Turkish entry, so it may be shown at all. */
export function hasPublishableBase(item: TranslationItem): boolean {
  return BASE_LANGS.some((l) => (Object.hasOwn(item, l) ? item[l] : undefined)?.publishable === true);
}

/**
 * The first publishable entry along `lang`'s fallback chain, or `null` when none is publishable or
 * the item has neither publishable English nor publishable Turkish (`hasPublishableBase`).
 * Throws for a language the chain table does not know.
 */
export function resolveTranslation<T extends object>(
  item: TranslationItem<T>,
  lang: ContentLang,
): ResolvedTranslation<T> | null {
  const chain = Object.hasOwn(FALLBACK_CHAINS, lang) ? FALLBACK_CHAINS[lang] : undefined;
  if (!chain) throw new Error(`resolveTranslation: unknown content language ${JSON.stringify(lang)}`);
  if (!hasPublishableBase(item)) return null;
  for (const candidate of chain) {
    const entry = Object.hasOwn(item, candidate) ? item[candidate] : undefined;
    if (entry?.publishable === true) return { value: entry, shownLang: candidate, fallback: candidate !== lang };
  }
  return null;
}

/**
 * The language the missing-translation notice links to (Story 7.4): the language after `shownLang`
 * in `lang`'s fallback chain (Arabic or Russian showing English → Turkish), else `shownLang` itself
 * (Arabic showing Turkish → Turkish; Turkish showing English → English). Throws for a language the
 * chain table does not know.
 */
export function noticeSwitchTarget(lang: ContentLang, shownLang: ContentLang): ContentLang {
  const chain = Object.hasOwn(FALLBACK_CHAINS, lang) ? FALLBACK_CHAINS[lang] : undefined;
  if (!chain) throw new Error(`noticeSwitchTarget: unknown content language ${JSON.stringify(lang)}`);
  if (shownLang === lang) return shownLang;
  const at = chain.indexOf(shownLang);
  return at === -1 ? shownLang : (chain[at + 1] ?? shownLang);
}
