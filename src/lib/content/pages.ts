/**
 * Trust pages (Story 3.1), the Astro side: loads the `pages` and `pageMeta` collections, applies the
 * review gate and the translation fallback. A page with no publishable language along a locale's
 * chain is absent for that locale: no route, no footer link, no sitemap entry. The join, the gate and
 * the coverage rule are pure (page-items.ts) and unit-tested.
 */
import { getCollection } from "astro:content";
import { enabledLocales, isEnabledLocale } from "../../i18n/locales";
import type { Locale } from "../../../site.config";
import {
  buildPageItems,
  nativeLanguagesOf,
  requiredNativeErrors as requiredNativeErrorsOf,
  trustPageCoverageErrors as coverageErrorsOf,
  type PageItem,
  type PageTextPayload,
} from "./page-items";
import { resolveTranslation, type ContentLang } from "./translation";

/** A page resolved for one requested language. */
export interface ResolvedPage {
  /** The language entry shown. */
  readonly entry: PageTextPayload;
  /** The language of `entry`; differs from the requested one when `fallback` is true. */
  readonly shownLang: ContentLang;
  /** True when the requested language was missing or unpublishable. */
  readonly fallback: boolean;
}

/** Every page by id, with the gate applied. Not cached: the dev server must see edited files. */
async function loadPages(): Promise<ReadonlyMap<string, PageItem>> {
  const [texts, metas] = await Promise.all([getCollection("pages"), getCollection("pageMeta")]);
  return new Map(buildPageItems(metas, texts).map((p) => [p.id, p]));
}

/** The page `id` for `lang` through the fallback, or `null` when it does not exist or nothing resolves. */
export async function getPage(id: string, lang: ContentLang): Promise<ResolvedPage | null> {
  const found = (await loadPages()).get(id);
  if (!found) return null;
  const resolved = resolveTranslation(found.item, lang);
  if (resolved === null) return null;
  const { lang: shown, html } = resolved.value;
  return { entry: { lang: shown, html }, shownLang: resolved.shownLang, fallback: resolved.fallback };
}

/** The enabled languages page `id` is published in natively (its hreflang set); empty when none. */
export async function pageNatives(id: string): Promise<Locale[]> {
  const found = (await loadPages()).get(id);
  return found ? nativeLanguagesOf(found.item).filter(isEnabledLocale) : [];
}

/** The trust-page coverage problems for the enabled locales (empty when every locale is covered). */
export async function trustPageCoverageErrors(): Promise<string[]> {
  const pages = await loadPages();
  return coverageErrorsOf(
    new Map([...pages].map(([id, p]) => [id, p.item])),
    enabledLocales().map((l) => l.code),
  );
}

/**
 * The required-native problems (Story 3.2: a published Privacy page always has a native TR text).
 * Empty when the rule holds; the page that is affected throws on these, failing the build.
 */
export async function requiredNativeErrors(): Promise<string[]> {
  const pages = await loadPages();
  return requiredNativeErrorsOf(new Map([...pages].map(([id, p]) => [id, p.item])));
}
