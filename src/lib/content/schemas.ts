/**
 * Schemas and the entry-id rule for the reviewed fixed texts (AD-6, Story 1.11), kept out of
 * src/content.config.ts so they are unit-tested. Every schema is strict: a wrong type or an unknown
 * key fails the build.
 */
import { z } from "astro/zod";
import { LOCALES } from "../../i18n/locales.ts";

const CONTENT_LANGS: readonly string[] = LOCALES.map((l) => l.code);

/** Frontmatter of `src/content/fixed/{id}/{lang}.md`. */
export const fixedTextSchema = z
  .object({
    factChecked: z.boolean(),
    languageReviewed: z.boolean(),
  })
  .strict();

/** `src/content/fixed/{id}/meta.yaml`. */
export const fixedMetaSchema = z
  .object({
    required: z.boolean(),
    requiresLegal: z.boolean().default(false),
    legalReviewed: z.boolean().default(false),
  })
  .strict();

/** `{id}/{lang}.md` → `{id}/{lang}`; throws (failing the build) for a language the table lacks. */
export function fixedTextId({ entry }: { entry: string }): string {
  const match = /^([^/]+)\/([^/]+)\.md$/.exec(entry);
  if (!match) throw new Error(`src/content/fixed/${entry}: expected {id}/{lang}.md`);
  const [, id, lang] = match;
  if (!CONTENT_LANGS.includes(lang as string)) {
    throw new Error(
      `src/content/fixed/${entry}: "${lang}" is not a content language; name the file one of ${CONTENT_LANGS.join(", ")}`,
    );
  }
  return `${id}/${lang}`;
}

/** `{id}/meta.yaml` → `{id}`. */
export function fixedMetaId({ entry }: { entry: string }): string {
  return entry.replace(/\/meta\.yaml$/, "");
}

/**
 * Frontmatter of `src/content/pages/{id}/{lang}.md` (Story 3.1): the trust pages (About & İletişim,
 * later Privacy, Terms, Sources & Method). The title and headings are UI labels in src/i18n; the
 * Markdown body is the page text. A language file publishes only when both flags are true.
 */
export const pageTextSchema = z
  .object({
    factChecked: z.boolean(),
    languageReviewed: z.boolean(),
  })
  .strict();

/** `src/content/pages/{id}/meta.yaml`: whether the page also needs a legal review before it publishes. */
export const pageMetaSchema = z
  .object({
    requiresLegal: z.boolean().default(false),
    legalReviewed: z.boolean().default(false),
  })
  .strict();

export type PageText = z.infer<typeof pageTextSchema>;
export type PageMeta = z.infer<typeof pageMetaSchema>;

/** `{id}/{lang}.md` → `{id}/{lang}`; throws (failing the build) for a language the table lacks. */
export function pageTextId({ entry }: { entry: string }): string {
  const match = /^([^/]+)\/([^/]+)\.md$/.exec(entry);
  if (!match) throw new Error(`src/content/pages/${entry}: expected {id}/{lang}.md`);
  const [, id, lang] = match;
  if (!CONTENT_LANGS.includes(lang as string)) {
    throw new Error(
      `src/content/pages/${entry}: "${lang}" is not a content language; name the file one of ${CONTENT_LANGS.join(", ")}`,
    );
  }
  return `${id}/${lang}`;
}

/** `{id}/meta.yaml` → `{id}`. */
export function pageMetaId({ entry }: { entry: string }): string {
  return entry.replace(/\/meta\.yaml$/, "");
}
