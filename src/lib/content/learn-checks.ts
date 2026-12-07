/**
 * Cross-file rules for Learn Articles (Story 6.1), pure so they are unit-tested directly. Each returns
 * error messages (empty = ok); scripts/check-learn.ts prefixes the Article id and file. Unknown
 * citation ids reuse `checkCitations` (event-checks.ts).
 */
import { LEARN_PAGE_LINKS, LEARN_PAGE_LINKS_TEXT, eventIdOfPageLink } from "../learn-citations.ts";
import { checkCitations as checkInlineCitations } from "./event-checks.ts";

/** Reference definitions that cite a source: `[r]: #src-{id}` (also `<#src-{id}>`). */
const REFERENCE_CITATION = /^ {0,3}\[[^\]]+\]:\s*<?#src-([^\s>]*)/gm;

/** The source ids cited in `body`: inline `(#src-{id})` targets and reference definitions. */
function citedIds(body: string): Set<string> {
  return new Set([
    ...[...body.matchAll(/\(\s*#src-([^)\s]*)/g)].map((m) => m[1] ?? ""),
    ...[...body.matchAll(REFERENCE_CITATION)].map((m) => m[1] ?? ""),
  ]);
}

/**
 * Every `#src-{id}` citation must name a listed source: inline links (`checkCitations` of
 * event-checks.ts) and reference definitions (`[r]: #src-{id}`).
 */
export function checkCitations(body: string, meta: { readonly sources: readonly { readonly id: string }[] }): string[] {
  const ids = new Set(meta.sources.map((s) => s.id));
  const errors = checkInlineCitations(body, meta);
  for (const m of body.matchAll(REFERENCE_CITATION)) {
    const id = m[1] ?? "";
    if (!ids.has(id)) errors.push(`citation (#src-${id}): "${id}" is not a listed source id`);
  }
  return errors;
}

/** Every source listed in meta.yaml must be cited at least once in this language's body. */
export function checkUnusedSources(body: string, meta: { readonly sources: readonly { readonly id: string }[] }): string[] {
  const cited = citedIds(body);
  return meta.sources
    .filter((s) => !cited.has(s.id))
    .map((s) => `source "${s.id}": listed in meta.yaml but never cited in this language ([claim](#src-${s.id}))`);
}

/** Schemes that are live only as a link target (a Markdown link, an autolink or an HTML href). */
const LINK_SCHEMES = "(?:javascript|data|tel|ftp|vbscript|file):";
const RAW_LINK = new RegExp(
  [
    String.raw`\]\(\s*<?(${LINK_SCHEMES}[^\s)>]*)`,
    String.raw`<(${LINK_SCHEMES}[^\s>]*)>`,
    String.raw`href\s*=\s*["']?(${LINK_SCHEMES}[^\s"'>]*)`,
    String.raw`href\s*=\s*["']?(\/\/[^\s"'>]*)`,
    String.raw`\]\(\s*<?(\/\/[^\s)>]*)`,
    String.raw`((?:https?:\/\/|ftp:\/\/|mailto:)[^\s)<>"'\]]*)`,
    // GFM autolinks bare `www.` addresses and bare e-mail addresses.
    String.raw`(\bwww\.[^\s)<>"'\]]+)`,
    String.raw`([\w.+-]+@[\w-]+(?:\.[\w-]+)+)`,
  ].join("|"),
  "gi",
);

/**
 * Raw external links in the body: any `http://`, `https://`, `ftp://` or `mailto:` (Markdown links,
 * bare URLs, `<…>` autolinks and HTML alike), bare `www.` and e-mail addresses (GFM autolinks them),
 * protocol-relative `](//…)` and `href="//…"` links, and `javascript:`, `data:`, `tel:`, `ftp:`,
 * `vbscript:` or `file:` link targets. Sources are cited only through `[claim](#src-{id})`.
 */
export function checkRawLinks(body: string): string[] {
  const errors: string[] = [];
  for (const m of body.matchAll(RAW_LINK)) {
    const link = m.slice(1).find((g) => g !== undefined) ?? m[0];
    errors.push(`raw external link "${link}": cite a source with [claim](#src-{id}) instead`);
  }
  return errors;
}

/**
 * The title is the page's only h1: the body may not hold a `# ` heading (ATX, setext `===` or `<h1`).
 * `lineOffset` is the number of file lines before the body (the frontmatter), so errors name file lines.
 */
export function checkNoH1(body: string, lineOffset = 0): string[] {
  const errors: string[] = [];
  const lines = body.split(/\r?\n/);
  lines.forEach((line, i) => {
    const n = i + 1 + lineOffset;
    if (/^ {0,3}#(?:[ \t]|$)/.test(line)) errors.push(`line ${n}: h1 heading "${line.trim()}"; the title is the only h1, use ## for sections`);
    else if (/^ {0,3}=+[ \t]*$/.test(line) && i > 0 && (lines[i - 1] ?? "").trim() !== "") {
      errors.push(`line ${n}: h1 heading (setext "===" underline); the title is the only h1, use ## for sections`);
    }
  });
  if (/<h1\b/i.test(body)) errors.push("h1 heading (HTML <h1>); the title is the only h1, use ## for sections");
  return errors;
}

/**
 * Every link target in the body (Story 6.3): inline `](target)` (also `<target>`), reference
 * definitions `[r]: target` (not footnotes `[^1]:`) and HTML `href=target`, any case.
 */
const LINK_TARGET = new RegExp(
  [
    String.raw`\]\(\s*<?([^\s)>]*)`,
    String.raw`^ {0,3}\[(?!\^)[^\]]+\]:[ \t]*<?([^\s>]*)`,
    String.raw`href\s*=\s*["']?([^\s"'>]*)`,
  ].join("|"),
  "gmi",
);

/**
 * Links in a Learn body are only citations `#src-{id}` (checkCitations) and site links
 * `#page-{key}` with a key of `LEARN_PAGE_LINKS` or `event-{id}` for a kebab-case Event id (Story
 * 6.7; scripts/check-learn.ts checks the Event exists), resolved through routes.ts at build time
 * (Story 6.3). An unknown key is an error, and so is any other target written by hand: a site path
 * (`/en/…`, `../sources/`, `sources`), another in-page anchor (`#other`) or an empty target. External
 * targets are reported once, by checkRawLinks.
 */
export function checkPageLinks(body: string): string[] {
  const keys: readonly string[] = LEARN_PAGE_LINKS;
  const errors: string[] = [];
  for (const m of body.matchAll(LINK_TARGET)) {
    const target = m.slice(1).find((g) => g !== undefined) ?? "";
    if (/^#src-/i.test(target)) continue;
    const page = /^#page-(.*)$/i.exec(target);
    if (page) {
      const key = page[1] ?? "";
      if (!keys.includes(key) && eventIdOfPageLink(key) === null) {
        errors.push(`page link (#page-${key}): "${key}" is not a known page (${LEARN_PAGE_LINKS_TEXT})`);
      }
      continue;
    }
    if (checkRawLinks(m[0]).length > 0) continue;
    errors.push(`site link "${target}" written by hand: use [text](#page-{key}) (${LEARN_PAGE_LINKS_TEXT})`);
  }
  return errors;
}

/**
 * The Event ids a body links to through `#page-event-{id}` (Story 6.7), each once, in order of first
 * link. Only kebab-case ids (checkPageLinks reports the others).
 */
export function linkedEventIds(body: string): string[] {
  const ids = new Set<string>();
  for (const m of body.matchAll(LINK_TARGET)) {
    const target = m.slice(1).find((g) => g !== undefined) ?? "";
    const page = /^#page-(.*)$/i.exec(target);
    const id = page ? eventIdOfPageLink(page[1] ?? "") : null;
    if (id !== null) ids.add(id);
  }
  return [...ids];
}

/** The Article that must carry the legal gate (Story 6.8): it publishes nothing until a recorded legal review. */
export const LEGAL_ARTICLE_ID = "official-vs-street-rates";

/**
 * The id rule of the legal gate (Story 6.8): the Article `official-vs-street-rates` must set
 * `requiresLegal: true` in its meta.yaml. Returns the error, or `null` when the rule holds (or does
 * not apply). Called by scripts/check-learn.ts and by the loader (`buildLearnItems`), so the build
 * fails either way.
 */
export function legalRequirementError(id: string, meta: { readonly requiresLegal?: boolean }): string | null {
  if (id !== LEGAL_ARTICLE_ID || meta.requiresLegal === true) return null;
  return `Article "${id}" must set requiresLegal: true in meta.yaml (legal gate: it publishes nothing until legalReviewed: true is recorded)`;
}
