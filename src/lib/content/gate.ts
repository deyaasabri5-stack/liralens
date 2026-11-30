/**
 * The review gate for content (AD-6, Story 1.11). Pure, so it is unit-tested without Astro.
 * A language file publishes only when it was fact-checked and language-reviewed, and, for an item
 * whose meta says it needs a legal review, only once that review is done.
 */

/** Review flags in a `{lang}.md` file's frontmatter. */
export interface ReviewFlags {
  readonly factChecked: boolean;
  readonly languageReviewed: boolean;
}

/** An item's `meta.yaml`. */
export interface ItemMeta {
  readonly required: boolean;
  readonly requiresLegal: boolean;
  readonly legalReviewed: boolean;
}

/** True when a language file with `flags` may be shown for an item with `meta`. */
export function isPublishable(flags: ReviewFlags, meta: Pick<ItemMeta, "requiresLegal" | "legalReviewed">): boolean {
  return flags.factChecked && flags.languageReviewed && (!meta.requiresLegal || meta.legalReviewed);
}
