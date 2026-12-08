/**
 * The content and source integrity audit (Story 8.9, D2), pure: no file system, so it is unit-tested
 * on in-memory content. scripts/check-content.ts reads the content directories and the UI strings
 * into a {@link ContentInput} and runs {@link auditContent} in `npm run lint` and `npm run build`.
 *
 * Checks, over every Event, Upcoming note, Learn Article, fixed text and trust page:
 *   a. The published set (each item and language) is computed with the site's own gate: the text
 *      schema, the meta.yaml legal flags, `isPublishable` (passed in as `publish`, so a test can prove a broken gate is caught),
 *      `assertOwnLegalFlag`, `hasPublishableBase` and `resolveTranslation` over every content
 *      language. Then, independently, from the raw YAML: every published language file has
 *      `factChecked: true` and `languageReviewed: true`, and `legalReviewed: true` wherever its
 *      meta.yaml or the file itself says `requiresLegal: true` (or meta.yaml
 *      `translationsRequireLegal: true`, for an ar/ru file).
 *   b. Every published Event Summary passes `checkSources` (at least one official and one news
 *      source, official first), read from the raw meta.yaml, and its news sources carry only
 *      {@link NEWS_SOURCE_FIELDS}: a title and outlet, never a summary or excerpt.
 *   c. The editorial lint (`lintEventText`; `lintUpcomingText` for Upcoming notes) over every text,
 *      published or not, and over every string of the four UI locale files, with only the
 *      exemptions in {@link LINT_EXEMPTIONS}. A hit names the file, line or key, language and phrase.
 *   d. A summary ({@link formatSummary}): published counts per collection and language, and the
 *      published Event Marker count and year span.
 */
import { LOCALES } from "../../i18n/locales.ts";
import { lintEventText, lintUpcomingText, lower, stripLinkTargets, type LintHit } from "./editorial-lint.ts";
import { checkSources } from "./event-checks.ts";
import { eventTextSchema } from "./event-schemas.ts";
import { assertOwnLegalFlag, isPublishable, type ItemMeta, type ReviewFlags } from "./gate.ts";
import { learnTextSchema } from "./learn-schemas.ts";
import { fixedTextSchema, pageTextSchema } from "./schemas.ts";
import { BASE_LANGS, resolveTranslation, type ContentLang, type TranslationItem } from "./translation.ts";
import { upcomingTextSchema } from "./upcoming-schemas.ts";

/** The content collections the audit reads, in report order. */
export const COLLECTIONS = ["events", "upcoming", "learn", "fixed", "pages"] as const;
export type Collection = (typeof COLLECTIONS)[number];

/** The site gate's signature (`isPublishable`); a parameter so a test can swap in a broken one. */
export type PublishPredicate = (flags: ReviewFlags, meta: Pick<ItemMeta, "requiresLegal" | "legalReviewed">) => boolean;

/** One `{lang}.md` file, as read from disk. */
export interface RawTextFile {
  readonly lang: string;
  /** The path shown in errors. */
  readonly path: string;
  /** The whole file text (used to find the line of a frontmatter field). */
  readonly raw: string;
  /** The parsed frontmatter, or `undefined` when it is missing or not valid YAML. */
  readonly frontmatter: unknown;
  /** The Markdown body after the frontmatter. */
  readonly body: string;
  /** The 1-based line of the file the body starts on. */
  readonly bodyLine: number;
}

/** One item directory `{id}/` of a collection. */
export interface RawItem {
  readonly collection: Collection;
  readonly id: string;
  /** The meta.yaml path shown in errors. */
  readonly metaPath: string;
  /** The parsed meta.yaml, or `undefined` when it is missing or not valid YAML. */
  readonly meta: unknown;
  readonly files: readonly RawTextFile[];
  /**
   * True for a src/content/fixed item replaced by an LL_FIXED_DIR overlay item of the same id (the
   * fixture build): it is still linted, but the site never shows it, so it is not in the published set.
   */
  readonly replaced?: boolean;
}

/** One UI locale file, `src/i18n/{lang}.json`. */
export interface RawUiFile {
  readonly lang: string;
  readonly path: string;
  readonly messages: Readonly<Record<string, unknown>>;
}

export interface ContentInput {
  readonly items: readonly RawItem[];
  readonly ui: readonly RawUiFile[];
  /** Problems found while reading (e.g. a missing UI locale file); each is reported as an error. */
  readonly problems?: readonly string[];
}

/**
 * The only editorial-lint exemptions (Story 8.9, D2c). Any other hit fails.
 *   (i) `sourceFields`: the `title` and `outlet` of each meta.yaml source are not linted (as in
 *       check-events/check-learn): they quote the source's own headline and name.
 *  (ii) `quotedLinkQuotes`: Markdown link text wrapped in one of these quotation mark pairs (and
 *       holding no further mark of that pair), whose link URL is one of the item's declared
 *       `sources[].url` and whose quoted text (marks removed, case-insensitive, whitespace
 *       collapsed) is contained in that source's `title`, is a quoted headline of a declared source,
 *       so it is not linted. Anything else (unquoted, an undeclared URL, a text not in the title) is.
 * (iii) `uiKeys`: UI keys that are linted with `lintEventText` (hype words and predictions) only,
 *       never with the Upcoming expectation list: their "expect" wording is TCMB's attributed survey.
 *       They are not skipped. (Every UI string is linted with `lintEventText` today; the entry pins
 *       that these keys must never move to the stricter Upcoming lint.)
 * `files`: the narrowest file exemptions for a genuine false positive, each with its reason (none).
 */
export const LINT_EXEMPTIONS = {
  sourceFields: ["title", "outlet"],
  quotedLinkQuotes: [
    ['"', '"'],
    ["“", "”"],
    ["«", "»"],
    ["„", "“"],
  ],
  uiKeys: {
    "Outlook.surveyYearEnd": "the Survey Marker: its 'expect' wording is TCMB's attributed survey, so no expectation-phrase lint (hype and prediction still apply)",
    "Outlook.surveyByDate": "the Survey Marker: its 'expect' wording is TCMB's attributed survey, so no expectation-phrase lint (hype and prediction still apply)",
  },
  files: {},
} as const satisfies {
  sourceFields: readonly string[];
  quotedLinkQuotes: readonly (readonly [string, string])[];
  uiKeys: Readonly<Record<string, string>>;
  files: Readonly<Record<string, string>>;
};

/** The fields a news source may carry (D2b): a title and an outlet (both required), never a summary or an excerpt. */
export const NEWS_SOURCE_FIELDS: readonly string[] = ["id", "kind", "title", "outlet", "lang", "url", "accessed"];

const CONTENT_LANGS: readonly ContentLang[] = LOCALES.map((l) => l.code);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Each collection's frontmatter schema, and whether its meta.yaml carries the legal gate. */
const SCHEMAS = {
  events: { text: eventTextSchema, legal: false },
  upcoming: { text: upcomingTextSchema, legal: false },
  learn: { text: learnTextSchema, legal: true },
  fixed: { text: fixedTextSchema, legal: true },
  pages: { text: pageTextSchema, legal: true },
} as const;

const NO_LEGAL = { requiresLegal: false, legalReviewed: false } as const;

/**
 * The languages of `item` the site shows: each file gated by the text schema, `publish` and the
 * own-legal-flag rule, then `resolveTranslation` for every content language (which applies
 * `hasPublishableBase`). `errors` gets a message for a file the own-legal-flag rule refuses.
 */
export function publishedLangs(item: RawItem, publish: PublishPredicate = isPublishable, errors: string[] = []): Set<ContentLang> {
  const schemas = SCHEMAS[item.collection];
  // The item's legal gate, read from meta.yaml as the site's schema does (absent = false). An invalid
  // meta.yaml fails the build and is reported by the collection's own check; it does not hide an
  // item from this audit.
  const meta = isRecord(item.meta) ? item.meta : {};
  const legal = schemas.legal
    ? { requiresLegal: meta.requiresLegal === true, legalReviewed: meta.legalReviewed === true }
    : NO_LEGAL;
  const entries: TranslationItem = {};
  for (const file of item.files) {
    if (!CONTENT_LANGS.includes(file.lang as ContentLang)) continue;
    const text = schemas.text.safeParse(file.frontmatter);
    if (!text.success) continue;
    const flags = text.data as ReviewFlags;
    if (schemas.legal) {
      try {
        assertOwnLegalFlag(file.path, file.lang, flags, {
          requiresLegal: legal.requiresLegal,
          translationsRequireLegal: meta.translationsRequireLegal === true,
        });
      } catch (e) {
        errors.push((e as Error).message);
        continue;
      }
    }
    entries[file.lang as ContentLang] = { publishable: publish(flags, legal) };
  }
  const shown = new Set<ContentLang>();
  for (const lang of CONTENT_LANGS) {
    const resolved = resolveTranslation(entries, lang);
    if (resolved) shown.add(resolved.shownLang);
  }
  return shown;
}

/** Check a's independent half: the raw review flags of one published file. */
function reviewFlagErrors(item: RawItem, file: RawTextFile): string[] {
  const errors: string[] = [];
  const fm = isRecord(file.frontmatter) ? file.frontmatter : {};
  const meta = isRecord(item.meta) ? item.meta : {};
  const where = `${file.path} [${file.lang}]: published, but`;
  if (fm.factChecked !== true) errors.push(`${where} factChecked is not true`);
  if (fm.languageReviewed !== true) errors.push(`${where} languageReviewed is not true`);
  if (meta.requiresLegal === true && meta.legalReviewed !== true) {
    errors.push(`${where} ${item.metaPath} has requiresLegal: true without legalReviewed: true`);
  }
  if (fm.requiresLegal === true && fm.legalReviewed !== true) {
    errors.push(`${where} it has requiresLegal: true without legalReviewed: true`);
  }
  const translationLegal = meta.requiresLegal === true || meta.translationsRequireLegal === true;
  if (translationLegal && !BASE_LANGS.includes(file.lang as ContentLang) && fm.legalReviewed !== true) {
    errors.push(`${where} it is a translation of a legal text (${item.metaPath}) without its own legalReviewed: true`);
  }
  return errors;
}

/** Check b: the source rules of one published Event Summary, from the raw meta.yaml. */
export function eventSourceErrors(item: RawItem): string[] {
  const meta = isRecord(item.meta) ? item.meta : {};
  const raw = Array.isArray(meta.sources) ? meta.sources : [];
  const sources = raw.map((s, i) => {
    const r = isRecord(s) ? s : {};
    return { id: typeof r.id === "string" ? r.id : `#${i}`, kind: r.kind as "official" | "news" | "data" };
  });
  const errors = checkSources({ sources: sources as never }).map((m) => `${item.metaPath}: published Event Summary: ${m}`);
  raw.forEach((s, i) => {
    if (!isRecord(s) || s.kind !== "news") return;
    for (const field of ["title", "outlet"]) {
      const v = s[field];
      if (typeof v !== "string" || v.trim() === "") {
        errors.push(`${item.metaPath}: published Event Summary: news source "${String(s.id ?? i)}" has no ${field}; a news source names its title and outlet`);
      }
    }
    for (const key of Object.keys(s)) {
      if (!NEWS_SOURCE_FIELDS.includes(key)) {
        errors.push(
          `${item.metaPath}: published Event Summary: news source "${String(s.id ?? i)}" has a "${key}" field; a news source carries only its title and outlet (${NEWS_SOURCE_FIELDS.join(", ")})`,
        );
      }
    }
  });
  return errors;
}

const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Replaces every non-newline character of `s` with a space, so offsets and line numbers hold. */
const blank = (s: string): string => s.replace(/[^\n]/g, " ");

/** Lower-cased, whitespace collapsed: for comparing a quoted headline with a source title. */
const normalise = (t: string): string => t.toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Exemption (ii): blanks the text of each Markdown link `[“…”](url)` whose text is wrapped in one
 * quotation mark pair of {@link LINT_EXEMPTIONS} (with no further mark of that pair inside), whose
 * URL is a key of `declared` (declared source URL → its title) and whose quoted text (marks removed,
 * case-insensitive, whitespace collapsed) is contained in that title.
 */
export function blankQuotedSourceLinks(text: string, declared: ReadonlyMap<string, string>): string {
  if (declared.size === 0) return text;
  let out = text;
  for (const [open, close] of LINT_EXEMPTIONS.quotedLinkQuotes) {
    const re = new RegExp(`\\[(\\s*${escapeRe(open)}([^\\]\\n]*)${escapeRe(close)}\\s*)\\]\\(\\s*<?([^)\\s>]+)>?(?:\\s+"[^"]*")?\\s*\\)`, "g");
    out = out.replace(re, (whole, inner: string, quoted: string, url: string) => {
      const title = declared.get(url);
      if (title === undefined || quoted.includes(open) || quoted.includes(close)) return whole;
      const q = normalise(quoted);
      if (q === "" || !normalise(title).includes(q)) return whole;
      return `[${blank(inner)}]${whole.slice(inner.length + 2)}`;
    });
  }
  return out;
}

/** The declared sources of a parsed meta.yaml, as URL → title (for exemption ii). */
export function declaredSourceTitles(meta: unknown): Map<string, string> {
  const list = isRecord(meta) && Array.isArray(meta.sources) ? meta.sources : [];
  const out = new Map<string, string>();
  for (const s of list) {
    if (isRecord(s) && typeof s.url === "string" && typeof s.title === "string") out.set(s.url, s.title);
  }
  return out;
}

/** The 1-based line (from `firstLine`) of each hit in `text`, searching the original then the folded text. */
function hitLines(text: string, lang: string, hits: readonly LintHit[], firstLine: number): number[] {
  const folded = lower(text, lang);
  // One cursor per source text and match: offsets in the original and the folded text differ.
  const cursors = new Map<string, number>();
  return hits.map((h) => {
    let source = text;
    let key = `original\u0000${h.match}`;
    let at = text.indexOf(h.match, cursors.get(key) ?? 0);
    if (at === -1) {
      source = folded;
      key = `folded\u0000${h.match}`;
      at = folded.indexOf(h.match, cursors.get(key) ?? 0);
    }
    if (at === -1) return firstLine;
    cursors.set(key, at + Math.max(1, h.match.length));
    return firstLine + (source.slice(0, at).match(/\n/g)?.length ?? 0);
  });
}

/** The 1-based line of the file where `value` (a frontmatter string) starts, else 1. */
function fieldLine(raw: string, value: string): number {
  const first = value.split("\n")[0]?.trim() ?? "";
  const at = first === "" ? -1 : raw.indexOf(first);
  return at === -1 ? 1 : 1 + (raw.slice(0, at).match(/\n/g)?.length ?? 0);
}

/** Check c for one text file: its frontmatter strings and body, each hit with its line. */
function lintFile(item: RawItem, file: RawTextFile): string[] {
  const errors: string[] = [];
  const lint = item.collection === "upcoming" ? lintUpcomingText : lintEventText;
  const rule = item.collection === "upcoming" ? "no-prediction lint" : "editorial lint";
  if (Object.hasOwn(LINT_EXEMPTIONS.files, file.path)) return errors;
  const declared = declaredSourceTitles(item.meta);
  const report = (field: string, text: string, firstLine: number, locateIn: string = text): void => {
    const hits = lint(text, file.lang);
    const lines = hitLines(locateIn, file.lang, hits, firstLine);
    hits.forEach((h, i) => errors.push(`${file.path}:${lines[i]}: [${file.lang}] ${field}: ${rule}: ${h.rule}: "${h.match}"`));
  };
  const fm = isRecord(file.frontmatter) ? file.frontmatter : {};
  for (const key of ["title", "description"]) {
    const v = fm[key];
    if (typeof v === "string") report(key, v, fieldLine(file.raw, v));
  }
  if (Array.isArray(fm.corrections)) {
    for (const c of fm.corrections) {
      if (isRecord(c) && typeof c.note === "string") report(`correction "${String(c.id)}"`, c.note, fieldLine(file.raw, c.note));
    }
  }
  const exempted = blankQuotedSourceLinks(file.body, declared);
  // Upcoming notes: lintUpcomingText strips link targets itself; the others are linted as prose
  // (link targets and URLs stripped, as check-learn does).
  const prose = item.collection === "upcoming" ? exempted : stripLinkTargets(exempted);
  report("body", prose, file.bodyLine);
  return errors;
}

/**
 * Check c for the UI strings: every string of every locale file with `lintEventText` (hype words
 * and predictions), the {@link LINT_EXEMPTIONS} `uiKeys` included: they are exempt only from the
 * Upcoming expectation list, which this lint never applies.
 */
export function lintUiFile(file: RawUiFile): string[] {
  const errors: string[] = [];
  for (const [key, value] of Object.entries(file.messages)) {
    if (typeof value !== "string") continue;
    for (const h of lintEventText(value, file.lang)) {
      errors.push(`${file.path}: ${key} [${file.lang}]: editorial lint: ${h.rule}: "${h.match}"`);
    }
  }
  return errors;
}

/** Check d: what is published. */
export interface AuditSummary {
  /** Per collection: the number of items shown in any language, and of files shown per language. */
  readonly published: Readonly<Record<Collection, { readonly items: number; readonly byLang: Readonly<Record<string, number>> }>>;
  /** The published Event Markers (published Event Summaries) and their year span. */
  readonly markers: { readonly count: number; readonly firstYear: number | null; readonly lastYear: number | null };
}

export interface AuditResult {
  readonly errors: string[];
  readonly summary: AuditSummary;
}

/** The ISO `date` of each published Event Summary in `items` (the Event Markers), by the site's gate. */
export function publishedEventDates(items: readonly RawItem[], publish: PublishPredicate = isPublishable): string[] {
  return items
    .filter((i) => i.collection === "events" && !i.replaced && publishedLangs(i, publish).size > 0)
    .map((i) => (isRecord(i.meta) && typeof i.meta.date === "string" ? i.meta.date : ""))
    .filter((d) => d !== "")
    .sort();
}

/** Runs checks a to d over `input`. `publish` is the site gate (default `isPublishable`). */
export function auditContent(input: ContentInput, publish: PublishPredicate = isPublishable): AuditResult {
  const errors: string[] = [];
  const published = Object.fromEntries(
    COLLECTIONS.map((c) => [c, { items: 0, byLang: Object.fromEntries(CONTENT_LANGS.map((l) => [l, 0])) as Record<string, number> }]),
  ) as Record<Collection, { items: number; byLang: Record<string, number> }>;
  const markerYears: number[] = [];

  for (const item of input.items) {
    for (const file of item.files) errors.push(...lintFile(item, file));
    if (item.replaced) continue;
    const langs = publishedLangs(item, publish, errors);
    if (langs.size === 0) continue;
    published[item.collection].items++;
    for (const file of item.files) {
      if (!langs.has(file.lang as ContentLang)) continue;
      published[item.collection].byLang[file.lang] = (published[item.collection].byLang[file.lang] ?? 0) + 1;
      errors.push(...reviewFlagErrors(item, file));
    }
    if (item.collection === "events") {
      errors.push(...eventSourceErrors(item));
      const date = isRecord(item.meta) && typeof item.meta.date === "string" ? item.meta.date : "";
      if (/^\d{4}-/.test(date)) markerYears.push(Number(date.slice(0, 4)));
    }
  }
  errors.push(...(input.problems ?? []));
  for (const file of input.ui) errors.push(...lintUiFile(file));

  return {
    errors,
    summary: {
      published,
      markers: {
        count: published.events.items,
        firstYear: markerYears.length > 0 ? Math.min(...markerYears) : null,
        lastYear: markerYears.length > 0 ? Math.max(...markerYears) : null,
      },
    },
  };
}

/** The summary as printed lines. */
export function formatSummary(summary: AuditSummary): string[] {
  const lines = COLLECTIONS.map((c) => {
    const { items, byLang } = summary.published[c];
    return `  ${c}: ${items} published item(s); files by language: ${CONTENT_LANGS.map((l) => `${l} ${byLang[l] ?? 0}`).join(", ")}`;
  });
  const { count, firstYear, lastYear } = summary.markers;
  lines.push(`  Event Markers published: ${count}${firstYear === null ? "" : ` (${firstYear}–${lastYear})`}`);
  return lines;
}
