/**
 * Trust pages (Story 3.1), the pure side: the list of trust pages, the join of `{lang}.md` texts to
 * their `meta.yaml`, the review gate and the coverage rule. No `astro:` import and every import names
 * its file extension, so the plain-Node launch gate (scripts/check-launch.ts) and scripts/check-dist.mjs
 * use it too. The Astro side is src/lib/content/pages.ts.
 */
import { LOCALES } from "../../i18n/locales.ts";
import { isPublishable } from "./gate.ts";
import type { PageMeta, PageText } from "./schemas.ts";
import { resolveTranslation, type ContentLang, type TranslationItem } from "./translation.ts";

/**
 * Every trust page that exists, by content id (`src/content/pages/{id}/`). Each later story appends
 * its page (privacy, terms, sources) here once it is built. Every enabled locale must have a native
 * or fallback published text of each (`trustPageCoverageErrors`).
 */
export const TRUST_PAGE_IDS = ["about"] as const;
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
 * legalReviewed when the meta requires it). Throws, naming the file, for a text with no meta.yaml,
 * an empty body or no rendered body.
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
