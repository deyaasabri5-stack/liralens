#!/usr/bin/env node
// Event content check (Story 2.4), run by `npm run lint` and `npm run build`. For every
// src/content/events/{id}/ it validates meta.yaml and each {lang}.md against the strict schemas
// (src/lib/content/event-schemas.ts), then the cross-file rules (src/lib/content/event-checks.ts:
// sources, citations, rateDate) and the editorial lint (src/lib/content/editorial-lint.ts) on each
// title and body. All errors are collected, each naming the Event id and file; any error exits 1.
// Corrections (Story 3.8): every correction date is on or before today (Istanbul, LL_BUILD_NOW when
// set), every note id is in meta.yaml, and a published language file has a note for every correction.
// Street-rate lint (Story 6.8): no title, correction note, body or meta.yaml source title/outlet may give a street-rate figure for a restricted
// currency (src/lib/content/street-rate-lint.ts), reported as `{id}/{file}:{line}: …`.
// A rateDate that cannot be verified (no calendar year and no rates/USD.json) prints a warning only.
//
// EVENTS_DIR overrides the events directory (default src/content/events); LL_DATA_DIR the data
// directory (default data). A missing or empty events directory passes.
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseDocument } from "yaml";
import { todayIstanbul } from "../src/lib/analytics/freshness.ts";
import { blankQuotedSourceLinks, declaredSourceTitles } from "../src/lib/content/content-audit.ts";
import { correctionErrors } from "../src/lib/content/corrections.ts";
import { lintEventText } from "../src/lib/content/editorial-lint.ts";
import { checkCitations, checkRateDate, checkSources, type CalendarEntry } from "../src/lib/content/event-checks.ts";
import { EVENT_LANGS, KEBAB_ID, eventMetaSchema, eventTextSchema, type EventMeta } from "../src/lib/content/event-schemas.ts";
import { isPublishable } from "../src/lib/content/gate.ts";
import { lintStreetRateFile, lintStreetRateMeta, notesOf, sourcesOf } from "../src/lib/content/street-rate-lint.ts";
import { buildNow, dataDir, parseDataFile } from "../src/lib/data/load.ts";
import type { RatesFile } from "../src/lib/data/schemas.ts";

const eventsDir = process.env.EVENTS_DIR || "src/content/events";
const dir = dataDir();
/** Istanbul "today" by the build's clock (LL_BUILD_NOW in the fixture build): no correction may be dated later. */
const today = todayIstanbul(buildNow());
const errors: string[] = [];
const warnings: string[] = [];

/** Parses YAML the way Astro's content loaders do (core schema, timestamps, merge keys). */
function parseYaml(text: string): unknown {
  const doc = parseDocument(text, { customTags: ["timestamp"], merge: true, schema: "core" });
  if (doc.errors.length > 0) throw doc.errors[0];
  return doc.toJS();
}

const issuesOf = (issues: readonly { path: readonly PropertyKey[]; message: string }[]): string[] =>
  issues.map((i) => `${i.path.map(String).join(".") || "(root)"}: ${i.message}`);

/** Reads and validates an optional data file; records an error and returns `undefined` when invalid. */
function readData<T>(rel: string): T | null | undefined {
  const file = join(dir, ...rel.split("/"));
  if (!existsSync(file)) return null;
  try {
    return parseDataFile(rel, readFileSync(file, "utf8"), file) as T;
  } catch (err) {
    errors.push((err as Error).message);
    return undefined;
  }
}

/** `dates` null: a data file is invalid (already reported), so the rateDate check is not run. */
interface RateData {
  readonly calendar: readonly CalendarEntry[] | null;
  readonly usdDates: readonly string[] | null;
}

function checkEvent(id: string, eventDir: string, dates: RateData | null): void {
  const err = (file: string, message: string): void => {
    errors.push(file ? `${id}/${file}: ${message}` : `${id}: ${message}`);
  };
  if (!KEBAB_ID.test(id)) err("", `Event id "${id}" is not kebab-case (e.g. 2018-08-currency-crisis)`);

  const files = readdirSync(eventDir).filter((f) => !f.startsWith("."));
  let meta: EventMeta | undefined;
  if (files.includes("meta.yaml") && lstatSync(join(eventDir, "meta.yaml")).isSymbolicLink()) {
    err("meta.yaml", "symlink not allowed");
  } else if (!files.includes("meta.yaml")) {
    err("meta.yaml", "missing");
  } else {
    try {
      const metaRaw = readFileSync(join(eventDir, "meta.yaml"), "utf8");
      const parsedMeta = parseYaml(metaRaw);
      // Street-rate lint (Story 6.8): the source titles and outlets the page renders.
      errors.push(...lintStreetRateMeta(`${id}/meta.yaml`, metaRaw, sourcesOf(parsedMeta)));
      const result = eventMetaSchema.safeParse(parsedMeta);
      if (result.success) meta = result.data;
      else for (const issue of issuesOf(result.error.issues)) err("meta.yaml", issue);
    } catch (e) {
      err("meta.yaml", `not valid YAML (${(e as Error).message})`);
    }
  }

  if (meta) {
    for (const m of checkSources(meta)) err("meta.yaml", m);
    if (dates) {
      const rate = checkRateDate(meta, { ...dates, usdFile: join(dir, "rates", "USD.json") });
      if (Array.isArray(rate)) for (const m of rate) err("meta.yaml", m);
      else warnings.push(`check-events: ${id}: rateDate not verified — ${rate.skipped}`);
    }
  }

  let texts = 0;
  for (const file of files) {
    if (file === "meta.yaml") continue;
    const full = join(eventDir, file);
    if (lstatSync(full).isSymbolicLink()) {
      err(file, "symlink not allowed");
      continue;
    }
    const lang = /^([^.]+)\.md$/.exec(file)?.[1];
    if (lstatSync(full).isDirectory() || lang === undefined || !EVENT_LANGS.includes(lang)) {
      err(file, `unexpected file; an Event holds meta.yaml and {lang}.md files (${EVENT_LANGS.join(", ")}) only, no MDX`);
      continue;
    }
    texts++;
    const raw = readFileSync(full, "utf8");
    const fm = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(raw);
    if (!fm) {
      err(file, "missing frontmatter (title, factChecked, languageReviewed)");
      continue;
    }
    const body = fm[2] ?? "";
    let title: string | undefined;
    let notes: string[] = [];
    try {
      const parsed = parseYaml(fm[1] ?? "");
      notes = notesOf(parsed);
      const result = eventTextSchema.safeParse(parsed);
      if (result.success) {
        title = result.data.title;
        if (meta) {
          const publishable = isPublishable(result.data, { requiresLegal: false, legalReviewed: false });
          const problems = correctionErrors({ meta: meta.corrections, text: result.data.corrections, publishable, today });
          for (const m of problems) err(file, m);
        }
        for (const n of result.data.corrections) {
          for (const h of lintEventText(n.note, lang)) err(file, `correction "${n.id}": editorial lint: ${h.rule}: "${h.match}"`);
        }
      } else for (const issue of issuesOf(result.error.issues)) err(file, `frontmatter ${issue}`);
    } catch (e) {
      err(file, `frontmatter is not valid YAML (${(e as Error).message})`);
    }
    if (body.trim() === "") err(file, "empty body");
    if (meta) for (const m of checkCitations(body, meta)) err(file, m);
    if (title !== undefined) {
      for (const h of lintEventText(title, lang)) err(file, `title: editorial lint: ${h.rule}: "${h.match}"`);
    }
    // A quoted headline of a declared source is not linted (Story 8.9, exemption ii, as check-content).
    for (const h of lintEventText(blankQuotedSourceLinks(body, declaredSourceTitles(meta)), lang)) err(file, `body: editorial lint: ${h.rule}: "${h.match}"`);
    // Street-rate lint (Story 6.8), on every file whatever its review flags.
    errors.push(...lintStreetRateFile(`${id}/${file}`, raw, body, { title }, notes));
  }
  if (texts === 0) err("", "has no {lang}.md text");
}

if (existsSync(eventsDir) && lstatSync(eventsDir).isDirectory()) {
  const calendarFile = readData<readonly CalendarEntry[]>("calendar/tcmb.json");
  const usd = readData<RatesFile>("rates/USD.json");
  const calendar = calendarFile ?? null;
  const usdDates = usd ? usd.filter((r) => r.source === "TCMB_EVDS").map((r) => r.date) : null;
  for (const entry of readdirSync(eventsDir).sort()) {
    if (entry.startsWith(".")) continue;
    const full = join(eventsDir, entry);
    if (lstatSync(full).isSymbolicLink() || !lstatSync(full).isDirectory()) {
      errors.push(`${entry}: unexpected file in ${eventsDir}; each Event is a directory {id}/`);
      continue;
    }
    // A data file that failed validation was already reported: skip only the rateDate check.
    const dates = calendarFile === undefined || usd === undefined ? null : { calendar, usdDates };
    checkEvent(entry, full, dates);
  }
}

for (const w of warnings) console.warn(w);
if (errors.length > 0) {
  console.error(`check-events: ${errors.length} problem(s)`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("check-events: ok");
