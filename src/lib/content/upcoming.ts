/**
 * Upcoming Event notes (Story 4.2), pure so they are unit-tested directly: the per-file rules the
 * check script applies (sources, sentences, citations, the no-prediction lint) and the resolver the
 * What's Ahead page (4.3) and the Home teaser (4.6) use to pick the text shown for a language.
 */
import { checkCitations } from "./event-checks.ts";
import { hasUpcomingWordList, lintUpcomingText, stripLinkTargets } from "./editorial-lint.ts";
import type { EventSource } from "./event-schemas.ts";
import { resolveTranslation, type ContentLang, type TranslationItem } from "./translation.ts";

export const MIN_SENTENCES = 1;
export const MAX_SENTENCES = 3;

/**
 * The number of sentences in a Markdown note body. Rule: Markdown link targets (`](#src-x)`, URLs)
 * are stripped first; then every run of `.`, `?`, Arabic `؟` or `…` that is followed (after any closing quote,
 * bracket or parenthesis) by whitespace or the end of the text ends one sentence. So a decimal
 * ("3.5") or a dotted id inside a link target never counts, and "..." counts once. Abbreviations
 * with dots ("U.S. dollar") would count, so notes write them without dots.
 */
export function countSentences(body: string): number {
  return stripLinkTargets(body).match(/[.?؟…]+(?=["'”’)\]]*(?:\s|$))/g)?.length ?? 0;
}

/** Sources: at least one official source, and the first one is official. News is optional. */
export function upcomingSourceErrors(meta: { readonly sources: readonly Pick<EventSource, "id" | "kind">[] }): string[] {
  const errors: string[] = [];
  if (!meta.sources.some((s) => s.kind === "official")) errors.push("sources: needs at least one official source");
  const first = meta.sources[0];
  if (first !== undefined && first.kind !== "official") {
    errors.push(`sources: the first source must be official (it is "${first.id}", kind ${first.kind})`);
  }
  return errors;
}

/** One `{lang}.md` note file, parsed. */
export interface UpcomingNoteFile {
  readonly lang: string;
  readonly title: string;
  /** The raw Markdown body (after the frontmatter). */
  readonly body: string;
  /** Both review flags true (`isPublishable`). */
  readonly publishable: boolean;
}

/**
 * Every problem in one note file (empty = ok); the caller prefixes the id and file. `meta` is the
 * note's parsed meta.yaml, or `undefined` when it is missing or invalid (citations are then skipped).
 * Every file, draft or not, gets the no-prediction lint, so drafts are clean before review. A file
 * in a language with no word list (AR/RU until Story 7.8) gets only the language-independent rules
 * (images, quotes, `!`, rate-level numbers) and fails once published.
 */
export function upcomingNoteChecks(
  file: UpcomingNoteFile,
  meta: { readonly sources: readonly Pick<EventSource, "id">[] } | undefined,
): string[] {
  const errors: string[] = [];
  const n = countSentences(file.body);
  if (file.body.trim() === "") errors.push("empty body");
  else if (n < MIN_SENTENCES || n > MAX_SENTENCES) {
    errors.push(`body has ${n} sentence(s); a note is ${MIN_SENTENCES} to ${MAX_SENTENCES} sentences`);
  }
  if (meta) errors.push(...checkCitations(file.body, meta));
  if (!hasUpcomingWordList(file.lang) && file.publishable) {
    errors.push(`no word list for ${file.lang}: a published ${file.lang} note cannot be linted for predictions (lists come with Story 7.8)`);
  }
  // Without a word list only the language-independent rules apply (images, quotes, `!`, numbers).
  for (const h of lintUpcomingText(file.title, file.lang)) errors.push(`title: no-prediction lint: ${h.rule}: "${h.match}"`);
  for (const h of lintUpcomingText(file.body, file.lang)) errors.push(`body: no-prediction lint: ${h.rule}: "${h.match}"`);
  return errors;
}

/** What a note entry carries for the resolver. */
export interface UpcomingNoteText {
  readonly title: string;
  readonly body: string;
}

export interface ResolvedUpcomingNote extends UpcomingNoteText {
  /** The language of the text shown; differs from the requested one when `fallback` is true. */
  readonly shownLang: ContentLang;
  /**
   * True when the requested language was missing or unpublishable: the caller renders the
   * TranslationNotice and gives the fallback block its own `lang={shownLang}` and `dir="ltr"`.
   */
  readonly fallback: boolean;
}

/**
 * The note text shown for `lang` (en → tr, tr → en; see `FALLBACK_CHAINS`), or `null` when no
 * language of the note is publishable.
 */
export function resolveUpcomingNote(
  entries: TranslationItem<UpcomingNoteText>,
  lang: ContentLang,
): ResolvedUpcomingNote | null {
  const resolved = resolveTranslation(entries, lang);
  if (!resolved) return null;
  return { title: resolved.value.title, body: resolved.value.body, shownLang: resolved.shownLang, fallback: resolved.fallback };
}
