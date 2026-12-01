/**
 * `{name}` placeholders in reviewed fixed texts (Sources & Method, Stories 3.5 and 3.6). The
 * Markdown holds no numbers: each number is a placeholder filled at build time from a code
 * constant, so a changed constant changes the page without editing any text. Pure; the values are
 * HTML-escaped. Anything unknown, and any brace left over, fails the build, naming the text.
 */

const ESCAPES: Readonly<Record<string, string>> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** `text` safe to put into HTML text or a quoted attribute. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ESCAPES[c] as string);
}

/** One `{name}` placeholder. */
const PLACEHOLDER = /\{([A-Za-z][A-Za-z0-9]*)\}/g;

/**
 * `html` with every `{name}` replaced by `vars[name]` (HTML-escaped). Placeholders named in `keep`
 * are left as they are (e.g. table markers the caller splits at). Throws, naming `name` (the text,
 * e.g. "src/content/fixed/sources-editorial/en.md"), on an unknown placeholder. Does not check for
 * leftover braces: see `assertNoBraces`, or use `fillPlaceholders`.
 */
export function replacePlaceholders(
  html: string,
  vars: Readonly<Record<string, string>>,
  name: string,
  keep: readonly string[] = [],
): string {
  return html.replace(PLACEHOLDER, (m, key: string) => {
    if (keep.includes(key)) return m;
    if (!Object.hasOwn(vars, key)) throw new Error(`${name}: unknown placeholder {${key}}`);
    return escapeHtml(vars[key] as string);
  });
}

/** Throws, naming `name`, when `html` still holds a `{` or `}`. */
export function assertNoBraces(html: string, name: string): void {
  if (!/[{}]/.test(html)) return;
  const left = /\{[^}]*\}?|\}/.exec(html)?.[0] ?? "{";
  throw new Error(`${name}: "${left}" is left over after filling the placeholders`);
}

/**
 * `html` with every placeholder filled (values HTML-escaped). Throws, naming `name`, on an unknown
 * placeholder or any `{` or `}` left over.
 */
export function fillPlaceholders(html: string, vars: Readonly<Record<string, string>>, name: string): string {
  const filled = replacePlaceholders(html, vars, name);
  assertNoBraces(filled, name);
  return filled;
}
