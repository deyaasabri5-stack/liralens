#!/usr/bin/env node
// Content and source integrity audit (Story 8.9, D2), run by `npm run lint` and `npm run build` next
// to the other check-* scripts. It reads every Event, Upcoming note, Learn Article, fixed text and
// trust page, plus the four UI locale files src/i18n/{tr,en,ar,ru}.json, and runs
// src/lib/content/content-audit.ts over them:
//   a. every published language file (the site's own gate) has factChecked, languageReviewed and,
//      where required, legalReviewed set to true in its raw YAML;
//   b. every published Event Summary has an official source first and a news source, and its news
//      sources carry only a title and outlet;
//   c. the editorial lint over every text (published or not) and every UI string, with only the
//      documented exemptions (LINT_EXEMPTIONS);
//   d. a summary: published counts per collection and language, Event Marker count and year span.
// Any error exits 1, each naming the file, line or key, language and phrase.
//
// Directories, as the other checks read them: EVENTS_DIR then LL_EVENTS_DIR (default
// src/content/events), LL_UPCOMING_DIR (src/content/upcoming), LEARN_DIR then LL_LEARN_DIR
// (src/content/learn), LL_PAGES_DIR (src/content/pages), LL_I18N_DIR (src/i18n); fixed texts are
// src/content/fixed plus the LL_FIXED_DIR overlay (an overlay item replaces the src/content/fixed item
// of its id in the published set, as in the site; both are linted). Defaults resolve from this file,
// so the working directory does not matter.
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";
import { LOCALES } from "../src/i18n/locales.ts";
import {
  auditContent,
  formatSummary,
  type Collection,
  type ContentInput,
  type RawItem,
  type RawTextFile,
  type RawUiFile,
} from "../src/lib/content/content-audit.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const at = (p: string): string => join(ROOT, p);
export const DEFAULT_CONTENT_DIRS = {
  events: at("src/content/events"),
  upcoming: at("src/content/upcoming"),
  learn: at("src/content/learn"),
  fixed: at("src/content/fixed"),
  pages: at("src/content/pages"),
  i18n: at("src/i18n"),
} as const;

const FRONTMATTER = /^﻿?---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/;

/** Parses YAML the way Astro's content loaders do (core schema, timestamps, merge keys). */
function parseYaml(text: string): unknown {
  const doc = parseDocument(text, { customTags: ["timestamp"], merge: true, schema: "core" });
  if (doc.errors.length > 0) throw doc.errors[0];
  return doc.toJS();
}

/** A path for messages: relative to the repository when inside it. */
const show = (p: string): string => {
  const rel = relative(ROOT, resolve(p));
  return rel.startsWith("..") ? p : rel;
};

const isDir = (p: string): boolean => existsSync(p) && !lstatSync(p).isSymbolicLink() && lstatSync(p).isDirectory();
const isFile = (p: string): boolean => existsSync(p) && !lstatSync(p).isSymbolicLink() && lstatSync(p).isFile();

function readTextFile(path: string, lang: string): RawTextFile {
  const raw = readFileSync(path, "utf8");
  const fm = FRONTMATTER.exec(raw);
  let frontmatter: unknown;
  try {
    frontmatter = fm ? parseYaml(fm[1] ?? "") : undefined;
  } catch {
    frontmatter = undefined; // the collection's own check reports it
  }
  const body = fm ? (fm[2] ?? "") : raw;
  const bodyLine = fm ? raw.slice(0, raw.length - body.length).split(/\r?\n/).length : 1;
  return { lang, path: show(path), raw, frontmatter, body, bodyLine };
}

/** Every item directory `{id}/` under `dir` (missing directory: none). Invalid files are left to the collection checks. */
export function readCollection(dir: string, collection: Collection): RawItem[] {
  if (!isDir(dir)) return [];
  const langs: readonly string[] = LOCALES.map((l) => l.code);
  const items: RawItem[] = [];
  for (const id of readdirSync(dir).sort()) {
    const itemDir = join(dir, id);
    if (id.startsWith(".") || !isDir(itemDir)) continue;
    const metaFile = join(itemDir, "meta.yaml");
    let meta: unknown;
    if (isFile(metaFile)) {
      try {
        meta = parseYaml(readFileSync(metaFile, "utf8"));
      } catch {
        meta = undefined;
      }
    }
    const files: RawTextFile[] = [];
    for (const file of readdirSync(itemDir).sort()) {
      const lang = /^([^.]+)\.md$/.exec(file)?.[1];
      if (lang === undefined || !langs.includes(lang) || !isFile(join(itemDir, file))) continue;
      files.push(readTextFile(join(itemDir, file), lang));
    }
    items.push({ collection, id, metaPath: show(metaFile), meta, files });
  }
  return items;
}

/**
 * The UI locale file of every LOCALES language under `dir`. A missing or unreadable file is a
 * problem (named with its path), never skipped.
 */
export function readUiFiles(dir: string): { files: RawUiFile[]; problems: string[] } {
  const files: RawUiFile[] = [];
  const problems: string[] = [];
  for (const { code } of LOCALES) {
    const path = join(dir, `${code}.json`);
    if (!isFile(path)) {
      problems.push(`${show(path)}: missing (the UI strings of locale "${code}" must exist to be linted)`);
      continue;
    }
    try {
      const messages = JSON.parse(readFileSync(path, "utf8")) as unknown;
      if (typeof messages !== "object" || messages === null || Array.isArray(messages)) {
        problems.push(`${show(path)}: not a JSON object of UI strings`);
        continue;
      }
      files.push({ lang: code, path: show(path), messages: messages as Record<string, unknown> });
    } catch (e) {
      problems.push(`${show(path)}: not valid JSON (${(e as Error).message})`);
    }
  }
  return { files, problems };
}

export interface ContentDirs {
  readonly events: string;
  readonly upcoming: string;
  readonly learn: string;
  readonly fixed: string;
  /** The LL_FIXED_DIR overlay, or `null`/absent for none. */
  readonly fixedOverlay?: string | null;
  readonly pages: string;
  readonly i18n: string;
}

/** Reads every collection and the UI strings into the audit's input. */
export function readContent(dirs: ContentDirs): ContentInput {
  const overlay = dirs.fixedOverlay && resolve(dirs.fixedOverlay) !== resolve(dirs.fixed) ? readCollection(dirs.fixedOverlay, "fixed") : [];
  const overlaid = new Set(overlay.map((i) => i.id));
  const fixed = readCollection(dirs.fixed, "fixed").map((i) => (overlaid.has(i.id) ? { ...i, replaced: true } : i));
  const ui = readUiFiles(dirs.i18n);
  return {
    items: [
      ...readCollection(dirs.events, "events"),
      ...readCollection(dirs.upcoming, "upcoming"),
      ...readCollection(dirs.learn, "learn"),
      ...fixed,
      ...overlay,
      ...readCollection(dirs.pages, "pages"),
    ],
    ui: ui.files,
    problems: ui.problems,
  };
}

/** The directories from the environment, as the other check scripts and the build read them. */
export function dirsFromEnv(env: NodeJS.ProcessEnv = process.env): ContentDirs {
  return {
    events: env.EVENTS_DIR || env.LL_EVENTS_DIR || DEFAULT_CONTENT_DIRS.events,
    upcoming: env.LL_UPCOMING_DIR || DEFAULT_CONTENT_DIRS.upcoming,
    learn: env.LEARN_DIR || env.LL_LEARN_DIR || DEFAULT_CONTENT_DIRS.learn,
    fixed: DEFAULT_CONTENT_DIRS.fixed,
    fixedOverlay: env.LL_FIXED_DIR || null,
    pages: env.LL_PAGES_DIR || DEFAULT_CONTENT_DIRS.pages,
    i18n: env.LL_I18N_DIR || DEFAULT_CONTENT_DIRS.i18n,
  };
}

const isMain = (() => {
  try {
    return realpathSync(process.argv[1] ?? "") === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  const { errors, summary } = auditContent(readContent(dirsFromEnv()));
  console.log("check-content: published content");
  for (const line of formatSummary(summary)) console.log(line);
  if (errors.length > 0) {
    console.error(`check-content: ${errors.length} problem(s)`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log("check-content: ok");
}
