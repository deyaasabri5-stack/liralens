/**
 * The translation checks (Story 7.8), pure so they are unit-tested directly; scripts/check-translations.ts
 * reads the content directories and runs them.
 *
 * - {@link sourceHash}: the one hash of a source text, recorded in a translation's `reviewedAgainst`.
 * - {@link sourceIntegrityErrors} (D3, Events, Upcoming notes, Learn): an `ar`/`ru` file, draft or not,
 *   cites only sources listed in meta.yaml, cites exactly the sources its source file cites (none
 *   dropped, none extra) and links no external URL its source file does not link.
 * - {@link stalenessErrors} (D2, every text collection): a publishable `ar`/`ru` file carries
 *   `reviewedAgainst` and its hash equals the current source file's, so a TR/EN edit after the review fails.
 * - {@link parseReviewLog} / {@link logBindingErrors} (D4): every publishable `ar`/`ru` file has a row in
 *   the Reviews table of docs/language-review.md.
 * - {@link publicationCounts} / {@link publicationReport} (D5): per language, how many items are
 *   published natively, shown through the fallback, or not built.
 */
import { createHash } from "node:crypto";
import { citedSourceIds } from "./event-checks.ts";
import { hasPublishableBase, resolveTranslation, type ContentLang, type TranslationItem } from "./translation.ts";

/** The languages whose files are translations checked here. */
export const TRANSLATION_LANGS: readonly string[] = ["ar", "ru"];
/** The languages a translation is made from, in the default order (D3: en first, then tr). */
export const SOURCE_LANGS = ["en", "tr"] as const;
export type SourceLang = (typeof SOURCE_LANGS)[number];

/** The text collections that can hold `ar`/`ru` files, as named in the review log. */
export const TEXT_COLLECTIONS = ["events", "upcoming", "learn", "fixed", "pages"] as const;
export type TextCollection = (typeof TEXT_COLLECTIONS)[number];
/** The collections whose files cite sources (`#src-{id}`) from a shared meta.yaml (D3). */
export const CITING_COLLECTIONS: readonly TextCollection[] = ["events", "upcoming", "learn"];

export interface ReviewedAgainst {
  readonly lang: SourceLang;
  readonly sha256: string;
}

/** One `{lang}.md` file of an item, as the checks read it. */
export interface TextFile {
  readonly collection: TextCollection;
  /** The item id (the directory name). */
  readonly id: string;
  readonly lang: string;
  /** The path errors name, e.g. `src/content/events/2018-08-currency-crisis/ar.md`. */
  readonly path: string;
  /** The frontmatter title, for collections that have one. */
  readonly title?: string;
  /** The frontmatter description (Learn), when present. */
  readonly description?: string;
  /** The correction notes (`corrections[].note`), when present. */
  readonly notes?: readonly string[];
  /** The Markdown body after the frontmatter. */
  readonly body: string;
  /** The gate's verdict (`isPublishable`), false for an invalid frontmatter. */
  readonly publishable: boolean;
  readonly reviewedAgainst?: ReviewedAgainst;
}

/** True for an `ar`/`ru` file. */
export const isTranslation = (file: Pick<TextFile, "lang">): boolean => TRANSLATION_LANGS.includes(file.lang);

/** Reader-facing frontmatter besides the title that a review covers (hashed only when present). */
export interface HashedExtras {
  readonly description?: string | undefined;
  readonly notes?: readonly string[] | undefined;
}

/**
 * The SHA-256 hex of a source text (D2): its title (if any), then its description and each correction
 * note when present, then its Markdown body after the frontmatter, joined with "\n", NFC-normalised,
 * with CRLF/CR turned into LF and the whole trimmed. Without a description or notes this is title +
 * "\n" + body.
 */
export function sourceHash(title: string | undefined, body: string, extras: HashedExtras = {}): string {
  const parts = [title ?? "", ...(extras.description !== undefined ? [extras.description] : []), ...(extras.notes ?? []), body];
  const text = parts.join("\n").normalize("NFC").replace(/\r\n?/g, "\n").trim();
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/** {@link sourceHash} of a file. */
export const hashOf = (file: Pick<TextFile, "title" | "body" | "description" | "notes">): string =>
  sourceHash(file.title, file.body, { description: file.description, notes: file.notes });

/** The first 12 hex characters of a hash, as the review log records it. */
export const shortHash = (sha256: string): string => sha256.slice(0, 12);

/**
 * The source file of a translation (D3): its `reviewedAgainst.lang` file when set, else the first
 * existing of en, tr. `files` maps each language to the item's file in it.
 */
export function sourceOf(file: TextFile, files: Readonly<Partial<Record<string, TextFile>>>): TextFile | undefined {
  if (file.reviewedAgainst) return files[file.reviewedAgainst.lang];
  for (const lang of SOURCE_LANGS) {
    const found = files[lang];
    if (found) return found;
  }
  return undefined;
}

/**
 * The external `http(s)` URLs in a body (Markdown links, autolinks, bare URLs and HTML alike), with
 * trailing sentence punctuation (`.`, `,`, `;`, `:`, `!`, `?`, Arabic `،` `؛` `؟`) dropped.
 */
export function externalUrls(body: string): Set<string> {
  return new Set([...body.matchAll(/https?:\/\/[^\s)<>"'\]]+/gi)].map((m) => m[0].replace(/[.,;:!?،؛؟]+$/u, "")));
}

const sorted = (set: Iterable<string>): string[] => [...set].sort();
const srcList = (ids: readonly string[]): string => ids.map((id) => `#src-${id}`).join(", ");

/**
 * The source-integrity rules (D3) for one `ar`/`ru` file of a citing collection, draft or not.
 * `source` is {@link sourceOf} the file; `metaIds` the ids listed in the item's meta.yaml, or
 * `undefined` when meta.yaml is missing or unreadable (other checks report it; rule (a) is skipped).
 */
export function sourceIntegrityErrors(file: TextFile, source: TextFile | undefined, metaIds: ReadonlySet<string> | undefined): string[] {
  const errors: string[] = [];
  const cited = citedSourceIds(file.body);
  if (metaIds) {
    const unresolved = sorted(cited).filter((id) => !metaIds.has(id));
    if (unresolved.length > 0) {
      errors.push(`${file.path}: unresolved citation: ${srcList(unresolved)} not listed in meta.yaml`);
    }
  }
  if (!source) {
    const named = file.reviewedAgainst ? `${file.reviewedAgainst.lang}.md (reviewedAgainst.lang)` : "en.md or tr.md";
    errors.push(`${file.path}: no source file (${named}) to compare its sources with`);
    return errors;
  }
  const expected = citedSourceIds(source.body);
  const dropped = sorted(expected).filter((id) => !cited.has(id));
  const extra = sorted(cited).filter((id) => !expected.has(id));
  if (dropped.length > 0) errors.push(`${file.path}: dropped source: ${srcList(dropped)} cited in ${source.path} but not here`);
  if (extra.length > 0) errors.push(`${file.path}: extra source: ${srcList(extra)} not cited in ${source.path}`);
  const sourceUrls = externalUrls(source.body);
  const newUrls = sorted(externalUrls(file.body)).filter((u) => !sourceUrls.has(u));
  if (newUrls.length > 0) errors.push(`${file.path}: external link not in source: ${newUrls.join(", ")} (not linked in ${source.path})`);
  return errors;
}

/**
 * The review-staleness rule (D2) for one file: a publishable `ar`/`ru` file must carry
 * `reviewedAgainst`, its source file must exist and the recorded hash must equal the source's
 * current {@link sourceHash}. Drafts and TR/EN files need nothing.
 */
export function stalenessErrors(file: TextFile, files: Readonly<Partial<Record<string, TextFile>>>): string[] {
  if (!isTranslation(file) || !file.publishable) return [];
  const against = file.reviewedAgainst;
  if (!against) {
    return [
      `${file.path}: missing reviewedAgainst: a publishable ${file.lang} file must record the source it was reviewed against (reviewedAgainst: { lang, sha256 }; see docs/language-review.md)`,
    ];
  }
  const source = files[against.lang];
  if (!source) return [`${file.path}: reviewedAgainst names ${against.lang}, but the item has no ${against.lang}.md`];
  const current = hashOf(source);
  if (current !== against.sha256) {
    return [
      `${file.path}: stale review: reviewed against ${source.path} with sha256 ${against.sha256} (expected), but it now hashes to ${current} (current); review the translation again and record the new hash`,
    ];
  }
  return [];
}

/** One row of the Reviews table in docs/language-review.md. */
export interface ReviewRow {
  readonly itemId: string;
  readonly collection: string;
  readonly language: string;
  readonly date: string;
  readonly reviewer: string;
  readonly source: string;
  readonly nativeSpotCheck: string;
}

const cellsOf = (line: string): string[] =>
  line
    .trim()
    .replace(/^\|/, "")
    .replace(/\|$/, "")
    .split("|")
    .map((c) => c.trim().replace(/^`(.*)`$/, "$1"));

/**
 * The data rows of the `## Reviews` table in the review log (its first table, header and separator
 * row skipped). Cells wrapped in backticks are unwrapped.
 */
export function parseReviewLog(markdown: string): ReviewRow[] {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((l) => /^##\s+Reviews\s*$/.test(l));
  if (start < 0) return [];
  const rows: ReviewRow[] = [];
  let header = true;
  let inTable = false;
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,2}\s/.test(line)) break;
    if (!line.trim().startsWith("|")) {
      if (inTable) break;
      continue;
    }
    inTable = true;
    const cells = cellsOf(line);
    if (header) {
      header = false;
      continue;
    }
    if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
    const [itemId = "", collection = "", language = "", date = "", reviewer = "", source = "", nativeSpotCheck = ""] = cells;
    rows.push({ itemId, collection, language, date, reviewer, source, nativeSpotCheck });
  }
  return rows;
}

/**
 * The log binding (D4): every publishable `ar`/`ru` file needs a Reviews row with its item id,
 * collection and language, a date and a reviewer, and (when the file records `reviewedAgainst`) a
 * source cell equal to `{lang} {first 12 of sha256}`, so a re-hash without a newly logged review
 * fails. `logPath` only names the log in the error.
 */
export function logBindingErrors(files: readonly TextFile[], rows: readonly ReviewRow[], logPath: string): string[] {
  const errors: string[] = [];
  for (const f of files) {
    if (!isTranslation(f) || !f.publishable) continue;
    const source = f.reviewedAgainst ? `${f.reviewedAgainst.lang} ${shortHash(f.reviewedAgainst.sha256)}` : undefined;
    const mine = rows.filter((r) => r.collection === f.collection && r.itemId === f.id && r.language === f.lang);
    if (mine.length === 0) {
      errors.push(
        `${f.path}: publishable but not in the review log: add a Reviews row "${f.id} | ${f.collection} | ${f.lang} | …" to ${logPath} (only after a separate review pass)`,
      );
      continue;
    }
    const ok = mine.some((r) => r.date !== "" && r.reviewer !== "" && (source === undefined || r.source === source));
    if (!ok) {
      errors.push(
        `${f.path}: review log row does not match: ${logPath} needs a row "${f.id} | ${f.collection} | ${f.lang}" with a date, a reviewer${source ? ` and source "${source}"` : ""} (found: ${mine.map((r) => `"${r.date} | ${r.reviewer} | ${r.source}"`).join(", ")})`,
      );
    }
  }
  return errors;
}

/** How an item counts for one language in the publication report. */
export interface PublicationCounts {
  /** Publishable in that language. */
  native: number;
  /** Shown in another language through `resolveTranslation`. */
  fallback: number;
  /** No publishable English or Turkish base, so not built in any language. */
  notBuilt: number;
}

/** Per language of `langs`: how many of `items` are native, fallback or not built (D5). */
export function publicationCounts(
  items: readonly TranslationItem[],
  langs: readonly ContentLang[],
): Record<string, PublicationCounts> {
  const out: Record<string, PublicationCounts> = {};
  for (const lang of langs) {
    const counts: PublicationCounts = { native: 0, fallback: 0, notBuilt: 0 };
    for (const item of items) {
      const shown = hasPublishableBase(item) ? resolveTranslation(item, lang) : null;
      if (shown === null) counts.notBuilt++;
      else if (shown.fallback) counts.fallback++;
      else counts.native++;
    }
    out[lang] = counts;
  }
  return out;
}

/**
 * The report lines (D5): one per language, each giving native / fallback / not built for every
 * collection, with "(disabled)" after a language that is not enabled.
 */
export function publicationReport(
  collections: readonly { readonly label: string; readonly items: readonly TranslationItem[] }[],
  locales: readonly { readonly code: ContentLang; readonly enabled: boolean }[],
): string[] {
  const langs = locales.map((l) => l.code);
  const counts = collections.map((c) => ({ label: c.label, byLang: publicationCounts(c.items, langs) }));
  return locales.map(({ code, enabled }) => {
    const parts = counts.map(({ label, byLang }) => {
      const n = byLang[code] ?? { native: 0, fallback: 0, notBuilt: 0 };
      return `${label} ${n.native} native, ${n.fallback} fallback, ${n.notBuilt} not built`;
    });
    return `${code}${enabled ? "" : " (disabled)"}: ${parts.join("; ")}`;
  });
}
