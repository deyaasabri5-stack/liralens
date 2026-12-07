/**
 * Bidi isolation for composed strings (Story 7.6, D1). Pair codes, numbers, percentages, dates and
 * source names inside Arabic text are wrapped in U+2068 FIRST STRONG ISOLATE … U+2069 POP
 * DIRECTIONAL ISOLATE where a string is composed (i18n templates and client-script string builders);
 * Astro markup uses `<bdi>` instead (src/components/Bidi.astro). `format.ts` keeps stripping the
 * marks `Intl` adds to raw output: isolation happens at composition, and only in Arabic.
 *
 * Plain, erasable TypeScript with no imports, so client scripts can bundle it without any dictionary.
 */

export const FSI = "⁨";
export const PDI = "⁩";

/** `s` wrapped in FSI…PDI; idempotent: a string already wrapped is returned as is. */
export function isolate(s: string): string {
  if (s === "") return s;
  if (s.startsWith(FSI) && s.endsWith(PDI) && isSingleIsolate(s)) return s;
  return `${FSI}${s}${PDI}`;
}

/** True when the leading FSI is closed by the trailing PDI (not "⁨a⁩ and ⁨b⁩"). */
function isSingleIsolate(s: string): boolean {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === FSI || c === "⁦" || c === "⁧") depth++;
    else if (c === PDI) {
      depth--;
      if (depth === 0 && i !== s.length - 1) return false;
    }
  }
  return depth === 0;
}

/** `isolate(s)` on Arabic pages, `s` unchanged in every other language. */
export function isolateFor(lang: string, s: string): string {
  return lang === "ar" ? isolate(s) : s;
}

/** The list separator used when joining announcement parts: Arabic comma in Arabic, ", " otherwise. */
export function listSeparator(lang: string): string {
  // U+060C ARABIC COMMA: punctuation, not dictionary text.
  return lang === "ar" ? "\u060C " : ", ";
}
