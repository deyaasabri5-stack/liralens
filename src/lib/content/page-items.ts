/**
 * Trust pages (Story 3.1), the pure side: the list of trust pages, the join of `{lang}.md` texts to
 * their `meta.yaml`, the review gate and the coverage rule. No `astro:` import and every import names
 * its file extension, so the plain-Node launch gate (scripts/check-launch.ts) and scripts/check-dist.mjs
 * use it too. The Astro side is src/lib/content/pages.ts.
 */
import { LOCALES } from "../../i18n/locales.ts";
import { assertOwnLegalFlag, isPublishable } from "./gate.ts";
import type { PageMeta, PageText } from "./schemas.ts";
import { resolveTranslation, type ContentLang, type TranslationItem } from "./translation.ts";

/**
 * Every trust page that exists, by content id (`src/content/pages/{id}/`): About (3.1), Privacy (3.2),
 * Terms (3.3), Sources & Method (3.4). Every enabled locale must have a native
 * or fallback published text of each (`trustPageCoverageErrors`).
 */
export const TRUST_PAGE_IDS = ["about", "privacy", "terms", "sources"] as const;
export type TrustPageId = (typeof TRUST_PAGE_IDS)[number];

/** One language of a page. */
export interface PageTextPayload {
  readonly lang: ContentLang;
  /** The Markdown body rendered to HTML at build time (trusted repository content). */
  readonly html: string;
}

export interface PageItem<T extends object = PageTextPayload> {
  readonly id: string;
  readonly meta: PageMeta;
  readonly item: TranslationItem<T>;
}

export interface RawPageMeta {
  readonly id: string;
  readonly data: PageMeta;
}

export interface RawPageText {
  /** `{id}/{lang}`. */
  readonly id: string;
  readonly data: PageText;
  readonly body?: string;
  readonly rendered?: { readonly html: string };
}

const isContentLang = (code: string): code is ContentLang => LOCALES.some((l) => l.code === code);

/**
 * Joins texts to their meta, gating each language (factChecked && languageReviewed, plus
 * legalReviewed when the meta requires it, plus the file's own legalReviewed when it declares
 * requiresLegal). Throws, naming the file, for a text with no meta.yaml, an empty body, no rendered
 * body, or an ar/ru file of a legal page that does not declare its own requiresLegal (Story 7.7, D1).
 */
export function buildPageItems(metas: readonly RawPageMeta[], texts: readonly RawPageText[]): PageItem[] {
  const items = new Map<string, { id: string; meta: PageMeta; item: Record<string, unknown> }>();
  for (const m of metas) items.set(m.id, { id: m.id, meta: m.data, item: {} });
  for (const text of texts) {
    const [id = "", lang = ""] = text.id.split("/");
    const owner = items.get(id);
    if (!owner) throw new Error(`Page text "${text.id}" has no src/content/pages/${id}/meta.yaml`);
    if (!isContentLang(lang)) throw new Error(`Page text "${text.id}": "${lang}" is not a content language`);
    if (text.body !== undefined && text.body.trim() === "") throw new Error(`Page text "${text.id}" has an empty body`);
    const html = text.rendered?.html;
    if (html === undefined) throw new Error(`Page text "${text.id}" has no rendered body`);
    assertOwnLegalFlag(`src/content/pages/${id}/${lang}.md`, lang, text.data, owner.meta);
    owner.item[lang] = { publishable: isPublishable(text.data, owner.meta), lang, html };
  }
  return [...items.values()] as PageItem[];
}

/** The languages `item` is published in natively (passed review), in locale-table order. */
export function nativeLanguagesOf(item: TranslationItem): ContentLang[] {
  return LOCALES.map((l) => l.code).filter((code) => item[code]?.publishable === true);
}

/**
 * The coverage rule (Story 3.1): every trust page in `ids` must exist and resolve, natively or
 * through the fallback, for every language in `langs`. One message per missing page or language.
 */
export function trustPageCoverageErrors(
  items: ReadonlyMap<string, TranslationItem>,
  langs: readonly ContentLang[],
  ids: readonly string[] = TRUST_PAGE_IDS,
): string[] {
  const errors: string[] = [];
  for (const id of ids) {
    const item = items.get(id);
    if (!item) {
      errors.push(`trust page "${id}" does not exist (no src/content/pages/${id}/meta.yaml)`);
      continue;
    }
    for (const lang of langs) {
      if (resolveTranslation(item, lang) === null) {
        errors.push(
          `trust page "${id}" has no published text for "${lang}" or its fallbacks (src/content/pages/${id}/: needs factChecked and languageReviewed)`,
        );
      }
    }
  }
  return errors;
}

/**
 * Pages that must be published natively in some languages whenever they publish at all (Story 3.2):
 * the Privacy notice (KVKK aydınlatma metni) is always needed in Turkish, never only as a fallback.
 */
export const REQUIRED_NATIVE: Readonly<Partial<Record<TrustPageId, readonly ContentLang[]>>> = {
  privacy: ["tr"],
};

/**
 * The required-native rule (Story 3.2): a page in `required` that is published natively in any
 * language must also be published natively in each of its required languages. A page with nothing
 * published passes here (the coverage rule reports it). One message per missing language.
 */
export function requiredNativeErrors(
  items: ReadonlyMap<string, TranslationItem>,
  required: Readonly<Partial<Record<string, readonly ContentLang[]>>> = REQUIRED_NATIVE,
): string[] {
  const errors: string[] = [];
  for (const [id, langs] of Object.entries(required)) {
    const item = items.get(id);
    if (!item || langs === undefined) continue;
    const natives = nativeLanguagesOf(item);
    if (natives.length === 0) continue;
    for (const lang of langs) {
      if (!natives.includes(lang)) {
        errors.push(
          `trust page "${id}" is published in [${natives.join(", ")}] but not natively in "${lang}", which it always needs (src/content/pages/${id}/${lang}.md: needs factChecked and languageReviewed)`,
        );
      }
    }
  }
  return errors;
}
