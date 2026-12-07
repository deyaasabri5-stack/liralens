/**
 * Inline citations of a Learn Article (Story 6.1), pure so they are unit-tested directly. In the
 * Markdown each factual claim is `[claim](#src-{id})`; in the rendered HTML that is
 * `<a href="#src-{id}">claim</a>`. `renderCitations` turns each one whose id is a listed source into
 * an external link to that source: a new tab, a small "↗" mark (hidden from assistive technology) and
 * a visually hidden "opens in a new tab". An unknown id is left untouched (scripts/check-learn.ts fails
 * the build on it first). The hidden text is " ({label})", as on Event source rows, so it never
 * runs into the claim's last word. The claim's own HTML is kept as rendered; the URL and the label are escaped.
 * No remark/rehype plugin: the rendered HTML string is post-processed.
 */

export interface CitationSource {
  readonly id: string;
  readonly url: string;
}

/** Escapes `&`, `<`, `>`, `"` and `'` for HTML text and double-quoted attribute values. */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** `<a href="#src-{id}" …>claim</a>`; other attributes after href (a Markdown link title) are dropped. */
const CITATION = /<a href=(["'])#src-([^"']*)\1(?:\s[^>]*)?>([\s\S]*?)<\/a>/g;

/**
 * `html` with every `<a href="#src-{id}">claim</a>` whose id is in `sources` pointed at the source's
 * URL. `opensNewTab` is the visually hidden text ("opens in a new tab"), in the language of the text.
 */
export function renderCitations(html: string, sources: readonly CitationSource[], opensNewTab: string): string {
  const byId = new Map(sources.map((s) => [s.id, s.url]));
  return html.replace(CITATION, (whole, _q: string, id: string, claim: string) => {
    const url = byId.get(id);
    if (url === undefined) return whole;
    return (
      `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" class="cite">${claim}` +
      `<span aria-hidden="true" class="cite__mark">↗</span><span class="visually-hidden"> (${escapeHtml(opensNewTab)})</span></a>`
    );
  });
}
