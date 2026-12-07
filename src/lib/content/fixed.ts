/**
 * Reviewed fixed texts (AD-6, Story 1.11), the Astro side: loads the `fixed` and `fixedMeta`
 * collections, applies the review gate and the translation fallback. The gate and the fallback
 * themselves are pure (gate.ts, translation.ts).
 */
import { getCollection, type CollectionEntry } from "astro:content";
import { LOCALES, enabledLocales } from "../../i18n/locales";
import { assertOwnLegalFlag, isPublishable, type ItemMeta } from "./gate";
import { hasPublishableBase, resolveTranslation, type ContentLang, type ResolvedTranslation, type TranslationItem } from "./translation";

/** One language of a fixed text: its rendered Markdown body. */
export interface FixedTextPayload {
  readonly lang: ContentLang;
  /** The Markdown body rendered to HTML at build time (trusted repository content). */
  readonly html: string;
}

export type ResolvedFixedText = ResolvedTranslation<FixedTextPayload>;

interface FixedItem {
  readonly meta: ItemMeta;
  readonly item: TranslationItem<FixedTextPayload>;
}

const isContentLang = (code: string): code is ContentLang => LOCALES.some((l) => l.code === code);

/**
 * Every fixed text by id, with the gate applied. Throws when a text has no meta.yaml. Not cached:
 * getCollection reads an in-memory store, and the dev server must see edited files.
 */
async function loadFixedTexts(): Promise<ReadonlyMap<string, FixedItem>> {
  const [texts, metas, overlayTexts, overlayMetas] = await Promise.all([
    getCollection("fixed"),
    getCollection("fixedMeta"),
    getCollection("fixedOverlay"),
    getCollection("fixedOverlayMeta"),
  ]);
  const items = collectItems(texts, metas, "src/content/fixed");
  // Story 5.5: an overlay text (LL_FIXED_DIR, the e2e fixture build) replaces the whole item of its id.
  for (const [id, item] of collectItems(overlayTexts ?? [], overlayMetas ?? [], "LL_FIXED_DIR")) items.set(id, item);
  return items;
}

type FixedEntry = CollectionEntry<"fixed"> | CollectionEntry<"fixedOverlay">;
type FixedMetaEntry = CollectionEntry<"fixedMeta"> | CollectionEntry<"fixedOverlayMeta">;

/** The items of one fixed-text directory (`dir` only names it in errors), with the gate applied. */
function collectItems(texts: readonly FixedEntry[], metas: readonly FixedMetaEntry[], dir: string): Map<string, FixedItem> {
  const items = new Map<string, FixedItem>();
  for (const meta of metas) items.set(meta.id, { meta: meta.data, item: {} });
  for (const text of texts) {
    const [id = "", lang = ""] = text.id.split("/");
    const owner = items.get(id);
    if (!owner) throw new Error(`Fixed text "${id}" has no ${dir}/${id}/meta.yaml`);
    if (!isContentLang(lang)) throw new Error(`Fixed text "${text.id}": "${lang}" is not a content language`);
    const html = text.rendered?.html;
    if (html === undefined) throw new Error(`Fixed text "${text.id}" has no rendered body`);
    assertOwnLegalFlag(`${dir}/${id}/${lang}.md`, lang, text.data, owner.meta);
    (owner.item as Record<ContentLang, FixedTextPayload & { publishable: boolean }>)[lang] = {
      publishable: isPublishable(text.data, owner.meta),
      lang,
      html,
    };
  }
  return items;
}

async function itemOf(id: string): Promise<FixedItem> {
  const found = (await loadFixedTexts()).get(id);
  if (!found) throw new Error(`Fixed text "${id}" does not exist (no src/content/fixed/${id}/meta.yaml)`);
  return found;
}

/**
 * The fixed text `id` for `lang`, through the translation fallback. Returns `null` only for an
 * optional item; throws, failing the build and naming the id, when a required item has no
 * publishable language along `lang`'s chain.
 */
export async function getFixedText(id: string, lang: ContentLang): Promise<ResolvedFixedText | null> {
  const { meta, item } = await itemOf(id);
  const resolved = resolveTranslation(item, lang);
  if (resolved === null && meta.required) {
    throw new Error(
      `Required fixed text "${id}" has no publishable text for "${lang}" or its fallbacks (needs factChecked and languageReviewed${meta.requiresLegal ? " and legalReviewed" : ""})`,
    );
  }
  return resolved;
}

/**
 * The fixed text `id` in exactly `lang` when that language is publishable, else `null`; no fallback.
 * Also `null` when the item has neither publishable English nor publishable Turkish (Story 7.4).
 */
export async function getFixedTextExact(id: string, lang: ContentLang): Promise<FixedTextPayload | null> {
  const { item } = await itemOf(id);
  if (!hasPublishableBase(item)) return null;
  const entry = item[lang];
  return entry?.publishable === true ? { lang: entry.lang, html: entry.html } : null;
}

/**
 * Throws, naming the id, unless every `required` fixed text resolves (through the fallback) for
 * every language in `langs` (default: the enabled locales). The Disclaimer runs it, so every build
 * page checks it.
 */
export async function assertRequiredFixedTexts(
  langs: readonly ContentLang[] = enabledLocales().map((l) => l.code),
): Promise<void> {
  for (const [id, { meta, item }] of await loadFixedTexts()) {
    if (!meta.required) continue;
    for (const lang of langs) {
      if (resolveTranslation(item, lang) === null) {
        throw new Error(
          `Required fixed text "${id}" has no publishable text for "${lang}" or its fallbacks (src/content/fixed/${id}/)`,
        );
      }
    }
  }
}
