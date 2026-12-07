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
 * Story 6.6; `currency-usd` Story 6.7), as `[text](#page-{key})`: no URL is
 * written by hand. Each key resolves through routes.ts (`learnPageHrefs`, src/lib/content/learn.ts),
 * only while its target page is built; scripts/check-learn.ts fails the build on any other key.
 * Event Summaries (Story 6.7) are the key family `event-{id}` (`EVENT_PAGE_LINK_PREFIX`), `{id}` a
 * kebab-case Event id.
 */
export const LEARN_PAGE_LINKS = ["outlook-usd-try", "sources", "events-tcmb-decision", "ahead", "currency-usd"] as const;
export type LearnPageLink = (typeof LEARN_PAGE_LINKS)[number];

/** The key family of Event Summary links: `#page-event-{id}` (Story 6.7). */
export const EVENT_PAGE_LINK_PREFIX = "event-";

/** A kebab-case Event id (the same rule as event-schemas.ts `KEBAB_ID` and routes.ts `eventPath`). */
const EVENT_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** The Event id of an `event-{id}` page-link key, or `null` when `key` is not one (or the id is not kebab-case). */
export function eventIdOfPageLink(key: string): string | null {
  if (!key.startsWith(EVENT_PAGE_LINK_PREFIX)) return null;
  const id = key.slice(EVENT_PAGE_LINK_PREFIX.length);
  return EVENT_ID.test(id) ? id : null;
}

/** Every accepted key, for error messages: the static keys, then the Event family. */
export const LEARN_PAGE_LINKS_TEXT = [...LEARN_PAGE_LINKS, `${EVENT_PAGE_LINK_PREFIX}{id}`].join(", ");

/**
 * Where each page link points: the static keys (`null` = target not built), plus `events`, the href
 * of each Event that resolves for the page's language, by Event id (an absent id = not resolving).
 */
export type LearnPageHrefs = Readonly<Record<LearnPageLink, string | null>> & {
  readonly events?: Readonly<Record<string, string>>;
};

const isLearnPageLink = (key: string): key is LearnPageLink => (LEARN_PAGE_LINKS as readonly string[]).includes(key);

/** `<a href="#page-{key}" …>text</a>`; other attributes after href (a Markdown link title) are dropped. */
const PAGE_LINK = /<a href=(["'])#page-([^"']*)\1(?:\s[^>]*)?>([\s\S]*?)<\/a>/g;

/**
 * `html` with every `<a href="#page-{key}">text</a>` of a known key pointed at `hrefs[key]` (an
 * `event-{id}` key at `hrefs.events[id]`): a plain same-tab link (no ↗), the href escaped. A `null`
 * or absent href (the target page is not built, the Event does not resolve) unwraps the
 * link to its text, so there is never a dead link. An unknown key is left untouched (check-learn fails
 * the build on it first; the Article page throws on any leftover `#page-`).
 */
export function renderPageLinks(html: string, hrefs: LearnPageHrefs): string {
  return html.replace(PAGE_LINK, (whole, _q: string, key: string, text: string) => {
    let href: string | null;
    const eventId = eventIdOfPageLink(key);
    if (eventId !== null) {
      const events = hrefs.events ?? {};
      href = Object.hasOwn(events, eventId) ? (events[eventId] ?? null) : null;
    } else if (isLearnPageLink(key)) href = hrefs[key];
    else return whole;
    return href === null ? text : `<a href="${escapeHtml(href)}">${text}</a>`;
  });
}
