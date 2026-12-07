#!/usr/bin/env node
// Translation check (Story 7.8), run by `npm run lint` and `npm run build` right after check-learn.
// For every `ar.md`/`ru.md` of the text collections (src/lib/content/translation-checks.ts):
//   - source integrity (Events, Upcoming notes, Learn Articles; every file, draft or not): every
//     `#src-{id}` it cites is in meta.yaml, it cites exactly the ids its source file cites (the
//     `reviewedAgainst.lang` file, else en.md, else tr.md: no dropped and no extra source), and its
//     external http(s) URLs are all in the source file;
//   - review staleness (also fixed texts and trust pages): a publishable file has `reviewedAgainst`
//     and its sha256 equals the current source file's (`sourceHash`);
//   - log binding, on the default content directories only: a publishable file has a Reviews row
//     (item id, collection, language) in docs/language-review.md.
// Then it prints the publication report: per language in LOCALES ("(disabled)" when not enabled),
// how many Event Summaries, Upcoming notes and Learn Articles are native, fallback or not built.
//
// Directories, as the other checks read them: EVENTS_DIR then LL_EVENTS_DIR (default
// src/content/events), LEARN_DIR then LL_LEARN_DIR (src/content/learn), LL_UPCOMING_DIR
// (src/content/upcoming), LL_PAGES_DIR (src/content/pages); fixed texts are src/content/fixed plus the
// LL_FIXED_DIR overlay (an overlay item without an en/tr file takes it from src/content/fixed as its
// source). The log binding is skipped when a resolved directory differs from the default one
// (fixture content is never logged); see optionsFromEnv.
//
// `node scripts/check-translations.ts --hash path/to/en.md` prints the sha256 to record in a
// translation's `reviewedAgainst` (and its first 12 characters for the review log).
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";
import { LOCALES, isEnabledLocale } from "../src/i18n/locales.ts";
import { eventTextSchema } from "../src/lib/content/event-schemas.ts";
import { isPublishable } from "../src/lib/content/gate.ts";
import { learnTextSchema } from "../src/lib/content/learn-schemas.ts";
import { fixedTextSchema, pageTextSchema } from "../src/lib/content/schemas.ts";
import { notesOf, sourcesOf } from "../src/lib/content/street-rate-lint.ts";
import {
  CITING_COLLECTIONS,
  isTranslation,
  logBindingErrors,
  parseReviewLog,
  publicationReport,
  shortHash,
  sourceHash,
  sourceIntegrityErrors,
  sourceOf,
  stalenessErrors,
  type ReviewedAgainst,
  type TextCollection,
  type TextFile,
} from "../src/lib/content/translation-checks.ts";
import type { ContentLang, TranslationItem } from "../src/lib/content/translation.ts";
import { upcomingTextSchema } from "../src/lib/content/upcoming-schemas.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const at = (p: string): string => join(ROOT, p);
export const DEFAULT_DIRS = {
  events: at("src/content/events"),
  upcoming: at("src/content/upcoming"),
  learn: at("src/content/learn"),
  fixed: at("src/content/fixed"),
  pages: at("src/content/pages"),
} as const;
export const DEFAULT_LOG = at("docs/language-review.md");

const LANGS: readonly string[] = LOCALES.map((l) => l.code);
const FRONTMATTER = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/;

/** Parses YAML the way Astro's content loaders do (core schema, timestamps, merge keys). */
function parseYaml(text: string): unknown {
  const doc = parseDocument(text, { customTags: ["timestamp"], merge: true, schema: "core" });
  if (doc.errors.length > 0) throw doc.errors[0];
  return doc.toJS();
}

const SCHEMAS = {
  events: eventTextSchema,
  upcoming: upcomingTextSchema,
  learn: learnTextSchema,
  fixed: fixedTextSchema,
  pages: pageTextSchema,
} as const;

/** One item directory: its meta.yaml (lenient) and its language files. */
export interface ItemFiles {
  readonly id: string;
  /** Source ids listed in meta.yaml, or undefined when it is missing or not valid YAML. */
  readonly metaIds: ReadonlySet<string> | undefined;
  readonly files: Partial<Record<string, TextFile>>;
}

const isDir = (p: string): boolean => existsSync(p) && !lstatSync(p).isSymbolicLink() && lstatSync(p).isDirectory();
const isFile = (p: string): boolean => existsSync(p) && !lstatSync(p).isSymbolicLink() && lstatSync(p).isFile();
const display = (p: string): string => relative(ROOT, p) || p;

/** The reader-facing text fields of a parsed frontmatter that the source hash covers. */
function textFields(data: Record<string, unknown>): Pick<TextFile, "title" | "description" | "notes"> {
  const notes = notesOf(data);
  return {
    ...(typeof data.title === "string" ? { title: data.title } : {}),
    ...(typeof data.description === "string" ? { description: data.description } : {}),
    ...(notes.length > 0 ? { notes } : {}),
  };
}

/**
 * Reads every `{id}/meta.yaml` + `{id}/{lang}.md` under `dir`. A leading BOM is ignored. An `ar`/`ru`
 * file without parseable frontmatter is reported in `errors` (it could otherwise dodge every check);
 * other malformed parts are left to the other checks.
 */
export function readCollection(dir: string, collection: TextCollection, errors: string[] = []): ItemFiles[] {
  if (!isDir(dir)) return [];
  const items: ItemFiles[] = [];
  for (const id of readdirSync(dir).sort()) {
    const itemDir = join(dir, id);
    if (id.startsWith(".") || !isDir(itemDir)) continue;
    let meta: Record<string, unknown> = {};
    let metaIds: Set<string> | undefined;
    const metaFile = join(itemDir, "meta.yaml");
    if (isFile(metaFile)) {
      try {
        const parsed = parseYaml(readFileSync(metaFile, "utf8"));
        if (typeof parsed === "object" && parsed !== null) meta = parsed as Record<string, unknown>;
        metaIds = new Set(sourcesOf(parsed).flatMap((s) => {
          const id = (s as Record<string, unknown>).id;
          return typeof id === "string" ? [id] : [];
        }));
      } catch {
        metaIds = undefined;
      }
    }
    const gateMeta = { requiresLegal: meta.requiresLegal === true, legalReviewed: meta.legalReviewed === true };
    const files: Partial<Record<string, TextFile>> = {};
    for (const lang of LANGS) {
      const full = join(itemDir, `${lang}.md`);
      if (!isFile(full)) continue;
      const fm = FRONTMATTER.exec(readFileSync(full, "utf8"));
      const translation = isTranslation({ lang });
      if (!fm) {
        if (translation) errors.push(`${display(full)}: missing or malformed frontmatter (--- … ---); a translation cannot be checked without it`);
        continue;
      }
      let data: Record<string, unknown> = {};
      let publishable = false;
      let reviewedAgainst: ReviewedAgainst | undefined;
      try {
        const parsed = parseYaml(fm[1] ?? "");
        if (typeof parsed === "object" && parsed !== null) data = parsed as Record<string, unknown>;
        const result = SCHEMAS[collection].safeParse(parsed);
        if (result.success) {
          // The file's own legal flags too (Story 7.7 fixed/pages, Story 7.11 D3 Learn).
          publishable = isPublishable(result.data, gateMeta);
          reviewedAgainst = result.data.reviewedAgainst;
        }
      } catch (e) {
        if (translation) {
          errors.push(`${display(full)}: frontmatter is not valid YAML (${(e as Error).message}); a translation cannot be checked without it`);
          continue;
        }
        publishable = false;
      }
      files[lang] = {
        collection,
        id,
        lang,
        path: display(full),
        ...textFields(data),
        body: fm[2] ?? "",
        publishable,
        ...(reviewedAgainst ? { reviewedAgainst } : {}),
      };
    }
    items.push({ id, metaIds, files });
  }
  return items;
}

export interface TranslationCheckOptions {
  readonly eventsDir?: string;
  readonly upcomingDir?: string;
  readonly learnDir?: string;
  readonly fixedDir?: string;
  /** The LL_FIXED_DIR overlay; its items replace those of `fixedDir` with the same id. */
  readonly fixedOverlayDir?: string;
  readonly pagesDir?: string;
  /** The review log to bind publishable translations to, or null to skip the binding. */
  readonly logFile?: string | null;
}

export interface TranslationCheckResult {
  readonly errors: string[];
  readonly report: string[];
}

const asItem = (files: Partial<Record<string, TextFile>>): TranslationItem => {
  const item: Partial<Record<ContentLang, { publishable: boolean }>> = {};
  for (const [lang, file] of Object.entries(files)) if (file) item[lang as ContentLang] = { publishable: file.publishable };
  return item;
};

/** Every translation-check error, plus the publication report lines. */
export function checkTranslations(options: TranslationCheckOptions = {}): TranslationCheckResult {
  const {
    eventsDir = DEFAULT_DIRS.events,
    upcomingDir = DEFAULT_DIRS.upcoming,
    learnDir = DEFAULT_DIRS.learn,
    fixedDir = DEFAULT_DIRS.fixed,
    fixedOverlayDir,
    pagesDir = DEFAULT_DIRS.pages,
    logFile = DEFAULT_LOG,
  } = options;
  const errors: string[] = [];
  const events = readCollection(eventsDir, "events", errors);
  const upcoming = readCollection(upcomingDir, "upcoming", errors);
  const learn = readCollection(learnDir, "learn", errors);
  const pages = readCollection(pagesDir, "pages", errors);
  const fixedOverlay = fixedOverlayDir ? readCollection(fixedOverlayDir, "fixed", errors) : [];
  const overlayIds = new Set(fixedOverlay.map((i) => i.id));
  const baseErrors: string[] = [];
  const fixedAll = readCollection(fixedDir, "fixed", baseErrors);
  const baseById = new Map(fixedAll.map((i) => [i.id, i]));
  // An overlay item replaces the base item of its id, so the base one is not checked (nor its read
  // errors reported), but its en/tr files still serve as the overlay's sources.
  const fixedBase = fixedAll.filter((i) => !overlayIds.has(i.id));
  errors.push(...baseErrors.filter((e) => ![...overlayIds].some((id) => e.includes(`/${id}/`))));

  /** [item, the files its translations' sources are looked up in]. */
  const checked: [ItemFiles, Partial<Record<string, TextFile>>][] = [
    ...[...events, ...upcoming, ...learn, ...pages, ...fixedBase].map((i): [ItemFiles, Partial<Record<string, TextFile>>] => [i, i.files]),
    // An overlay item's source is its own en/tr file, else the real one in src/content/fixed.
    ...fixedOverlay.map((i): [ItemFiles, Partial<Record<string, TextFile>>] => [i, { ...baseById.get(i.id)?.files, ...i.files }]),
  ];
  const translations: TextFile[] = [];
  for (const [item, sources] of checked) {
    for (const file of Object.values(item.files)) {
      if (!file || !isTranslation(file)) continue;
      translations.push(file);
      if (CITING_COLLECTIONS.includes(file.collection)) {
        errors.push(...sourceIntegrityErrors(file, sourceOf(file, sources), item.metaIds));
      }
      errors.push(...stalenessErrors(file, sources));
    }
  }

  if (logFile !== null) {
    const rows = isFile(logFile) ? parseReviewLog(readFileSync(logFile, "utf8")) : [];
    const needed = translations.filter((f) => f.publishable);
    if (needed.length > 0 && !isFile(logFile)) errors.push(`${display(logFile)}: missing (the translation review log)`);
    else errors.push(...logBindingErrors(translations, rows, display(logFile)));
  }

  const report = publicationReport(
    [
      { label: "Event Summaries", items: events.map((i) => asItem(i.files)) },
      { label: "Upcoming notes", items: upcoming.map((i) => asItem(i.files)) },
      { label: "Learn Articles", items: learn.map((i) => asItem(i.files)) },
    ],
    LOCALES.map((l) => ({ code: l.code, enabled: isEnabledLocale(l.code) })),
  );
  return { errors, report };
}

const isMain = (() => {
  try {
    return realpathSync(process.argv[1] ?? "") === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

/** The env vars that may point a collection at another directory. */
export const DIR_ENV_VARS = ["EVENTS_DIR", "LL_EVENTS_DIR", "LEARN_DIR", "LL_LEARN_DIR", "LL_UPCOMING_DIR", "LL_FIXED_DIR", "LL_PAGES_DIR"];

/**
 * The check options for an environment, resolved as the other checks resolve their dirs. The
 * review-log binding (D4) is skipped only when a resolved directory differs from the default one
 * (an LL_FIXED_DIR overlay counts unless it is src/content/fixed itself).
 */
export function optionsFromEnv(env: Readonly<Record<string, string | undefined>>): TranslationCheckOptions & { overridden: boolean } {
  const eventsDir = env.EVENTS_DIR || env.LL_EVENTS_DIR || DEFAULT_DIRS.events;
  const upcomingDir = env.LL_UPCOMING_DIR || DEFAULT_DIRS.upcoming;
  const learnDir = env.LEARN_DIR || env.LL_LEARN_DIR || DEFAULT_DIRS.learn;
  const pagesDir = env.LL_PAGES_DIR || DEFAULT_DIRS.pages;
  const overlay = env.LL_FIXED_DIR && resolve(ROOT, env.LL_FIXED_DIR) !== resolve(DEFAULT_DIRS.fixed) ? env.LL_FIXED_DIR : undefined;
  const differs = (dir: string, def: string): boolean => resolve(ROOT, dir) !== resolve(def);
  const overridden =
    overlay !== undefined ||
    differs(eventsDir, DEFAULT_DIRS.events) ||
    differs(upcomingDir, DEFAULT_DIRS.upcoming) ||
    differs(learnDir, DEFAULT_DIRS.learn) ||
    differs(pagesDir, DEFAULT_DIRS.pages);
  return {
    eventsDir,
    upcomingDir,
    learnDir,
    fixedDir: DEFAULT_DIRS.fixed,
    ...(overlay !== undefined ? { fixedOverlayDir: overlay } : {}),
    pagesDir,
    logFile: overridden ? null : DEFAULT_LOG,
    overridden,
  };
}

/** The source hash of one `{lang}.md` file (for `--hash`): title, description, correction notes and body. */
export function hashOfFile(file: string): string {
  const raw = readFileSync(file, "utf8");
  const fm = FRONTMATTER.exec(raw);
  const parsed = fm ? parseYaml(fm[1] ?? "") : {};
  const data = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  const fields = textFields(data);
  return sourceHash(fields.title, fm ? (fm[2] ?? "") : raw.replace(/^\uFEFF/, ""), { description: fields.description, notes: fields.notes });
}

if (isMain) {
  const hashAt = process.argv.indexOf("--hash");
  if (hashAt >= 0) {
    const file = process.argv[hashAt + 1];
    if (!file || !isFile(file)) {
      console.error("check-translations --hash: name an existing {lang}.md file");
      process.exit(1);
    }
    const hash = hashOfFile(file);
    console.log(`${hash}  (log: ${shortHash(hash)})`);
    process.exit(0);
  }
  const { overridden, ...options } = optionsFromEnv(process.env);
  const { errors, report } = checkTranslations(options);
  console.log("check-translations: publication report (per language: native, fallback, not built)");
  for (const line of report) console.log(`  ${line}`);
  if (errors.length > 0) {
    console.error(`check-translations: ${errors.length} problem(s)`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log(overridden ? "check-translations: ok (directory override: review-log binding skipped)" : "check-translations: ok");
}
