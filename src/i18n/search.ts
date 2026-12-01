/**
 * The only search normaliser (Story 1.15). Used by the currency picker, at build and in the
 * browser, so both match the same way. Pure: no `Intl`, no locale-dependent case mapping.
 */

/** Arabic alef variants (hamza above/below, madda, wasla) that all match a bare alef. */
const ALEF_VARIANTS = /[أإآٱ]/g;
/** Arabic alef maksura, matched as yeh. */
const ALEF_MAKSURA = /ى/g;
/** Arabic teh marbuta, matched as heh. */
const TEH_MARBUTA = /ة/g;
/** Persian-keyboard yeh and kaf, matched as the Arabic letters. */
const FARSI_YEH = /\u06CC/g;
const KEHEH = /\u06A9/g;
/** Arabic tatweel (kashida), a stretching mark with no meaning. */
const TATWEEL = /ـ/g;
/** Every combining mark: Latin accents, the Cyrillic diaeresis of ё, Arabic harakat. */
const MARKS = /\p{M}/gu;
/** Turkish dotted capital İ, dotless capital I and dotless small ı all match a plain i. */
const TURKISH_I = /[İIı]/g;

/**
 * `text` folded for search: Turkish İ/I/ı → i (before lowercasing, so the result does not depend
 * on the locale), lowercase, accents and other combining marks removed (NFD), Arabic alef variants
 * → ا, ى → ي, ة → ه, Persian ی → ي and ک → ك, tatweel dropped, whitespace collapsed and trimmed.
 */
export function normalizeSearch(text: string): string {
  return text
    .replace(TURKISH_I, "i")
    .replace(ALEF_VARIANTS, "ا")
    .replace(ALEF_MAKSURA, "ي")
    .replace(TEH_MARBUTA, "ه")
    .replace(FARSI_YEH, "ي")
    .replace(KEHEH, "ك")
    .replace(TATWEEL, "")
    .toLowerCase()
    .normalize("NFD")
    .replace(MARKS, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Splits normalised text into words: runs of letters and digits. */
function words(normalized: string): string[] {
  return normalized.split(/[^\p{L}\p{N}]+/u).filter((w) => w !== "");
}

/**
 * True when every word of `query` starts a word of one of `haystacks` (the same haystack for all
 * of them), after `normalizeSearch`. A query of only symbols or punctuation matches nothing. "Özbek somu" matches "Özbekistan somu"; "dolar" matches
 * "ABD doları". An empty (or blank) query matches everything.
 */
export function matchesSearch(query: string, haystacks: readonly string[]): boolean {
  const normalized = normalizeSearch(query);
  if (normalized === "") return true;
  // Only punctuation or symbols ("$", "€"): nothing to match.
  const tokens = words(normalized);
  if (tokens.length === 0) return false;
  return haystacks.some((haystack) => {
    const hay = words(normalizeSearch(haystack));
    return tokens.every((token) => hay.some((w) => w.startsWith(token)));
  });
}
