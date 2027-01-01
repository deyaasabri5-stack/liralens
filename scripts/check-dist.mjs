#!/usr/bin/env node
// Post-build checks, run by `npm run build` after `astro build`. Each fails the build, listing every
// offending file:
//   - Disclaimer (Story 1.11): every built page (dist/**/*.html) ends with exactly one
//     [data-disclaimer] element, containing a lang="tr" block, as the last element of the page's site
//     <footer> (the one directly inside <body>).
//   - Not-an-official-translation line (Story 7.4, NFR-L8, EVDS terms): every page under ar/ or ru/
//     (404.html included) has exactly one [data-unofficial-translation] element, the site <footer>
//     element just before the Disclaimer; every other page (TR/EN, root /index.html and /404.html) has none.
//   - Links (Story 1.12): every internal a[href], link[href], script[src] and img[src] (relative,
//     root-relative or on the siteConfig.siteUrl origin; fragment and query stripped) maps to a file in
//     dist (`/x/` → `x/index.html`).
//   - Headings (Story 1.12): every page has exactly one <h1>.
//   - Titles (Story 1.12): every page has a <title>, and no two pages share one (a fallback page, whose
//     canonical is another page, may repeat that page's title: Story 2.6).
//   - Sitemap (Story 1.12): no sitemap <loc> is a not-found page, noindex, not its own canonical, or
//     outside /{enabled locale}/ (so never /ar/ or /ru/); every indexable page under /{enabled}/ is
//     listed. Localized not-found pages must be {lang}/404.html, never {lang}/404/index.html.
//   - SEO head (Story 8.5): every page's <html lang> matches its /{lang}/ path segment. A noindex page
//     (the not-found pages included) has no canonical, hreflang or og:url. Every indexable page has a
//     non-empty meta description, og:title (equal to <title>) and og:description, an absolute
//     canonical on siteConfig.siteUrl and og:url equal to it. A fallback page (canonical elsewhere)
//     has no hreflang and its canonical is a built, indexable, self-canonical page. Any other page:
//     hreflang only for enabled locales plus x-default = {siteUrl}/, no duplicates, its own locale
//     pointing at itself, each code pointing at a /{code}/ address, and each target built,
//     indexable, self-canonical and listing it back under its own locale (x-default for /). The
//     x-default target / must be a built, indexable, self-canonical page. No page has two meta
//     descriptions, og:title, og:description, og:url or canonical links.
//   - robots.txt (Story 8.5): exists, has `User-agent: *`, `Allow: /` and
//     `Sitemap: {siteUrl}/sitemap-index.xml`, and never `Disallow: /` or `Disallow: /*`.
//   - Budgets (Story 1.14, NFR-P2): per page, the initial JS (the gzip size of every
//     <script type="module" src> plus the /_astro/ modules it statically imports, transitively, each
//     counted once) is at most 50 KB, and the inline data (every <script type="application/json">
//     body, gzip) is at most 20 KB.
//   - Footer (Story 3.1): every page's site <footer> holds one [data-footer-links] block whose
//     a[data-footer-link] hrefs are, in FOOTER_ORDER, exactly the trust pages built for the page's
//     <html lang> (`{lang}/{page}/index.html`), one mailto: [data-footer-email] link, and the
//     #contact link [data-footer-contact-link] exactly when About is built for that language. With
//     siteConfig.donations on (Story 8.3), the list holds exactly one extra item: the donation link
//     [data-footer-donation] (siteConfig.donationUrl, new tab, rel="noopener noreferrer", hidden
//     new-tab text), right after About; with donations off, no extra item.
//   - Monetization (Story 8.3), driven by the effective siteConfig (so the e2e fixture switches count):
//     with `ads` off a page has no [data-ad-slot] and no [data-consent-banner]; with `donations` off no
//     [data-footer-donation]. With `ads` on every [data-ad-slot] is an <aside> inside <main> named in
//     src/lib/ad-slots.ts AD_SLOT_POSITIONS, with a non-empty aria-label and a caption; none sits inside
//     a data component (AD_FORBIDDEN_ANCESTORS) or the Disclaimer, none is the element just before the
//     Disclaimer, no name appears twice on a page, and nothing in a slot has `autoplay`. Each error
//     names the page path and the slot.
//   - Consent gate (Story 8.4, D7): no <script src> names any origin but the site's own and, only while
//     `analytics` is "umami", siteConfig.umami.origin; with `ads` on that still holds (ad and consent
//     scripts are injected only after consent, never in the HTML). With `ads` on, each page has exactly
//     one [data-consent-banner], server-rendered `hidden`, with one [data-consent-accept] and one
//     [data-consent-reject] button.
//   - Headers (Story 8.4, D5): `{outDir}/_headers` exists and equals renderHeaders(siteConfig)
//     (src/lib/headers.ts), so a build whose integration stopped writing it fails.
//   - Data Sources (Story 3.4): every `source` value in the data directory's JSON files ($LL_DATA_DIR,
//     else data/: rates, calendar, …) is a src/lib/sources.ts id; and each built Sources & Method page
//     ({lang}/sources/index.html) has the #data-sources section and a [data-source-card] for every
//     registry id and every `source` value found in the data.
//   - Calculations (Story 3.5): each built Sources & Method page has the #calculations section, a
//     [data-peg-row] for every pegged Launch Currency and a [data-ecb-row] for every Launch Currency
//     with its own rate (src/lib/currencies.ts `quotedCurrencies()`; the Lira Basket has none).
//   - Currency pages (Story 5.1, CLI only): every enabled language with any Currency page has one for
//     every Launch Currency and the Lira Basket ({lang}/currency/{code}/index.html).
//   - Report an error (Story 3.7): every built Home ({lang}/index.html), Currency page
//     ({lang}/currency/*/), Event Summary page ({lang}/events/*/) and Learn Article page
//     ({lang}/learn/*/, Story 6.1) of an enabled language has exactly one a[data-report-error], inside <main> and outside the site footer, whose href is a mailto: link
//     whose decoded body names that page's own absolute address (siteConfig.siteUrl + its path).
//   - Arabic font (Story 7.5, D2): a page whose <html lang> is "ar" links the Noto Sans Arabic stylesheet
//     (src/lib/arabic-font.ts) exactly once; every other page links it never; no page preloads a font. A dist with no lang="ar" page (the real TR/EN build) holds no Arabic font file
//     or font stylesheet (each found file is named); one with Arabic pages holds every one of them.
// Warnings (printed, never failing; `npm run check:launch` fails on them): contact placeholders in
// site.config.ts, and a trust page with no built page for an enabled locale.
// Later stories add more built-page checks here.
//
// Usage: node scripts/check-dist.mjs [path/to/dist]   (default: $LL_OUT_DIR, else dist)
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { LOCALE_CODES, siteConfig } from "../site.config.ts";
import { AD_SLOT_POSITIONS } from "../src/lib/ad-slots.ts";
import { metaContentSecurityPolicy, renderHeaders } from "../src/lib/headers.ts";
import { UNOFFICIAL_LINE_LANGS } from "../src/i18n/locales.ts";
import { ARABIC_FONT_CSS_PATH, ARABIC_FONT_DIST_FILES } from "../src/lib/arabic-font.ts";
import { contactPlaceholderFields, mailtoHref, siteContact } from "../src/lib/contact.ts";
import { TRUST_PAGE_IDS } from "../src/lib/content/page-items.ts";
import { launchCurrencies, quotedCurrencies } from "../src/lib/currencies.ts";
import { SOURCE_IDS } from "../src/lib/sources.ts";

const VOID = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr",
]);
/** Elements whose content is raw text, never tags. */
const RAW_TEXT = new Set(["script", "style", "textarea", "title"]);

const TAG = /<(\/?)([A-Za-z][A-Za-z0-9:-]*)((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/g;
const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

/**
 * @typedef {{ tag: string, attrs: Record<string, string>, children: Node[], parent: Node | null, start?: number, end?: number, src?: string }} Node
 * `start`/`end` bound the element's content in the parsed source (`end` only once its end tag is
 * seen); the root carries that source as `src` (see textOf).
 */

/** Parses an attribute string into a lowercase-keyed map (a bare attribute has the value ""). */
function parseAttrs(text) {
  /** @type {Record<string, string>} */
  const attrs = {};
  for (const m of text.matchAll(ATTR)) attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return attrs;
}

/**
 * A minimal element tree of `html`: enough for the checks below on Astro's well-formed output.
 * Comments and raw-text contents are skipped; a stray end tag closes back to its matching element.
 * @param {string} html
 * @returns {Node}
 */
export function parseHtml(html) {
  /** @type {Node} */
  const src = html.replace(/<!--[\s\S]*?-->/g, "");
  const root = { tag: "#root", attrs: {}, children: [], parent: null, src };
  let current = root;
  TAG.lastIndex = 0;
  let m;
  while ((m = TAG.exec(src)) !== null) {
    const [, closing, rawName, attrText, selfClosing] = m;
    const tag = rawName.toLowerCase();
    if (closing) {
      let node = current;
      while (node !== root && node.tag !== tag) node = /** @type {Node} */ (node.parent);
      if (node !== root) {
        node.end = m.index;
        current = /** @type {Node} */ (node.parent);
      }
      continue;
    }
    /** @type {Node} */
    const node = { tag, attrs: parseAttrs(attrText), children: [], parent: current, start: TAG.lastIndex };
    current.children.push(node);
    if (VOID.has(tag) || selfClosing) continue;
    if (RAW_TEXT.has(tag)) {
      // Searched case-insensitively in the original string: lowercasing it first can change its
      // length ("İ" lowercases to two code units) and shift every index after it.
      const endTag = new RegExp(`</${tag}`, "gi");
      endTag.lastIndex = TAG.lastIndex;
      const end = endTag.exec(src)?.index ?? -1;
      TAG.lastIndex = end === -1 ? src.length : end;
      continue;
    }
    current = node;
  }
  return root;
}

/**
 * The text content of `node` (tags stripped, entities decoded, whitespace collapsed); "" when its
 * end tag was never seen.
 * @param {Node} node
 * @returns {string}
 */
export function textOf(node) {
  let root = node;
  while (root.parent) root = root.parent;
  if (root.src === undefined || node.start === undefined || node.end === undefined) return "";
  return decodeEntities(root.src.slice(node.start, node.end).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

/** Every element under `node` (depth first, document order). */
export function* descendants(node) {
  for (const child of node.children) {
    yield child;
    yield* descendants(child);
  }
}

/**
 * The Disclaimer problems in one built page; empty when it passes.
 * @param {string} html
 * @returns {string[]}
 */
export function disclaimerErrors(html) {
  const root = parseHtml(html);
  const all = [...descendants(root)];
  const disclaimers = all.filter((n) => Object.hasOwn(n.attrs, "data-disclaimer"));
  if (disclaimers.length !== 1) return [`expected exactly one [data-disclaimer], found ${disclaimers.length}`];
  const [disclaimer] = disclaimers;
  const errors = [];
  if (![...descendants(disclaimer)].some((n) => n.attrs.lang === "tr")) {
    errors.push('the Disclaimer has no lang="tr" block');
  }
  // The site footer is a direct child of <body>; footers inside articles or quotes do not count.
  const footers = all.filter((n) => n.tag === "footer" && n.parent?.tag === "body");
  if (footers.length !== 1) {
    errors.push(`expected exactly one site <footer> (a child of <body>), found ${footers.length}`);
  } else if (disclaimer.parent !== footers[0] || footers[0].children.at(-1) !== disclaimer) {
    errors.push("the Disclaimer is not the last element of the <footer>");
  }
  return errors;
}

/** The languages whose pages carry the not-an-official-translation line (Story 7.4; src/i18n/locales.ts). */
export { UNOFFICIAL_LINE_LANGS };

/** Whether the dist-relative `file` is an /ar/… or /ru/… page, which needs the line. */
export const needsUnofficialLine = (file) => UNOFFICIAL_LINE_LANGS.includes(file.split("/")[0] ?? "") && file.includes("/");

/**
 * The not-an-official-translation line problems in one built page (Story 7.4); empty when it passes.
 * `file` is the page's dist-relative path: under ar/ or ru/ the line is required (exactly one, the
 * site footer's element just before the Disclaimer), anywhere else it is forbidden.
 * @param {string} html
 * @param {string} file
 * @returns {string[]}
 */
export function unofficialLineErrors(html, file) {
  const all = [...descendants(parseHtml(html))];
  const lines = all.filter((n) => Object.hasOwn(n.attrs, "data-unofficial-translation"));
  if (!needsUnofficialLine(file)) {
    return lines.length === 0 ? [] : [`a page outside /ar/ and /ru/ has ${lines.length} [data-unofficial-translation] element(s); expected none`];
  }
  if (lines.length !== 1) {
    return [`expected exactly one [data-unofficial-translation] (the not-an-official-translation line), found ${lines.length}`];
  }
  const errors = [];
  const [line] = lines;
  if (!(line.attrs.lang ?? "").trim()) errors.push("the not-an-official-translation line has no lang attribute");
  if (!textOf(line)) errors.push("the not-an-official-translation line is empty");
  const footers = all.filter((n) => n.tag === "footer" && n.parent?.tag === "body");
  if (footers.length !== 1) return errors; // disclaimerErrors reports it
  const children = footers[0].children;
  const at = children.indexOf(lines[0]);
  const next = at === -1 ? undefined : children[at + 1];
  if (at === -1 || !next || !Object.hasOwn(next.attrs, "data-disclaimer")) {
    errors.push("the not-an-official-translation line is not the <footer> element just before the Disclaimer");
  }
  return errors;
}

/**
 * The footer links in their final order (Story 3.1): a copy of src/lib/footer-links.ts FOOTER_ORDER
 * (a unit test keeps them equal), each the trust page id, which is also its URL segment
 * (`/{lang}/{id}/`, src/lib/routes.ts).
 */
export const FOOTER_ORDER = ["sources", "about", "privacy", "terms"];

/**
 * The footer problems in one built page; empty when it passes. `exists` says whether a
 * dist-relative file was built. The expected links are those trust pages built for the page's
 * `<html lang>`, in FOOTER_ORDER. With `donations` on (Story 8.3) the footer list holds exactly one
 * more item, the donation link, right after About (or where About would be); with it off, none.
 * @param {string} html
 * @param {(distFile: string) => boolean} exists
 * @param {{ donations?: boolean, donationUrl?: string }} [options] default: the effective siteConfig
 * @returns {string[]}
 */
export function footerErrors(html, exists, { donations = siteConfig.donations, donationUrl = siteConfig.donationUrl } = {}) {
  const all = [...descendants(parseHtml(html))];
  const lang = all.find((n) => n.tag === "html")?.attrs.lang ?? "";
  const footers = all.filter((n) => n.tag === "footer" && n.parent?.tag === "body");
  if (footers.length !== 1) return []; // disclaimerErrors reports it
  const inFooter = [...descendants(footers[0])];
  const blocks = inFooter.filter((n) => Object.hasOwn(n.attrs, "data-footer-links"));
  if (blocks.length !== 1) return [`expected exactly one [data-footer-links] in the <footer>, found ${blocks.length}`];
  const block = [...descendants(blocks[0])];
  const hrefOf = (n) => decodeEntities(n.attrs.href ?? "").trim();
  const errors = [];
  const expected = FOOTER_ORDER.filter((id) => exists(`${lang}/${id}/index.html`)).map((id) => `/${lang}/${id}/`);
  const actual = block.filter((n) => n.tag === "a" && Object.hasOwn(n.attrs, "data-footer-link")).map(hrefOf);
  if (actual.join(" ") !== expected.join(" ")) {
    errors.push(
      `footer links are [${actual.join(", ")}], expected [${expected.join(", ")}] (FOOTER_ORDER, pages built for lang="${lang}")`,
    );
  }
  const emails = block.filter((n) => n.tag === "a" && Object.hasOwn(n.attrs, "data-footer-email"));
  if (emails.length !== 1 || !/^mailto:[^@\s]+@[^@\s]+$/.test(hrefOf(emails[0]))) {
    errors.push("the footer needs exactly one mailto: contact e-mail link [data-footer-email]");
  }
  errors.push(...donationLinkErrors(block, actual.length, { donations, donationUrl }));
  const contactLinks = block.filter((n) => n.tag === "a" && Object.hasOwn(n.attrs, "data-footer-contact-link")).map(hrefOf);
  const aboutBuilt = exists(`${lang}/about/index.html`);
  const wantContact = aboutBuilt ? [`/${lang}/about/#contact`] : [];
  if (contactLinks.join(" ") !== wantContact.join(" ")) {
    errors.push(
      aboutBuilt
        ? `the footer needs one link to /${lang}/about/#contact [data-footer-contact-link], found [${contactLinks.join(", ")}]`
        : `the footer links to the contact section, but no ${lang}/about/ page is built`,
    );
  }
  return errors;
}

/**
 * The donation link problems of a footer links block (Story 8.3, D5): `block` is every element in
 * [data-footer-links], `linkCount` the number of a[data-footer-link]. The footer list's items must be
 * the trust page links plus, only with `donations` on, one item holding the donation link, placed
 * right after About (after every link up to About in FOOTER_ORDER).
 * @param {Node[]} block
 * @param {number} linkCount
 * @param {{ donations: boolean, donationUrl: string }} options
 * @returns {string[]}
 */
function donationLinkErrors(block, linkCount, { donations, donationUrl }) {
  const errors = [];
  const items = block.filter((n) => n.tag === "li" && n.parent?.tag === "ul");
  const want = linkCount + (donations ? 1 : 0);
  if (items.length !== want) {
    errors.push(
      `the footer list has ${items.length} item(s), expected ${want} (the footer links${donations ? " and the donation link" : "; no extra item while donations are off"})`,
    );
  }
  if (!donations) return errors;
  const links = block.filter((n) => n.tag === "a" && Object.hasOwn(n.attrs, "data-footer-donation"));
  if (links.length !== 1) return [...errors, `donations are on: expected exactly one donation link [data-footer-donation] in the footer, found ${links.length}`];
  const [link] = links;
  const href = decodeEntities(link.attrs.href ?? "").trim();
  if (href !== donationUrl) errors.push(`the donation link goes to ${JSON.stringify(href)}, expected site.config.ts donationUrl ${JSON.stringify(donationUrl)}`);
  if (link.attrs.target !== "_blank") errors.push('the donation link must open in a new tab (target="_blank")');
  const rel = (link.attrs.rel ?? "").toLowerCase().split(/\s+/);
  if (!rel.includes("noopener") || !rel.includes("noreferrer")) errors.push('the donation link needs rel="noopener noreferrer"');
  if (!textOf(link)) errors.push("the donation link has no text");
  const hidden = [...descendants(link)].filter((n) => (n.attrs.class ?? "").split(/\s+/).includes("visually-hidden"));
  if (hidden.length !== 1 || !textOf(hidden[0])) errors.push("the donation link needs its hidden \"opens in a new tab\" text (.visually-hidden)");
  const item = link.parent;
  if (item?.tag !== "li" || !items.includes(item)) {
    errors.push("the donation link must be an item of the footer list");
  } else {
    const aboutAt = FOOTER_ORDER.indexOf("about");
    const before = items.slice(0, items.indexOf(item));
    const after = items.slice(items.indexOf(item) + 1);
    const idOf = (li) => [...descendants(li)].find((n) => Object.hasOwn(n.attrs, "data-footer-link"))?.attrs["data-footer-link"];
    const misplaced =
      before.some((li) => FOOTER_ORDER.indexOf(idOf(li) ?? "") > aboutAt) || after.some((li) => FOOTER_ORDER.indexOf(idOf(li) ?? "") <= aboutAt);
    if (misplaced) errors.push("the donation link must come right after About in the footer list");
  }
  return errors;
}

/**
 * The data components and other blocks an Ad slot must never sit inside (Story 8.3, D6): the
 * Converter, every chart, the Outlook explanation, the survey marker, Event Summaries and the Event
 * sheet/panel, the Events-in-range list, the Stale banner and the Disclaimer.
 */
export const AD_FORBIDDEN_ANCESTORS = [
  "[data-converter]",
  "[data-rate-chart]",
  "[data-series-chart]",
  "[data-outlook-chart]",
  "[data-outlook-explanation]",
  "[data-survey-marker]",
  "[data-event-summary]",
  "[data-event-sheet]",
  ".event-panel",
  "[data-events-in-range]",
  "[data-stale-banner]",
  "[data-disclaimer]",
];

/** Whether `node` matches a simple `[attr]` or `.class` selector. */
function matchesSimple(node, selector) {
  if (selector.startsWith("[")) return Object.hasOwn(node.attrs, selector.slice(1, -1));
  return (node.attrs.class ?? "").split(/\s+/).includes(selector.slice(1));
}

/**
 * The monetization problems of one built page (Story 8.3, D6); empty when it passes. `pagePath` is the
 * page's address (named in each error with the slot's name). The switches default to the effective
 * siteConfig, so the e2e fixture build's PUBLIC_LL_FIXTURE_ADS / _DONATIONS count.
 * @param {string} html
 * @param {string} pagePath
 * @param {{ ads?: boolean, donations?: boolean }} [options]
 * @returns {string[]}
 */
export function monetizationErrors(html, pagePath, { ads = siteConfig.ads, donations = siteConfig.donations } = {}) {
  const all = [...descendants(parseHtml(html))];
  const slots = all.filter((n) => Object.hasOwn(n.attrs, "data-ad-slot"));
  const errors = [];
  const nameOf = (slot) => JSON.stringify(slot.attrs["data-ad-slot"] ?? "");
  if (!ads) {
    for (const slot of slots) errors.push(`${pagePath}: Ad slot ${nameOf(slot)} is built while ads are off (site.config.ts ads: false)`);
    const banners = all.filter((n) => Object.hasOwn(n.attrs, "data-consent-banner")).length;
    if (banners > 0) errors.push(`${pagePath}: ${banners} consent banner(s) [data-consent-banner] built while ads are off`);
  }
  if (!donations) {
    const links = all.filter((n) => Object.hasOwn(n.attrs, "data-footer-donation")).length;
    if (links > 0) errors.push(`${pagePath}: ${links} donation link(s) [data-footer-donation] built while donations are off (site.config.ts donations: false)`);
  }
  if (!ads) return errors;
  /** @type {readonly string[]} */
  const known = AD_SLOT_POSITIONS;
  /** @type {Map<string, number>} */
  const counts = new Map();
  for (const slot of slots) counts.set(slot.attrs["data-ad-slot"] ?? "", (counts.get(slot.attrs["data-ad-slot"] ?? "") ?? 0) + 1);
  for (const [name, n] of counts) {
    if (n > 1) errors.push(`${pagePath}: Ad slot ${JSON.stringify(name)} appears ${n} times; each named position is used at most once per page`);
  }
  for (const slot of slots) {
    const at = `${pagePath}: Ad slot ${nameOf(slot)}`;
    if (slot.tag !== "aside") errors.push(`${at} is a <${slot.tag}>, expected an <aside>`);
    if (!known.includes(slot.attrs["data-ad-slot"] ?? "")) errors.push(`${at} is not a named position (${AD_SLOT_POSITIONS.join(", ")}; src/lib/ad-slots.ts)`);
    if (!(slot.attrs["aria-label"] ?? "").trim()) errors.push(`${at} has no aria-label (its localized name)`);
    const captions = [...descendants(slot)].filter((n) => matchesSimple(n, ".ad-slot__caption"));
    if (captions.length !== 1 || !textOf(captions[0])) errors.push(`${at} needs one visible caption (.ad-slot__caption)`);
    const ancestors = [];
    for (let p = slot.parent; p; p = p.parent) ancestors.push(p);
    if (!ancestors.some((p) => p.tag === "main")) errors.push(`${at} is not inside <main>`);
    for (const selector of AD_FORBIDDEN_ANCESTORS) {
      if (ancestors.some((p) => matchesSimple(p, selector))) errors.push(`${at} sits inside ${selector}`);
    }
    const siblings = slot.parent?.children ?? [];
    const next = siblings[siblings.indexOf(slot) + 1];
    if (next && Object.hasOwn(next.attrs, "data-disclaimer")) errors.push(`${at} is directly before the Disclaimer`);
    if ([slot, ...descendants(slot)].some((n) => Object.hasOwn(n.attrs, "autoplay"))) errors.push(`${at} contains an autoplay element`);
  }
  return errors;
}

/**
 * The consent gate problems of one built page (Story 8.4, D7); empty when it passes. The options
 * default to the effective siteConfig, so the e2e fixture build's PUBLIC_LL_FIXTURE_ADS counts.
 * @param {string} html
 * @param {string} pagePath
 * @param {{ ads?: boolean, analytics?: string, origin?: string, umamiOrigin?: string }} [options]
 * @returns {string[]}
 */
export function consentGateErrors(
  html,
  pagePath,
  { ads = siteConfig.ads, analytics = siteConfig.analytics, origin = siteConfig.siteUrl, umamiOrigin = siteConfig.umami.origin } = {},
) {
  const errors = [];
  /** @type {string[]} */
  const scriptOrigins = [];
  for (const script of scriptElements(html)) {
    if (!Object.hasOwn(script.attrs, "src")) continue;
    const src = decodeEntities(script.attrs.src).trim();
    try {
      scriptOrigins.push(new URL(src, `${origin}${pagePath}`).origin);
    } catch {
      errors.push(`${pagePath}: <script src=${JSON.stringify(src)}> is not a URL`);
    }
  }
  const site = new URL(origin).origin;
  const allowed = analytics === "umami" ? [site, umamiOrigin] : [site];
  for (const o of scriptOrigins) {
    if (!allowed.includes(o)) {
      errors.push(
        `${pagePath}: a <script src> loads from ${o}; only ${allowed.join(" and ")} may serve scripts in the HTML (ad and consent scripts load only after consent, src/lib/consent/gate.ts)`,
      );
    }
  }
  if (!ads) return errors;
  const all = [...descendants(parseHtml(html))];
  const banners = all.filter((n) => Object.hasOwn(n.attrs, "data-consent-banner"));
  if (banners.length !== 1) {
    errors.push(`${pagePath}: ${banners.length} consent banner(s) [data-consent-banner]; with ads on each page has exactly one`);
  } else {
    if (!Object.hasOwn(banners[0].attrs, "hidden")) errors.push(`${pagePath}: the consent banner must be server-rendered hidden (a consent adapter shows it)`);
    const inside = [...descendants(banners[0])];
    for (const attr of ["data-consent-accept", "data-consent-reject"]) {
      const buttons = inside.filter((n) => Object.hasOwn(n.attrs, attr));
      if (buttons.length !== 1 || buttons[0].tag !== "button") errors.push(`${pagePath}: the consent banner needs one <button ${attr}>`);
    }
  }
  return errors;
}

/**
 * Launch warnings for a built site (Story 3.1): the site.config.ts contact fields still holding a
 * placeholder, and every trust page with no built page for an enabled locale. Never a failure here;
 * `npm run check:launch` fails on them.
 * @param {(distFile: string) => boolean} exists
 * @param {{ enabled?: readonly string[], contact?: import("../src/lib/contact.ts").Contact }} [options]
 * @returns {string[]}
 */
export function launchWarnings(exists, { enabled = siteConfig.locales.enabled, contact = siteContact() } = {}) {
  const warnings = contactPlaceholderFields(contact).map((f) => `site.config.ts ${f} is a placeholder`);
  for (const id of TRUST_PAGE_IDS) {
    for (const lang of enabled) {
      if (!exists(`${lang}/${id}/index.html`)) warnings.push(`trust page "${id}" is not published for ${lang} (no ${lang}/${id}/ page)`);
    }
  }
  return warnings;
}

/**
 * Every string `source` value in the JSON files under `dataDir` (recursive), each with the
 * data-dir-relative files it appears in, and the files that are not readable JSON (their sources
 * cannot be checked, so they are an error). A missing directory has neither.
 * @param {string} dataDir
 * @returns {{ values: Map<string, string[]>, unreadable: string[] }}
 */
export function dataSourceValues(dataDir) {
  /** @type {Map<string, string[]>} */
  const found = new Map();
  /** @type {string[]} */
  const unreadable = [];
  if (!existsSync(dataDir)) return { values: found, unreadable };
  /** @param {unknown} value @param {string} file */
  const visit = (value, file) => {
    if (Array.isArray(value)) {
      for (const v of value) visit(v, file);
    } else if (value !== null && typeof value === "object") {
      for (const [key, v] of Object.entries(value)) {
        if (key === "source" && typeof v === "string") {
          const files = found.get(v) ?? [];
          if (!files.includes(file)) found.set(v, [...files, file]);
        } else {
          visit(v, file);
        }
      }
    }
  };
  for (const file of filesWith(dataDir, ".json")) {
    let json;
    try {
      json = JSON.parse(readFileSync(join(dataDir, ...file.split("/")), "utf8"));
    } catch {
      unreadable.push(file);
      continue;
    }
    visit(json, file);
  }
  return { values: found, unreadable };
}

/**
 * The `source` values in the data that are not registry ids, one message per value naming its files.
 * @param {Map<string, string[]>} found from dataSourceValues()
 * @param {readonly string[]} [ids] the registry ids (src/lib/sources.ts)
 * @returns {string[]}
 */
export function unknownSourceErrors(found, ids = SOURCE_IDS) {
  return [...found]
    .filter(([value]) => !ids.includes(value))
    .map(([value, files]) => `unknown Data Source ${JSON.stringify(value)} in ${files.join(", ")}: not in src/lib/sources.ts`);
}

/**
 * The problems of one built Sources & Method page: no #data-sources section, or no
 * [data-source-card] for one of `required` (the registry ids plus the data's `source` values).
 * @param {string} html
 * @param {Iterable<string>} required
 * @returns {string[]}
 */
export function sourcesPageErrors(html, required) {
  const all = [...descendants(parseHtml(html))];
  const errors = [];
  if (!all.some((n) => n.attrs.id === "data-sources")) errors.push("the Sources & Method page has no #data-sources section");
  const cards = new Set(all.filter((n) => Object.hasOwn(n.attrs, "data-source-card")).map((n) => n.attrs["data-source-card"]));
  for (const id of new Set(required)) {
    if (!cards.has(id)) errors.push(`the Sources & Method page has no [data-source-card="${id}"] Card`);
  }
  return errors;
}

/**
 * The registry codes the #calculations tables must show: pegged Launch Currencies, and every Launch
 * Currency with its own published rate (the Lira Basket has no ECB backup row).
 */
export const CALCULATION_ROWS = {
  pegged: quotedCurrencies().filter((c) => c.peg !== null).map((c) => c.code),
  launch: quotedCurrencies().map((c) => c.code),
};

/**
 * Story 5.1: the Currency pages a build must hold. For every enabled language that has any Currency
 * page among `files` (dist-relative HTML paths), `{lang}/currency/{code-lowercase}/index.html` must
 * exist for every Launch Currency, the Lira Basket included (the slug is the registry code in lower
 * case, as `currencyPath` in src/lib/routes.ts builds it). Returns the missing files.
 * @param {readonly string[]} files
 * @param {readonly string[]} enabled
 * @param {readonly string[]} [codes]
 * @returns {string[]}
 */
export function missingCurrencyPages(files, enabled, codes = launchCurrencies().map((c) => c.code)) {
  const built = new Set(files);
  return enabled
    .filter((lang) => files.some((f) => f.startsWith(`${lang}/currency/`)))
    .flatMap((lang) => codes.map((code) => `${lang}/currency/${code.toLowerCase()}/index.html`))
    .filter((f) => !built.has(f));
}

/**
 * The problems of one built Sources & Method page's "How the numbers are calculated" section: no
 * #calculations, or a missing [data-peg-row] / [data-ecb-row] for a registry code.
 * @param {string} html
 * @param {{ pegged: readonly string[], launch: readonly string[] }} [rows]
 * @returns {string[]}
 */
export function calculationsErrors(html, rows = CALCULATION_ROWS) {
  const all = [...descendants(parseHtml(html))];
  const errors = [];
  if (!all.some((n) => n.attrs.id === "calculations")) errors.push("the Sources & Method page has no #calculations section");
  const attrValues = (name) => new Set(all.filter((n) => Object.hasOwn(n.attrs, name)).map((n) => n.attrs[name]));
  const pegs = attrValues("data-peg-row");
  const ecb = attrValues("data-ecb-row");
  for (const code of rows.pegged) if (!pegs.has(code)) errors.push(`the Sources & Method page has no [data-peg-row="${code}"] peg-table row`);
  for (const code of rows.launch) if (!ecb.has(code)) errors.push(`the Sources & Method page has no [data-ecb-row="${code}"] ECB-table row`);
  return errors;
}

/** The Sources & Method h2 sections, in their fixed order (Story 3.6 D2). */
export const SOURCES_SECTION_ORDER = ["data-sources", "calculations", "editorial-rules", "corrections"];

/** The sections that render only with their reviewed prose (Story 3.6). */
const POLICY_SECTIONS = ["editorial-rules", "corrections"];

/**
 * The problems of one built Sources & Method page's "Editorial rules" and "Corrections" sections
 * (Story 3.6): each is optional, but when present it must hold a `.fixed-text` block with content
 * (at least one element: the rendered Markdown), and the sections present must follow
 * SOURCES_SECTION_ORDER.
 * @param {string} html
 * @returns {string[]}
 */
export function policySectionErrors(html) {
  const all = [...descendants(parseHtml(html))];
  const errors = [];
  for (const id of POLICY_SECTIONS) {
    const section = all.find((n) => n.tag === "section" && n.attrs.id === id);
    if (!section) continue;
    const prose = [...descendants(section)].filter((n) => (n.attrs.class ?? "").split(/\s+/).includes("fixed-text"));
    if (!prose.some((n) => n.children.length > 0)) errors.push(`the Sources & Method #${id} section has no .fixed-text prose`);
  }
  const found = all.map((n) => n.attrs.id).filter((id) => SOURCES_SECTION_ORDER.includes(id));
  const expected = SOURCES_SECTION_ORDER.filter((id) => found.includes(id));
  if (found.join(" ") !== expected.join(" ")) {
    errors.push(`the Sources & Method sections are in the order ${found.map((id) => `#${id}`).join(", ")}; expected ${expected.map((id) => `#${id}`).join(", ")}`);
  }
  return errors;
}

/**
 * Whether a dist-relative file must carry the "Report an error" link (Story 3.7): Home, a Currency
 * page, an Event Summary page or a Learn Article page (Story 6.1) of an enabled language (not the
 * Events list).
 * @param {string} file
 * @param {readonly string[]} [enabled]
 */
export function needsReportError(file, enabled = siteConfig.locales.enabled) {
  const m = /^([^/]+)\/(?:index\.html|currency\/[^/]+\/index\.html|events\/[^/]+\/index\.html|learn\/[^/]+\/index\.html)$/.exec(file);
  return m !== null && enabled.includes(m[1]);
}

/**
 * The "Report an error" problems of one built page (Story 3.7): it needs exactly one
 * a[data-report-error], inside <main> and not inside a <footer>, whose href is `mailto` (the
 * configured contact address, `mailtoHref(siteContact().email)`) followed by a non-empty `subject` and a
 * `body` parameter that, percent-decoded, names `pageUrl` (the page's own absolute address) as a
 * whole address.
 * @param {string} html
 * @param {string} pageUrl
 * @param {string} [mailto] the expected `mailto:{address}` part
 * @returns {string[]}
 */
export function reportErrorErrors(html, pageUrl, mailto = mailtoHref(siteContact().email)) {
  const links = [...descendants(parseHtml(html))].filter((n) => n.tag === "a" && Object.hasOwn(n.attrs, "data-report-error"));
  if (links.length !== 1) return [`expected exactly one "Report an error" link a[data-report-error], found ${links.length}`];
  const [link] = links;
  const errors = [];
  /** @type {string[]} */
  const ancestors = [];
  for (let n = link.parent; n !== null; n = n.parent) ancestors.push(n.tag);
  if (!ancestors.includes("main")) errors.push("the \"Report an error\" link is not inside <main>");
  if (ancestors.includes("footer")) errors.push("the \"Report an error\" link is inside a <footer>");
  const href = decodeEntities(link.attrs.href ?? "").trim();
  if (!href.startsWith("mailto:")) return [...errors, `the "Report an error" link ${JSON.stringify(href)} is not a mailto: link`];
  const q = href.indexOf("?");
  const recipient = q === -1 ? href : href.slice(0, q);
  if (recipient !== mailto) errors.push(`the "Report an error" link is addressed to ${JSON.stringify(recipient)}, expected ${JSON.stringify(mailto)}`);
  const query = q === -1 ? "" : href.slice(q + 1);
  const subject = query.split("&").find((part) => part.startsWith("subject="));
  if (subject === undefined || subject === "subject=") errors.push('the "Report an error" link has no subject');
  const raw = query.split("&").find((part) => part.startsWith("body="));
  let body = null;
  try {
    body = raw === undefined ? null : decodeURIComponent(raw.slice("body=".length));
  } catch {
    body = null;
  }
  // The page's own address as a whole token: `/en/` must not pass on a body naming `/en/currency/usd/`.
  // Trailing sentence punctuation ("Sayfa: {url}.") is not part of the address.
  const urls = (body?.match(/https?:\/\/\S+/g) ?? []).map((u) => u.replace(/[.,;:!?)]+$/, ""));
  if (body === null || !urls.includes(pageUrl)) {
    errors.push(`the "Report an error" link's body does not name the page's own address ${pageUrl}`);
  }
  return errors;
}

/** Decodes the few HTML entities Astro writes inside attribute values and titles. */
export function decodeEntities(text) {
  return text
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Which attribute of which element holds an address the link check follows. */
const LINK_ATTRS = { a: "href", link: "href", script: "src", img: "src" };

/**
 * The internal addresses in one built page (`a[href]`, `link[href]`, `script[src]`, `img[src]`),
 * each as the root-relative path it points to (fragment and query stripped, percent-decoded), with
 * the attribute value as written. External, `mailto:`-style and fragment-only addresses are skipped.
 * @param {string} html
 * @param {string} pagePath the page's own root-relative URL path, e.g. `/en/` or `/404.html`
 * @param {string} origin the site's public origin (siteConfig.siteUrl)
 * @returns {{ href: string, path: string }[]}
 */
export function internalLinks(html, pagePath, origin) {
  const base = new URL(pagePath, origin);
  const links = [];
  for (const node of descendants(parseHtml(html))) {
    const attr = LINK_ATTRS[/** @type {keyof typeof LINK_ATTRS} */ (node.tag)];
    if (!attr || !Object.hasOwn(node.attrs, attr)) continue;
    const href = decodeEntities(node.attrs[attr]).trim();
    if (href === "" || href.startsWith("#") || href.startsWith("?")) continue;
    let url;
    try {
      url = new URL(href, base);
    } catch {
      links.push({ href, path: href });
      continue;
    }
    if (url.origin !== base.origin) continue;
    let path = url.pathname;
    try {
      path = decodeURIComponent(path);
    } catch {
      // Keep the raw path; it will not match a file and is reported.
    }
    links.push({ href, path });
  }
  return links;
}

/** The dist-relative file a root-relative path maps to (`/x/` → `x/index.html`), "/" separators. */
export function distFileFor(path) {
  const clean = posix.normalize(path).replace(/^\/+/, "");
  return clean === "" || clean.endsWith("/") ? `${clean}index.html` : clean;
}

/**
 * The broken internal addresses in one built page: those whose file `exists` rejects.
 * @param {string} html
 * @param {string} pagePath
 * @param {(distFile: string) => boolean} exists
 * @param {string} origin
 * @returns {string[]}
 */
export function brokenLinkErrors(html, pagePath, exists, origin) {
  const errors = [];
  const seen = new Set();
  for (const { href, path } of internalLinks(html, pagePath, origin)) {
    if (seen.has(href)) continue;
    seen.add(href);
    const file = distFileFor(path);
    if (!exists(file)) errors.push(`broken internal link ${JSON.stringify(href)} (no ${file} in dist)`);
  }
  return errors;
}

/**
 * Problems with the page's top-level heading: empty when it has exactly one `<h1>`.
 * @param {string} html
 * @returns {string[]}
 */
export function h1Errors(html) {
  const count = [...descendants(parseHtml(html))].filter((n) => n.tag === "h1").length;
  return count === 1 ? [] : [`expected exactly one <h1>, found ${count}`];
}

/**
 * The text of the page's `<title>` (entities decoded, whitespace collapsed), or `null`.
 * @param {string} html
 * @returns {string | null}
 */
export function titleOf(html) {
  const m = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(html.replace(/<!--[\s\S]*?-->/g, ""));
  return m ? decodeEntities(m[1]).replace(/\s+/g, " ").trim() : null;
}

/**
 * Per-file title problems across all pages: a missing or empty `<title>`, or one another page shares.
 * A fallback page (Story 2.6: its canonical is another page, the language its content is shown in)
 * repeats that page's title by design: a page whose canonical is another built page with exactly
 * the same title is left out of the uniqueness check. It still needs a title.
 * @param {{ file: string, html: string }[]} pages
 * @param {string} [origin]
 * @returns {Map<string, string[]>}
 */
export function titleErrors(pages, origin = siteConfig.siteUrl) {
  /** @type {Map<string, string[]>} */
  const byTitle = new Map();
  /** @type {Map<string, string[]>} */
  const errors = new Map();
  const add = (file, message) => errors.set(file, [...(errors.get(file) ?? []), message]);
  const urlOf = (file) => new URL(pagePathFor(file), origin).href;
  /** @type {Map<string, string | null>} */
  const titleByUrl = new Map(pages.map(({ file, html }) => [urlOf(file), titleOf(html)]));
  for (const { file, html } of pages) {
    const title = titleOf(html);
    if (!title) {
      add(file, "no <title>");
      continue;
    }
    const canonical = canonicalOf(html);
    if (canonical !== null && canonical !== urlOf(file) && titleByUrl.get(canonical) === title) continue;
    byTitle.set(title, [...(byTitle.get(title) ?? []), file]);
  }
  for (const [title, files] of byTitle) {
    if (files.length < 2) continue;
    for (const file of files) {
      add(file, `duplicate <title> ${JSON.stringify(title)} (also ${files.filter((f) => f !== file).join(", ")})`);
    }
  }
  return errors;
}

/** The `href` of the page's `<link rel="canonical">`, or `null`. */
export function canonicalOf(html) {
  for (const node of descendants(parseHtml(html))) {
    if (node.tag === "link" && (node.attrs.rel ?? "").toLowerCase().split(/\s+/).includes("canonical")) {
      return decodeEntities(node.attrs.href ?? "");
    }
  }
  return null;
}

/** True when the page has `<meta name="robots">` whose content includes `noindex`. */
export function isNoindex(html) {
  return [...descendants(parseHtml(html))].some(
    (n) => n.tag === "meta" && (n.attrs.name ?? "").toLowerCase() === "robots" && /\bnoindex\b/i.test(n.attrs.content ?? ""),
  );
}

/** True for a not-found page's file: exactly `404.html` or a top-level `{lang}/404.html`. */
export const isNotFoundFile = (file) => /^(?:[^/]+\/)?404\.html$/.test(file);

/** True for a localized not-found page built in the wrong place: a top-level `{lang}/404/index.html`. */
export const isMisplacedNotFound = (file) => /^[^/]+\/404\/index\.html$/.test(file);

/** The page URL path of a dist-relative `.html` file (`x/index.html` → `/x/`, `404.html` → `/404.html`). */
export function pagePathFor(file) {
  return `/${file.replace(/(^|\/)index\.html$/, "$1")}`;
}

/** The `<loc>` values in a sitemap or sitemap index. */
export function sitemapLocs(xml) {
  return [...xml.matchAll(/<loc>\s*([^<]*?)\s*<\/loc>/g)].map((m) => decodeEntities(m[1]));
}

/**
 * Sitemap problems: a `<loc>` that is a not-found page, noindex, not its own canonical, outside
 * `/{enabled}/` or not built; and every indexable page under `/{enabled}/` (not a not-found page,
 * not noindex, its own canonical) that the sitemap leaves out. Keyed by the file to blame.
 * @param {{ file: string, html: string }[]} pages dist-relative files with "/" separators
 * @param {string[]} locs every page `<loc>` across the sitemap files
 * @param {string} origin
 * @param {readonly string[]} enabled
 * @returns {Map<string, string[]>}
 */
export function sitemapErrors(pages, locs, origin, enabled, sitemapFile = "sitemap") {
  /** @type {Map<string, string[]>} */
  const errors = new Map();
  const add = (file, message) => errors.set(file, [...(errors.get(file) ?? []), message]);
  const inEnabled = (path) => enabled.some((code) => path.startsWith(`/${code}/`));
  const byUrl = new Map(pages.map((p) => [new URL(pagePathFor(p.file), origin).href, p]));
  const listed = new Set();

  for (const loc of locs) {
    listed.add(loc);
    let url;
    try {
      url = new URL(loc);
    } catch {
      add(sitemapFile, `<loc> ${JSON.stringify(loc)} is not a URL`);
      continue;
    }
    if (url.origin !== new URL(origin).origin || !inEnabled(url.pathname)) {
      add(sitemapFile, `<loc> ${loc} is outside an enabled /{lang}/ directory`);
      continue;
    }
    const page = byUrl.get(url.href);
    if (!page) {
      add(sitemapFile, `<loc> ${loc} has no built page`);
      continue;
    }
    if (isNotFoundFile(page.file)) add(sitemapFile, `<loc> ${loc} is a not-found page`);
    else if (isNoindex(page.html)) add(sitemapFile, `<loc> ${loc} is noindex`);
    else if (canonicalOf(page.html) !== url.href) add(sitemapFile, `<loc> ${loc} is not its own canonical`);
  }

  for (const [url, page] of byUrl) {
    if (!inEnabled(new URL(url).pathname) || isNotFoundFile(page.file) || isNoindex(page.html)) continue;
    if (canonicalOf(page.html) !== url) continue;
    if (!listed.has(url)) add(page.file, `indexable page ${url} is missing from the sitemap`);
  }
  return errors;
}

/**
 * The SEO head of one page (Story 8.5): description, og:title/description/url, canonical, robots
 * noindex and the hreflang alternates (`[hreflang, href]` pairs, in order), entities decoded.
 * `null` for a missing tag; a missing attribute is "". `counts` gives how many of each single tag
 * (meta description, og:title, og:description, og:url, canonical link) the page has.
 * @param {string} html
 */
export function seoHeadOf(html) {
  /** @type {{ description: string | null, ogTitle: string | null, ogDescription: string | null, ogUrl: string | null, alternates: [string, string][], counts: Record<string, number> }} */
  const head = { description: null, ogTitle: null, ogDescription: null, ogUrl: null, alternates: [], counts: {} };
  const og = { "og:title": "ogTitle", "og:description": "ogDescription", "og:url": "ogUrl" };
  const count = (tag) => (head.counts[tag] = (head.counts[tag] ?? 0) + 1);
  for (const node of descendants(parseHtml(html))) {
    const content = decodeEntities(node.attrs.content ?? "").trim();
    const property = (node.attrs.property ?? "").trim().toLowerCase();
    if (node.tag === "meta" && (node.attrs.name ?? "").toLowerCase() === "description") {
      count("meta description");
      head.description ??= content;
    } else if (node.tag === "meta" && Object.hasOwn(og, property)) {
      count(property);
      head[og[property]] ??= content;
    } else if (node.tag === "link" && (node.attrs.rel ?? "").toLowerCase().split(/\s+/).includes("canonical")) count("canonical link");
    else if (node.tag === "link" && Object.hasOwn(node.attrs, "hreflang") && (node.attrs.rel ?? "").toLowerCase().split(/\s+/).includes("alternate")) {
      head.alternates.push([(node.attrs.hreflang ?? "").trim().toLowerCase(), decodeEntities(node.attrs.href ?? "").trim()]);
    }
  }
  return head;
}

/** The locale segment of a page path (`/tr/x/` → "tr"), when it is one the site knows; else `null`. */
function pathLocaleOf(pagePath) {
  const segment = pagePath.split("/")[1] ?? "";
  return /** @type {readonly string[]} */ (LOCALE_CODES).includes(segment) ? segment : null;
}

/**
 * SEO head problems across all pages (Story 8.5), keyed by file:
 * - every page: `<html lang>` equals its `/{lang}/` path segment (when it has one), and at most one
 *   meta description, og:title, og:description, og:url and canonical link;
 * - a noindex page (the not-found pages included): no canonical, hreflang or og:url, and nothing else;
 * - every indexable page: a non-empty meta description, og:title (equal to `<title>`) and
 *   og:description; an absolute canonical on `origin`; og:url equal to the canonical;
 * - a fallback page (its canonical is another page): no hreflang, and its canonical is a built,
 *   indexable page that is its own canonical;
 * - any other page: canonical is itself; each hreflang is `x-default` or an enabled locale, none
 *   repeats, each code points at a `/{code}/` address, the page's own path locale is listed
 *   (pointing at itself), `x-default` is `{origin}/`, and each target is a built, indexable,
 *   self-canonical page that lists this page back under this page's path locale (`x-default` for `/`).
 * - the x-default target `{origin}/` is a built, indexable, self-canonical page (reported once).
 * The root `/` has no path locale, so it is not required to list itself.
 * @param {{ file: string, html: string }[]} pages
 * @param {string} origin
 * @param {readonly string[]} enabled
 * @returns {Map<string, string[]>}
 */
export function seoHeadErrors(pages, origin, enabled) {
  /** @type {Map<string, string[]>} */
  const errors = new Map();
  const add = (file, message) => errors.set(file, [...(errors.get(file) ?? []), message]);
  const base = new URL(origin).origin;
  const root = `${base}/`;
  const urlOf = (file) => new URL(pagePathFor(file), base).href;
  const notSelf = (target) => (target.canonical === null ? "it has none" : `a fallback page: its canonical is ${target.canonical}`);
  const info = new Map(
    pages.map(({ file, html }) => [
      urlOf(file),
      { file, html, canonical: canonicalOf(html), noindex: isNoindex(html), head: seoHeadOf(html) },
    ]),
  );

  let usesXDefault = false;
  for (const [url, page] of info) {
    const { file, html, canonical, noindex, head } = page;
    const pagePath = pagePathFor(file);
    const at = `${pagePath}:`;
    const pathLang = pathLocaleOf(pagePath);
    for (const [tag, n] of Object.entries(head.counts)) if (n > 1) add(file, `${at} ${n} ${tag} tags; expected one`);
    const lang = htmlLang(html);
    if (pathLang !== null && lang !== pathLang) add(file, `${at} <html lang="${lang}"> differs from its /${pathLang}/ address`);

    if (noindex) {
      if (canonical !== null) add(file, `${at} a noindex page has a canonical link (${canonical})`);
      if (head.alternates.length > 0) add(file, `${at} a noindex page has hreflang links`);
      if (head.ogUrl !== null) add(file, `${at} a noindex page has og:url`);
      continue;
    }

    if (!head.description) add(file, `${at} missing or empty meta description`);
    const title = titleOf(html);
    if (!head.ogTitle) add(file, `${at} missing or empty og:title`);
    // titleOf collapses whitespace (a Russian title has a no-break space before %), so og:title is too.
    else if (title !== null && head.ogTitle.replace(/\s+/g, " ").trim() !== title) add(file, `${at} og:title ${JSON.stringify(head.ogTitle)} differs from <title> ${JSON.stringify(title)}`);
    if (!head.ogDescription) add(file, `${at} missing or empty og:description`);

    let canonicalUrl = null;
    if (!canonical) add(file, `${at} an indexable page has no canonical link`);
    else {
      try {
        canonicalUrl = new URL(canonical);
      } catch {
        add(file, `${at} canonical ${JSON.stringify(canonical)} is not an absolute URL`);
      }
      if (canonicalUrl && canonicalUrl.origin !== base) {
        add(file, `${at} canonical ${canonical} is not on ${base}`);
        canonicalUrl = null;
      }
    }
    if (!head.ogUrl) add(file, `${at} missing or empty og:url`);
    else if (canonical && head.ogUrl !== canonical) add(file, `${at} og:url ${head.ogUrl} differs from the canonical ${canonical}`);
    if (!canonicalUrl) continue;

    if (canonicalUrl.href !== url) {
      // A fallback page (Story 2.6): its canonical is the page in the language actually shown.
      if (head.alternates.length > 0) add(file, `${at} a fallback page (canonical ${canonical}) has hreflang links`);
      const target = info.get(canonicalUrl.href);
      if (!target) add(file, `${at} canonical ${canonical} has no built page`);
      else if (target.noindex) add(file, `${at} canonical ${canonical} is noindex`);
      else if (target.canonical !== canonicalUrl.href) add(file, `${at} canonical ${canonical} is not its own canonical (${notSelf(target)})`);
      continue;
    }

    if (head.alternates.length === 0) {
      if (pathLang !== null) add(file, `${at} no hreflang links (needs one for "${pathLang}" and x-default)`);
      continue;
    }
    const seen = new Set();
    // The code this page is listed under by its alternates: its path locale, or x-default for the root.
    const backCode = pathLang ?? (url === root ? "x-default" : null);
    for (const [code, href] of head.alternates) {
      if (seen.has(code)) add(file, `${at} duplicate hreflang "${code}"`);
      seen.add(code);
      if (code === "x-default") {
        if (href !== root) add(file, `${at} hreflang x-default is ${href}, not ${root}`);
        else usesXDefault = true;
        continue;
      }
      if (!enabled.includes(code)) add(file, `${at} hreflang "${code}" is not an enabled locale`);
      let hrefLang = null;
      try {
        hrefLang = pathLocaleOf(new URL(href).pathname);
      } catch {
        // Not a URL: reported below as a target with no built page.
      }
      if (hrefLang !== code) add(file, `${at} hreflang "${code}" points at ${href}, which is not a /${code}/ address`);
      if (href === url) continue;
      const target = info.get(href);
      if (!target) add(file, `${at} hreflang "${code}" target ${href} has no built page`);
      else if (target.noindex) add(file, `${at} hreflang "${code}" target ${href} is noindex`);
      else if (target.canonical !== href) add(file, `${at} hreflang "${code}" target ${href} is not its own canonical (${notSelf(target)})`);
      else if (!target.head.alternates.some(([backAs, back]) => back === url && backAs === backCode)) {
        add(file, `${at} hreflang "${code}" target ${href} does not list ${url} back as "${backCode}"`);
      }
    }
    if (!seen.has("x-default")) add(file, `${at} no hreflang x-default (${root})`);
    if (pathLang !== null) {
      const own = head.alternates.find(([code]) => code === pathLang);
      if (!own) add(file, `${at} no hreflang entry for its own locale "${pathLang}"`);
      else if (own[1] !== url) add(file, `${at} hreflang "${pathLang}" is ${own[1]}, not the page itself`);
    }
  }
  // The x-default target, once for the whole build: the root must be a built, indexable, self-canonical page.
  if (usesXDefault) {
    const target = info.get(root);
    const problem = !target ? "has no built page" : target.noindex ? "is noindex" : target.canonical !== root ? `is not its own canonical (${notSelf(target)})` : null;
    if (problem) add(target?.file ?? "index.html", `/: the hreflang x-default target ${root} ${problem}`);
  }
  return errors;
}

/**
 * robots.txt problems (Story 8.5): it must have `User-agent: *`, `Allow: /` and
 * `Sitemap: {origin}/sitemap-index.xml`, and never `Disallow: /` or `Disallow: /*`.
 * @param {string} text
 * @param {string} origin
 * @returns {string[]}
 */
export function robotsErrors(text, origin) {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/#.*$/, "").trim());
  const has = (field, value) => lines.some((l) => {
    const m = /^([^:]+):\s*(.*)$/.exec(l);
    return m !== null && m[1].trim().toLowerCase() === field && m[2].trim() === value;
  });
  const sitemap = `${new URL(origin).origin}/sitemap-index.xml`;
  const errors = [];
  if (!has("user-agent", "*")) errors.push("robots.txt: missing \"User-agent: *\"");
  if (!has("allow", "/")) errors.push("robots.txt: missing \"Allow: /\"");
  if (!has("sitemap", sitemap)) errors.push(`robots.txt: missing "Sitemap: ${sitemap}"`);
  for (const value of ["/", "/*"]) if (has("disallow", value)) errors.push(`robots.txt: has "Disallow: ${value}"`);
  return errors;
}

/** Initial JS per page, gzip (NFR-P2). */
export const JS_BUDGET_BYTES = 50 * 1024;
/** Inline data per page, gzip (NFR-P2). */
export const INLINE_DATA_BUDGET_BYTES = 20 * 1024;

/** The gzip size of `content` (a string or bytes) in bytes. */
export function gzipSize(content) {
  return gzipSync(content).length;
}

/** Every `<script>` element in `html` (comments skipped), as its attributes and raw body. */
function scriptElements(html) {
  const src = html.replace(/<!--[\s\S]*?-->/g, "");
  return [...src.matchAll(/<script\b((?:\s+[^\s"'>/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/?>([\s\S]*?)<\/script\s*>/gi)].map(
    (m) => ({ attrs: parseAttrs(m[1]), body: m[2] }),
  );
}

/** The `src` of every `<script type="module" src>` in `html`, entities decoded. */
export function moduleScriptSrcs(html) {
  return scriptElements(html)
    .filter((s) => (s.attrs.type ?? "").trim().toLowerCase() === "module" && Object.hasOwn(s.attrs, "src"))
    .map((s) => decodeEntities(s.attrs.src).trim());
}

/** The bodies of every inline `<script type="application/json">` (or `application/…+json`) in `html`. */
export function inlineJsonBodies(html) {
  return scriptElements(html)
    .filter((s) => /^application\/([\w.-]+\+)?json$/i.test((s.attrs.type ?? "").trim()) && !Object.hasOwn(s.attrs, "src"))
    .map((s) => s.body);
}

/**
 * The specifiers a JS module imports statically (`import … from "x"`, `import "x"`,
 * `export … from "x"`), in order; dynamic `import("x")` is not counted (it is not initial JS).
 * @param {string} js
 * @returns {string[]}
 */
export function staticImports(js) {
  return [...js.matchAll(/(?<![\w$.])(?:import|export)\s*(?:[^"'`();]*?\bfrom\s*)?(["'])([^"'\n]+)\1/g)].map((m) => m[2]);
}

/**
 * The initial JS of one page: its module scripts plus every `/_astro/` module they import
 * statically, transitively, each counted once. `readAsset` returns a dist-relative file's bytes, or
 * `null` when it does not exist (the link check reports that).
 * @param {string} html
 * @param {string} pagePath
 * @param {(distFile: string) => string | Buffer | null} readAsset
 * @param {string} [origin]
 * @param {(distFile: string) => number} [sizeOf] gzip size of a dist file (for caching across pages)
 * @returns {{ bytes: number, files: string[] }}
 */
export function initialJs(html, pagePath, readAsset, origin = siteConfig.siteUrl, sizeOf) {
  const base = new URL(pagePath, origin);
  const seen = new Set();
  const files = [];
  let bytes = 0;
  /** @param {string} spec @param {URL} from @param {boolean} entry */
  const visit = (spec, from, entry) => {
    let url;
    try {
      url = new URL(spec, from);
    } catch {
      return;
    }
    if (url.origin !== base.origin) return;
    if (!entry && !url.pathname.startsWith("/_astro/")) return;
    const file = distFileFor(url.pathname);
    if (seen.has(file)) return;
    seen.add(file);
    const content = readAsset(file);
    if (content === null) return;
    files.push(file);
    bytes += sizeOf ? sizeOf(file) : gzipSize(content);
    for (const next of staticImports(String(content))) visit(next, url, false);
  };
  for (const src of moduleScriptSrcs(html)) visit(src, base, true);
  return { bytes, files };
}

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

/**
 * Budget problems of one page: initial JS over `jsBudget`, inline JSON over `dataBudget` (gzip).
 * @param {string} html
 * @param {string} pagePath
 * @param {(distFile: string) => string | Buffer | null} readAsset
 * @param {{ origin?: string, jsBudget?: number, dataBudget?: number, sizeOf?: (distFile: string) => number }} [options]
 * @returns {string[]}
 */
export function budgetErrors(html, pagePath, readAsset, options = {}) {
  const { origin = siteConfig.siteUrl, jsBudget = JS_BUDGET_BYTES, dataBudget = INLINE_DATA_BUDGET_BYTES, sizeOf } = options;
  const errors = [];
  const js = initialJs(html, pagePath, readAsset, origin, sizeOf);
  if (js.bytes > jsBudget) {
    errors.push(`initial JS is ${kb(js.bytes)} gzip, over the ${kb(jsBudget)} budget (${js.files.join(", ")})`);
  }
  const data = inlineJsonBodies(html).reduce((sum, body) => sum + gzipSize(body), 0);
  if (data > dataBudget) errors.push(`inline data is ${kb(data)} gzip, over the ${kb(dataBudget)} budget`);
  return errors;
}

/**
 * The `<html lang>` of a built page, lowercased ("" when missing).
 * @param {string} html
 * @returns {string}
 */
export function htmlLang(html) {
  for (const node of descendants(parseHtml(html))) if (node.tag === "html") return (node.attrs.lang ?? "").trim().toLowerCase();
  return "";
}

/**
 * The Arabic font problems in one built page (Story 7.5); empty when it passes. A lang="ar" page links
 * the font stylesheet exactly once; any other page never links it; no page preloads a font.
 * @param {string} html
 * @param {string} pagePath
 * @param {string} [origin]
 * @returns {string[]}
 */
export function arabicFontLinkErrors(html, pagePath, origin = siteConfig.siteUrl) {
  const base = new URL(pagePath, origin);
  const target = new URL(ARABIC_FONT_CSS_PATH, origin);
  let stylesheets = 0;
  let preloads = 0;
  for (const node of descendants(parseHtml(html))) {
    if (node.tag !== "link") continue;
    const rel = (node.attrs.rel ?? "").toLowerCase().split(/\s+/);
    if (rel.includes("preload") && (node.attrs.as ?? "").toLowerCase() === "font") preloads += 1;
    if (!rel.includes("stylesheet") || node.attrs.href === undefined) continue;
    let url;
    try {
      url = new URL(decodeEntities(node.attrs.href).trim(), base);
    } catch {
      continue;
    }
    if (url.origin === target.origin && url.pathname === target.pathname) stylesheets += 1;
  }
  const errors = [];
  if (htmlLang(html) === "ar") {
    if (stylesheets !== 1) errors.push(`a lang="ar" page must link the Arabic font stylesheet ${ARABIC_FONT_CSS_PATH} exactly once, found ${stylesheets}`);
  } else if (stylesheets > 0) {
    errors.push(`a page that is not lang="ar" links the Arabic font stylesheet ${ARABIC_FONT_CSS_PATH}`);
  }
  if (preloads > 0) errors.push(`the page preloads ${preloads} font(s); no page preloads a font`);
  return errors;
}

/**
 * The Arabic font file problems of a whole dist (Story 7.5), as [file, error] pairs. Without any
 * lang="ar" page, every Arabic font file or stylesheet found (any file named noto-sans-arabic*) is an
 * error naming it; with Arabic pages, each one must be there.
 * @param {readonly string[]} files every dist-relative file
 * @param {boolean} hasArabicPages
 * @returns {[string, string][]}
 */
export function arabicFontFileErrors(files, hasArabicPages) {
  if (hasArabicPages) {
    return ARABIC_FONT_DIST_FILES.filter((f) => !files.includes(f)).map((f) => [f, "missing: the lang=\"ar\" pages need this Arabic font file"]);
  }
  return files
    .filter((f) => ARABIC_FONT_DIST_FILES.includes(f) || /(?:^|\/)noto-sans-arabic[^/]*$/i.test(f))
    .map((f) => [f, "an Arabic font file or font stylesheet in a build without lang=\"ar\" pages"]);
}

/** Every file under `dir` with the given extension, sorted, as dist-relative "/"-separated paths. */
function filesWith(dir, ext) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith(ext))
    .map((e) => relative(dir, join(e.parentPath, e.name)).split(sep).join("/"))
    .sort();
}

/** The data directory the build read: `LL_DATA_DIR` (relative to the repository root), else data/. */
export function defaultDataDir() {
  return resolve(fileURLToPath(new URL("..", import.meta.url)), process.env.LL_DATA_DIR || "data");
}

/**
 * Checks every built page under `distDir`.
 * @param {string} distDir
 * @param {{ origin?: string, enabled?: readonly string[], dataDir?: string }} [options]
 * @returns {{ files: number, failures: { file: string, errors: string[] }[] }}
 */
/**
 * The policy meta tags of one page: exactly one CSP, equal to `policy`, before every script, stylesheet
 * and other resource link (a meta CSP does not cover what comes before it), and one no-referrer.
 */
export function metaPolicyErrors(html, policy) {
  const errors = [];
  const nodes = [...descendants(parseHtml(html))];
  const isCsp = (n) => n.tag === "meta" && (n.attrs["http-equiv"] ?? "").toLowerCase() === "content-security-policy";
  const csps = nodes.filter(isCsp);
  if (csps.length !== 1) errors.push(`expected one Content-Security-Policy meta tag, found ${csps.length}`);
  else if (decodeEntities(csps[0].attrs.content ?? "") !== policy) errors.push("the Content-Security-Policy meta tag is not the policy of src/lib/headers.ts");
  else if (nodes.slice(0, nodes.findIndex(isCsp)).some((n) => ["script", "link", "style"].includes(n.tag))) {
    errors.push("the Content-Security-Policy meta tag must come before every script, link and style");
  }
  const referrer = nodes.filter((n) => n.tag === "meta" && n.attrs.name === "referrer").map((n) => n.attrs.content);
  if (referrer.length !== 1 || referrer[0] !== "no-referrer") errors.push('expected one <meta name="referrer" content="no-referrer">');
  return errors;
}

export function checkDist(
  distDir,
  { origin = siteConfig.siteUrl, enabled = siteConfig.locales.enabled, dataDir = defaultDataDir() } = {},
) {
  const files = filesWith(distDir, ".html");
  const pages = files.map((file) => ({ file, html: readFileSync(join(distDir, file), "utf8") }));
  /** @type {Map<string, string[]>} */
  const errors = new Map();
  const add = (file, list) => {
    if (list.length > 0) errors.set(file, [...(errors.get(file) ?? []), ...list]);
  };
  const exists = (file) => {
    const full = join(distDir, ...file.split("/"));
    return existsSync(full) && statSync(full).isFile();
  };
  const readAsset = (file) => (exists(file) ? readFileSync(join(distDir, ...file.split("/"))) : null);
  /** @type {Map<string, number>} */
  const sizes = new Map();
  const sizeOf = (file) => {
    if (!sizes.has(file)) sizes.set(file, gzipSize(readAsset(file) ?? ""));
    return /** @type {number} */ (sizes.get(file));
  };

  for (const { file, html } of pages) {
    add(file, disclaimerErrors(html));
    add(file, unofficialLineErrors(html, file));
    add(file, arabicFontLinkErrors(html, pagePathFor(file), origin));
    add(file, footerErrors(html, exists));
    add(file, monetizationErrors(html, pagePathFor(file)));
    add(file, consentGateErrors(html, pagePathFor(file), { origin }));
    add(file, brokenLinkErrors(html, pagePathFor(file), exists, origin));
    add(file, h1Errors(html));
    add(file, budgetErrors(html, pagePathFor(file), readAsset, { origin, sizeOf }));
    if (isMisplacedNotFound(file)) add(file, ["a not-found page must be built as {lang}/404.html"]);
    if (needsReportError(file, enabled)) add(file, reportErrorErrors(html, origin.replace(/\/+$/, "") + pagePathFor(file)));
  }
  for (const [file, list] of titleErrors(pages, origin)) add(file, list);
  // GitHub Pages sends no custom headers, so every page carries its policies as meta tags.
  for (const { file, html } of pages) add(file, metaPolicyErrors(html, metaContentSecurityPolicy(siteConfig)));
  // Story 8.5: the SEO head (description, OG, canonical, hreflang, html lang) and robots.txt.
  for (const [file, list] of seoHeadErrors(pages, origin, enabled)) add(file, list);
  if (!exists("robots.txt")) add("robots.txt", ["missing: the build must write it (src/pages/robots.txt.ts)"]);
  else add("robots.txt", robotsErrors(readFileSync(join(distDir, "robots.txt"), "utf8"), origin));
  // Story 8.4 (D5): the generated security headers.
  if (!exists("_headers")) add("_headers", ["missing: the build must write it from src/lib/headers.ts (astro.config.mjs securityHeaders)"]);
  else if (readFileSync(join(distDir, "_headers"), "utf8") !== renderHeaders(siteConfig)) {
    add("_headers", ["does not equal renderHeaders(siteConfig) (src/lib/headers.ts)"]);
  }
  const allFiles = readdirSync(distDir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile())
    .map((e) => relative(distDir, join(e.parentPath, e.name)).split(sep).join("/"));
  for (const [file, error] of arabicFontFileErrors(allFiles, pages.some((p) => htmlLang(p.html) === "ar"))) add(file, [error]);

  const { values: dataSources, unreadable } = dataSourceValues(dataDir);
  for (const file of unreadable) add("data", [`unreadable JSON in ${file}: its Data Sources cannot be checked`]);
  for (const error of unknownSourceErrors(dataSources)) add("data", [error]);
  const requiredCards = [...SOURCE_IDS, ...dataSources.keys()];
  for (const lang of enabled) {
    const file = `${lang}/sources/index.html`;
    const page = pages.find((p) => p.file === file);
    if (page) {
      add(file, [...sourcesPageErrors(page.html, requiredCards), ...calculationsErrors(page.html), ...policySectionErrors(page.html)]);
    }
  }

  const sitemaps = filesWith(distDir, ".xml").filter((f) => /^sitemap-(?!index)[^/]*\.xml$/.test(f));
  if (!exists("sitemap-index.xml")) {
    add("sitemap-index.xml", ["missing"]);
  } else {
    const indexed = sitemapLocs(readFileSync(join(distDir, "sitemap-index.xml"), "utf8"));
    for (const loc of indexed) {
      let file;
      try {
        file = distFileFor(new URL(loc).pathname);
      } catch {
        add("sitemap-index.xml", [`<loc> ${JSON.stringify(loc)} is not a URL`]);
        continue;
      }
      if (!sitemaps.includes(file)) add("sitemap-index.xml", [`lists ${loc}, which is not a built sitemap`]);
    }
  }
  const locs = sitemaps.flatMap((f) => sitemapLocs(readFileSync(join(distDir, f), "utf8")));
  for (const [file, list] of sitemapErrors(pages, locs, origin, enabled, sitemaps[0] ?? "sitemap-index.xml")) {
    add(file, list);
  }

  const failures = [...errors.keys()].sort().map((file) => ({ file, errors: /** @type {string[]} */ (errors.get(file)) }));
  return { files: files.length, failures };
}

const isMain = (() => {
  try {
    return realpathSync(process.argv[1] ?? "") === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  // Default: the build's output directory, `LL_OUT_DIR` (as in astro.config.mjs) or dist.
  const root = fileURLToPath(new URL("..", import.meta.url));
  const distDir = process.argv[2] ? resolve(process.argv[2]) : resolve(root, process.env.LL_OUT_DIR || "dist");
  const { files, failures } = checkDist(distDir);
  if (files > 0) {
    const exists = (/** @type {string} */ file) => existsSync(join(distDir, ...file.split("/")));
    for (const w of launchWarnings(exists)) console.warn(`check-dist: warning: ${w} (npm run check:launch fails on this)`);
  }
  if (files === 0) {
    console.error(`check-dist: no .html files under ${distDir}`);
    process.exit(1);
  }
  const missingPages = missingCurrencyPages(filesWith(distDir, ".html"), siteConfig.locales.enabled);
  if (missingPages.length > 0) {
    console.error(`check-dist: ${missingPages.length} Currency page(s) missing from the build:`);
    for (const file of missingPages) console.error(`  ${file}`);
  }
  if (failures.length > 0) {
    console.error(`check-dist: ${failures.length} file(s) fail the built-site checks (${files} pages):`);
    for (const { file, errors } of failures) for (const error of errors) console.error(`  ${file}: ${error}`);
  }
  if (missingPages.length > 0 || failures.length > 0) process.exit(1);
  console.log(`check-dist: all ${files} built pages pass (Disclaimer, not-an-official-translation line, Arabic font, footer, monetization (ads ${siteConfig.ads ? "on" : "off"}, donations ${siteConfig.donations ? "on" : "off"}), consent gate, _headers, links, one h1, unique titles, SEO head, robots.txt, sitemap, JS and inline-data budgets, Data Sources, calculations, editorial rules and corrections, Report an error links)`);
}
