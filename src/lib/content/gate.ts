/**
 * The review gate for content (AD-6, Story 1.11). Pure, so it is unit-tested without Astro.
 * A language file publishes only when it was fact-checked and language-reviewed, and, for an item
 * whose meta says it needs a legal review, only once that review is done.
 */

import { BASE_LANGS, type ContentLang } from "./translation.ts";

/** Review flags in a `{lang}.md` file's frontmatter. */
export interface ReviewFlags {
  readonly factChecked: boolean;
  readonly languageReviewed: boolean;
  /** The file's own legal gate (Story 7.7, D1); absent = false. */
  readonly requiresLegal?: boolean;
  /** The file's own legal review (Story 7.7, D1); absent = false. */
  readonly legalReviewed?: boolean;
}

/** An item's `meta.yaml`. */
export interface ItemMeta {
  readonly required: boolean;
  readonly requiresLegal: boolean;
  readonly legalReviewed: boolean;
  /** Story 7.7 (D1): each translation (non-base language file) needs its own legal review; absent = false. */
  readonly translationsRequireLegal?: boolean;
}

/** True when a language file with `flags` may be shown for an item with `meta`. */
export function isPublishable(flags: ReviewFlags, meta: Pick<ItemMeta, "requiresLegal" | "legalReviewed">): boolean {
  return (
    flags.factChecked &&
    flags.languageReviewed &&
    (!meta.requiresLegal || meta.legalReviewed) &&
    (flags.requiresLegal !== true || flags.legalReviewed === true)
  );
}

/**
 * Throws, naming `file`, when `lang` is a translation (any language but the base TR/EN) of an item
 * whose meta.yaml requires a legal review (`requiresLegal`, or `translationsRequireLegal` for the
 * translations only) but the file itself does not declare `requiresLegal: true` (Story 7.7, D1). So a
 * lawyer's review of the TR/EN text (meta.yaml legalReviewed) never publishes a translated legal text.
 */
export function assertOwnLegalFlag(
  file: string,
  lang: string,
  flags: ReviewFlags,
  meta: Pick<ItemMeta, "requiresLegal" | "translationsRequireLegal">,
): void {
  const needed = meta.requiresLegal || meta.translationsRequireLegal === true;
  if (needed && !BASE_LANGS.includes(lang as ContentLang) && flags.requiresLegal !== true) {
    throw new Error(
      `${file}: its item requires a legal review of this translation (meta.yaml requiresLegal or translationsRequireLegal: true), so this ${lang} file must declare requiresLegal: true and its own legalReviewed`,
    );
  }
}
