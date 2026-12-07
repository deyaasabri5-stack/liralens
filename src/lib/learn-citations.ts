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

/**
 * The site pages a Learn Article body may link to (Story 6.3; `events-tcmb-decision` and `ahead`
 * Story 6.6), as `[text](#page-{key})`: no URL is
 * written by hand. Each key resolves through routes.ts (`learnPageHrefs`, src/lib/content/learn.ts),
 * only while its target page is built; scripts/check-learn.ts fails the build on any other key.
 */
export const LEARN_PAGE_LINKS = ["outlook-usd-try", "sources", "events-tcmb-decision", "ahead"] as const;
export type LearnPageLink = (typeof LEARN_PAGE_LINKS)[number];

const isLearnPageLink = (key: string): key is LearnPageLink => (LEARN_PAGE_LINKS as readonly string[]).includes(key);

/** `<a href="#page-{key}" …>text</a>`; other attributes after href (a Markdown link title) are dropped. */
const PAGE_LINK = /<a href=(["'])#page-([^"']*)\1(?:\s[^>]*)?>([\s\S]*?)<\/a>/g;

/**
 * `html` with every `<a href="#page-{key}">text</a>` of a known key pointed at `hrefs[key]`: a plain
 * same-tab link (no ↗), the href escaped. A `null` href (the target page is not built) unwraps the
 * link to its text, so there is never a dead link. An unknown key is left untouched (check-learn fails
 * the build on it first; the Article page throws on any leftover `#page-`).
 */
export function renderPageLinks(html: string, hrefs: Readonly<Record<LearnPageLink, string | null>>): string {
  return html.replace(PAGE_LINK, (whole, _q: string, key: string, text: string) => {
    if (!isLearnPageLink(key)) return whole;
    const href = hrefs[key];
    return href === null ? text : `<a href="${escapeHtml(href)}">${text}</a>`;
  });
}
