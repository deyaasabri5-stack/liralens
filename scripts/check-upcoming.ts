#!/usr/bin/env node
// Upcoming Event note check (Story 4.2), run by `npm run lint` and `npm run build` right after
// check-events. For every src/content/upcoming/{id}/ it validates meta.yaml and each {lang}.md
// against the strict schemas (src/lib/content/upcoming-schemas.ts: no `date` key anywhere, dates come
// only from data/calendar/events.json), then the per-file rules (src/lib/content/upcoming.ts:
// official source first, 1–3 sentences, citations, the no-prediction lint on every file, draft or
// not, and no published file in a language without a word list). It also lints every `Calendar.*`
// and `Ahead.*` UI string (and `Home.comingUp*`) in each src/i18n/{lang}.json with lintUpcomingText.
//
// Street-rate lint (Story 6.8): no note title, body or meta.yaml source title/outlet may give a street-rate figure for a
// restricted currency (src/lib/content/street-rate-lint.ts), reported as `{id}/{file}:{line}: …`.
//
// Then it joins the notes to data/calendar/events.json, with today = todayIstanbul(buildNow()):
//   - a calendar entry dated today or later with no TR or EN note file at all: error;
//   - such an entry whose TR/EN files are all unpublished drafts: warning here (D1), and an error in
//     `npm run check:launch` (upcomingLaunchErrors below);
//   - a note folder whose id is not in the calendar: warning;
//   - a missing or invalid events.json: error.
// Errors are listed as `id/file: message`; any error exits 1.
//
// LL_UPCOMING_DIR overrides the notes directory (default src/content/upcoming), LL_DATA_DIR the data
// directory (default data), LL_I18N_DIR the locale JSON directory (default src/i18n) and
// LL_BUILD_NOW the clock. Defaults resolve from this file, so the working directory does not matter.
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";
import { todayIstanbul } from "../src/lib/analytics/freshness.ts";
import { hasUpcomingWordList, lintUpcomingText } from "../src/lib/content/editorial-lint.ts";
import { KEBAB_ID } from "../src/lib/content/event-schemas.ts";
import { isPublishable } from "../src/lib/content/gate.ts";
import { lintStreetRateFile, lintStreetRateMeta, sourcesOf } from "../src/lib/content/street-rate-lint.ts";
import { upcomingNoteChecks, upcomingSourceErrors } from "../src/lib/content/upcoming.ts";
import { UPCOMING_LANGS, upcomingMetaSchema, upcomingTextSchema, type UpcomingMeta } from "../src/lib/content/upcoming-schemas.ts";
import { buildNow, parseDataFile } from "../src/lib/data/load.ts";
import type { UpcomingCalendarFile } from "../src/lib/data/schemas.ts";

export const DEFAULT_UPCOMING_DIR = fileURLToPath(new URL("../src/content/upcoming", import.meta.url));
export const DEFAULT_DATA_DIR = fileURLToPath(new URL("../data", import.meta.url));
export const DEFAULT_I18N_DIR = fileURLToPath(new URL("../src/i18n", import.meta.url));

/** The languages a future calendar entry needs a note in (at least one of them). */
const REQUIRED_LANGS = ["tr", "en"] as const;
/** i18n keys linted as What's Ahead UI strings, plus the Home "Coming up" teaser (Story 4.6). */
const UI_KEY = /^(?:(?:Calendar|Ahead)\.|Home\.comingUp)/;

/** Parses YAML the way Astro's content loaders do (core schema, timestamps, merge keys). */
function parseYaml(text: string): unknown {
  const doc = parseDocument(text, { customTags: ["timestamp"], merge: true, schema: "core" });
  if (doc.errors.length > 0) throw doc.errors[0];
  return doc.toJS();
}

const issuesOf = (issues: readonly { path: readonly PropertyKey[]; message: string }[]): string[] =>
  issues.map((i) => `${i.path.map(String).join(".") || "(root)"}: ${i.message}`);

/** One note folder: which language files exist and whether each is publishable. */
export interface UpcomingNoteState {
  /** Language → publishable, for every valid-looking `{lang}.md` (an invalid frontmatter counts as unpublished). */
  readonly langs: Map<string, boolean>;
}

export interface UpcomingCheckOptions {
  readonly upcomingDir?: string;
  readonly dataDir?: string;
  /** The locale JSON directory; `null` skips the UI-string lint. */
  readonly i18nDir?: string | null;
  /** Istanbul today, `YYYY-MM-DD` (default: todayIstanbul(buildNow())). */
  readonly today?: string;
}

export interface UpcomingCheckResult {
  readonly errors: string[];
  readonly warnings: string[];
  /** The launch-blocking problems: future entries with no publishable TR/EN note, or no calendar. */
  readonly launch: string[];
}

function checkNoteDir(id: string, noteDir: string, errors: string[]): UpcomingNoteState {
  const err = (file: string, message: string): void => {
    errors.push(file ? `${id}/${file}: ${message}` : `${id}: ${message}`);
  };
  const langs = new Map<string, boolean>();
  if (!KEBAB_ID.test(id)) err("", `note id "${id}" is not a kebab-case calendar id (e.g. tcmb-decision-2026-12-10)`);

  const files = readdirSync(noteDir).filter((f) => !f.startsWith("."));
  let meta: UpcomingMeta | undefined;
  if (files.includes("meta.yaml") && lstatSync(join(noteDir, "meta.yaml")).isSymbolicLink()) {
    err("meta.yaml", "symlink not allowed");
  } else if (!files.includes("meta.yaml")) {
    err("meta.yaml", "missing");
  } else {
    try {
      const metaRaw = readFileSync(join(noteDir, "meta.yaml"), "utf8");
      const parsedMeta = parseYaml(metaRaw);
      // Street-rate lint (Story 6.8): the source titles and outlets the page renders.
      errors.push(...lintStreetRateMeta(`${id}/meta.yaml`, metaRaw, sourcesOf(parsedMeta)));
      const result = upcomingMetaSchema.safeParse(parsedMeta);
      if (result.success) meta = result.data;
      else for (const issue of issuesOf(result.error.issues)) err("meta.yaml", issue);
    } catch (e) {
      err("meta.yaml", `not valid YAML (${(e as Error).message})`);
    }
  }
  if (meta) for (const m of upcomingSourceErrors(meta)) err("meta.yaml", m);

  for (const file of files) {
    if (file === "meta.yaml") continue;
    const full = join(noteDir, file);
    if (lstatSync(full).isSymbolicLink()) {
      err(file, "symlink not allowed");
      continue;
    }
    const lang = /^([^.]+)\.md$/.exec(file)?.[1];
    if (lstatSync(full).isDirectory() || lang === undefined || !UPCOMING_LANGS.includes(lang)) {
      err(file, `unexpected file; a note holds meta.yaml and {lang}.md files (${UPCOMING_LANGS.join(", ")}) only, no MDX`);
      continue;
    }
    langs.set(lang, false);
    const raw = readFileSync(full, "utf8");
    const fm = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(raw);
    if (!fm) {
      err(file, "missing frontmatter (title, factChecked, languageReviewed)");
      continue;
    }
    const body = fm[2] ?? "";
    let title = "";
    let publishable = false;
    try {
      const result = upcomingTextSchema.safeParse(parseYaml(fm[1] ?? ""));
      if (result.success) {
        title = result.data.title;
        publishable = isPublishable(result.data, { requiresLegal: false, legalReviewed: false });
      } else for (const issue of issuesOf(result.error.issues)) err(file, `frontmatter ${issue}`);
    } catch (e) {
      err(file, `frontmatter is not valid YAML (${(e as Error).message})`);
    }
    langs.set(lang, publishable);
    // Street-rate lint (Story 6.8), on every file whatever its review flags.
    errors.push(...lintStreetRateFile(`${id}/${file}`, raw, body, { title: title === "" ? undefined : title }));
    for (const m of upcomingNoteChecks({ lang, title, body, publishable }, meta)) err(file, m);
  }
  if (langs.size === 0) err("", "has no {lang}.md text");
  return { langs };
}

/** Reads and validates the note folders under `upcomingDir`, recording problems in `errors`. */
export function readUpcomingNotes(upcomingDir: string, errors: string[]): Map<string, UpcomingNoteState> {
  const notes = new Map<string, UpcomingNoteState>();
  if (!existsSync(upcomingDir) || !lstatSync(upcomingDir).isDirectory()) return notes;
  for (const entry of readdirSync(upcomingDir).sort()) {
    if (entry.startsWith(".")) continue;
    const full = join(upcomingDir, entry);
    if (lstatSync(full).isSymbolicLink() || !lstatSync(full).isDirectory()) {
      errors.push(`${entry}: unexpected file in ${upcomingDir}; each note is a directory {id}/`);
      continue;
    }
    notes.set(entry, checkNoteDir(entry, full, errors));
  }
  return notes;
}

/** Lints every `Calendar.*` / `Ahead.*` string in each `{lang}.json` under `i18nDir`. */
function lintUiStrings(i18nDir: string, errors: string[], warnings: string[]): void {
  if (!existsSync(i18nDir)) return;
  for (const lang of UPCOMING_LANGS) {
    const file = join(i18nDir, `${lang}.json`);
    if (!existsSync(file)) continue;
    let messages: unknown;
    try {
      messages = JSON.parse(readFileSync(file, "utf8"));
    } catch (e) {
      errors.push(`${lang}.json: not valid JSON (${(e as Error).message})`);
      continue;
    }
    if (typeof messages !== "object" || messages === null) continue;
    const keys = Object.entries(messages).filter(([k, v]) => UI_KEY.test(k) && typeof v === "string");
    if (keys.length > 0 && !hasUpcomingWordList(lang)) {
      warnings.push(`check-upcoming: ${lang}.json: no word list for ${lang}; Calendar.*/Ahead.* strings checked for "!" and numbers only`);
    }
    for (const [key, value] of keys) {
      for (const h of lintUpcomingText(value as string, lang)) {
        errors.push(`${lang}.json: ${key}: no-prediction lint: ${h.rule}: "${h.match}"`);
      }
    }
  }
}

/** Every problem with the Upcoming Event notes, the UI strings and their join to the calendar. */
export function checkUpcoming(options: UpcomingCheckOptions = {}): UpcomingCheckResult {
  const {
    upcomingDir = DEFAULT_UPCOMING_DIR,
    dataDir = DEFAULT_DATA_DIR,
    i18nDir = DEFAULT_I18N_DIR,
    today = todayIstanbul(buildNow()),
  } = options;
  const errors: string[] = [];
  const warnings: string[] = [];
  const launch: string[] = [];

  const notes = readUpcomingNotes(upcomingDir, errors);
  if (i18nDir !== null) lintUiStrings(i18nDir, errors, warnings);

  const calendarFile = join(dataDir, "calendar", "events.json");
  let calendar: UpcomingCalendarFile | undefined;
  if (!existsSync(calendarFile)) {
    const m = `${calendarFile}: missing (the Upcoming Event calendar, Story 4.1)`;
    errors.push(m);
    launch.push(m);
  } else {
    try {
      calendar = parseDataFile("calendar/events.json", readFileSync(calendarFile, "utf8"), calendarFile) as UpcomingCalendarFile;
    } catch (e) {
      errors.push((e as Error).message);
      launch.push((e as Error).message);
    }
  }

  if (calendar) {
    const ids = new Set(calendar.map((e) => e.id));
    for (const entry of calendar) {
      if (entry.date < today) continue;
      const langs = notes.get(entry.id)?.langs;
      const present = REQUIRED_LANGS.filter((l) => langs?.has(l));
      if (present.length === 0) {
        const m = `${entry.id}: calendar entry on ${entry.date} has no "why it matters" note: add ${join(upcomingDir, entry.id)}/tr.md or en.md`;
        errors.push(m);
        launch.push(m);
      } else if (!present.some((l) => langs?.get(l) === true)) {
        warnings.push(`check-upcoming: ${entry.id}: unpublished — no TR or EN note has both review flags true yet (check:launch fails until one does)`);
        launch.push(`upcoming note "${entry.id}" (${entry.date}) has no published TR or EN text: fact-check and language-review ${join(upcomingDir, entry.id)}/`);
      }
    }
    for (const id of notes.keys()) {
      if (!ids.has(id)) warnings.push(`check-upcoming: ${id}: note has no calendar entry in ${calendarFile}`);
    }
  }
  return { errors, warnings, launch };
}

/** The launch-blocking Upcoming Event problems (used by scripts/check-launch.ts). */
export function upcomingLaunchErrors(options: Omit<UpcomingCheckOptions, "i18nDir"> = {}): string[] {
  return checkUpcoming({ ...options, i18nDir: null }).launch;
}

const isMain = (() => {
  try {
    return realpathSync(process.argv[1] ?? "") === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  const { errors, warnings } = checkUpcoming({
    upcomingDir: process.env.LL_UPCOMING_DIR || DEFAULT_UPCOMING_DIR,
    dataDir: process.env.LL_DATA_DIR || DEFAULT_DATA_DIR,
    i18nDir: process.env.LL_I18N_DIR || DEFAULT_I18N_DIR,
  });
  for (const w of warnings) console.warn(w);
  if (errors.length > 0) {
    console.error(`check-upcoming: ${errors.length} problem(s)`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log("check-upcoming: ok");
}
