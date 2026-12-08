#!/usr/bin/env node
// Learn Article check (Story 6.1), run by `npm run lint`, `npm run build` and the Playwright fixture
// build. For every src/content/learn/{id}/ it validates meta.yaml and each {lang}.md against the
// strict schemas (src/lib/content/learn-schemas.ts), then the citation rules
// (src/lib/content/learn-checks.ts) on each body: every `#src-{id}` names a listed source, every
// listed source is cited in that language, no raw external link (http(s)://, mailto:, `](//`), no
// h1 in the body, site links only as `[text](#page-{key})` with a known key (Story 6.3).
// Corrections: every date on or before today (Istanbul, LL_BUILD_NOW when set), every note id in meta.yaml, and a published language file has a note for every correction.
// The rules run on every language file, whatever its review flags. All errors are collected, each
// naming the Article id and file; any error exits 1.
//
// Every Article's `order` is unique (the Learn index sorts by it).
//
// Charts (Story 6.6): for an Article with at least one publishable language, every
// `meta.charts[].series` has its data file `{LL_DATA_DIR or "data"}/series/{series}.json`. An
// unpublished Article renders no chart, so it is not checked (the real series files are written
// only by the live EVDS pipeline).
//
// Linked Events (Story 6.7), events directory EVENTS_DIR, then LL_EVENTS_DIR, then src/content/events:
// in every language file, each `#page-event-{id}` must name an existing Event directory {id}/ (also in
// drafts). For an Article with at least one publishable language, in each enabled language the
// Article resolves for (resolveTranslation), every Event linked in the text shown must resolve for
// that language too (its {lang}.md review flags, through the same fallback chain), so a published
// Article never links to an unpublished Event Summary.
//
// Editorial lint (Story 7.11, D4): every language file's title, description, correction notes and
// body pass lintEventText (src/lib/content/editorial-lint.ts: no image, long quote, "!", hype word
// or prediction), whatever its review flags, as in check-events.
//
// Per-file legal flag (Story 7.11, D3): an ar/ru file of an Article with `requiresLegal: true` must
// declare its own `requiresLegal: true` (assertOwnLegalFlag), and is publishable only once its own
// `legalReviewed` is true too (isPublishable).
//
// Legal gate and street rates (Story 6.8): the Article `official-vs-street-rates` must set
// `requiresLegal: true` (legalRequirementError), and no title, description, correction note, body
// or meta.yaml source title/outlet may give a
// street-rate figure for a restricted currency (src/lib/content/street-rate-lint.ts), reported as
// `{id}/{file}:{line}: street-rate figure for a restricted currency: "{sentence}"`.
//
// LEARN_DIR overrides the directory, then LL_LEARN_DIR (the directory the build reads), then the
// default src/content/learn. A missing or empty directory passes.
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseDocument } from "yaml";
import { todayIstanbul } from "../src/lib/analytics/freshness.ts";
import { blankQuotedSourceLinks, declaredSourceTitles } from "../src/lib/content/content-audit.ts";
import { correctionErrors } from "../src/lib/content/corrections.ts";
import { lintEventText, stripLinkTargets } from "../src/lib/content/editorial-lint.ts";
import { assertOwnLegalFlag, isPublishable } from "../src/lib/content/gate.ts";
import { eventTextSchema } from "../src/lib/content/event-schemas.ts";
import {
  checkCitations,
  checkNoH1,
  checkPageLinks,
  checkRawLinks,
  checkUnusedSources,
  legalRequirementError,
  linkedEventIds,
} from "../src/lib/content/learn-checks.ts";
import { KEBAB_ID, LEARN_LANGS, learnMetaSchema, learnTextSchema, type LearnMeta } from "../src/lib/content/learn-schemas.ts";
import { enabledLocales } from "../src/i18n/locales.ts";
import { lintStreetRateFile, lintStreetRateMeta, notesOf, sourcesOf } from "../src/lib/content/street-rate-lint.ts";
import { resolveTranslation, type ContentLang, type TranslationItem } from "../src/lib/content/translation.ts";
import { buildNow, dataDir } from "../src/lib/data/load.ts";

const learnDir = process.env.LEARN_DIR || process.env.LL_LEARN_DIR || "src/content/learn";
const eventsDir = process.env.EVENTS_DIR || process.env.LL_EVENTS_DIR || "src/content/events";
/** Istanbul "today" by the build's clock (LL_BUILD_NOW in the fixture build): no correction may be dated later. */
const today = todayIstanbul(buildNow());
const errors: string[] = [];
/** Article ids by `order`, for the uniqueness rule. */
const orders = new Map<number, string[]>();

/** Parses YAML the way Astro's content loaders do (core schema, timestamps, merge keys). */
function parseYaml(text: string): unknown {
  const doc = parseDocument(text, { customTags: ["timestamp"], merge: true, schema: "core" });
  if (doc.errors.length > 0) throw doc.errors[0];
  return doc.toJS();
}

/** True when `{eventsDir}/{id}/` is an Event directory. */
const eventExists = (id: string): boolean => {
  const full = join(eventsDir, id);
  return existsSync(full) && !lstatSync(full).isSymbolicLink() && lstatSync(full).isDirectory();
};

/** Each Event's languages by review gate (no legal review for Events), read once. */
const eventItems = new Map<string, TranslationItem>();
function eventItem(id: string): TranslationItem {
  const cached = eventItems.get(id);
  if (cached) return cached;
  const item: Record<string, { publishable: boolean }> = {};
  for (const lang of LEARN_LANGS) {
    const file = join(eventsDir, id, `${lang}.md`);
    if (!existsSync(file) || !lstatSync(file).isFile()) continue;
    const fm = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(readFileSync(file, "utf8"));
    let publishable = false;
    try {
      const result = eventTextSchema.safeParse(parseYaml(fm?.[1] ?? ""));
      // An invalid Event text is never published (check-events reports it).
      publishable = result.success && isPublishable(result.data, { requiresLegal: false, legalReviewed: false });
    } catch {
      publishable = false;
    }
    item[lang] = { publishable };
  }
  eventItems.set(id, item);
  return item;
}

const issuesOf = (issues: readonly { path: readonly PropertyKey[]; message: string }[]): string[] =>
  issues.map((i) => `${i.path.map(String).join(".") || "(root)"}: ${i.message}`);

function checkArticle(id: string, articleDir: string): void {
  const err = (file: string, message: string): void => {
    errors.push(file ? `${id}/${file}: ${message}` : `${id}: ${message}`);
  };
  if (!KEBAB_ID.test(id)) err("", `Article id "${id}" is not kebab-case (e.g. what-moves-a-currency)`);

  const files = readdirSync(articleDir).filter((f) => !f.startsWith("."));
  let meta: LearnMeta | undefined;
  if (files.includes("meta.yaml") && lstatSync(join(articleDir, "meta.yaml")).isSymbolicLink()) {
    err("meta.yaml", "symlink not allowed");
  } else if (!files.includes("meta.yaml")) {
    err("meta.yaml", "missing");
  } else {
    try {
      const metaRaw = readFileSync(join(articleDir, "meta.yaml"), "utf8");
      const parsedMeta = parseYaml(metaRaw);
      // Street-rate lint (Story 6.8): the source titles and outlets the page renders.
      errors.push(...lintStreetRateMeta(`${id}/meta.yaml`, metaRaw, sourcesOf(parsedMeta)));
      const result = learnMetaSchema.safeParse(parsedMeta);
      if (result.success) {
        meta = result.data;
        orders.set(meta.order, [...(orders.get(meta.order) ?? []), id]);
        const legal = legalRequirementError(id, meta);
        if (legal !== null) err("meta.yaml", legal);
      } else for (const issue of issuesOf(result.error.issues)) err("meta.yaml", issue);
    } catch (e) {
      err("meta.yaml", `not valid YAML (${(e as Error).message})`);
    }
  }

  let texts = 0;
  let published = false;
  /** Each language file's gate and linked Event ids, for the linked-Event rule. */
  const langs: TranslationItem<{ file: string; events: string[] }> = {};
  for (const file of files) {
    if (file === "meta.yaml") continue;
    const full = join(articleDir, file);
    if (lstatSync(full).isSymbolicLink()) {
      err(file, "symlink not allowed");
      continue;
    }
    const lang = /^([^.]+)\.md$/.exec(file)?.[1];
    if (lstatSync(full).isDirectory() || lang === undefined || !LEARN_LANGS.includes(lang)) {
      err(file, `unexpected file; an Article holds meta.yaml and {lang}.md files (${LEARN_LANGS.join(", ")}) only, no MDX`);
      continue;
    }
    texts++;
    const raw = readFileSync(full, "utf8");
    const fm = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(raw);
    if (!fm) {
      err(file, "missing frontmatter (title, description, factChecked, languageReviewed)");
      continue;
    }
    const body = fm[2] ?? "";
    const events = linkedEventIds(body);
    for (const eventId of events) {
      if (!eventExists(eventId)) err(file, `page link (#page-event-${eventId}): Event "${eventId}" does not exist (${join(eventsDir, eventId)})`);
    }
    const contentLang = lang as ContentLang;
    langs[contentLang] = { publishable: false, file, events };
    /** The frontmatter's title and description, for the street-rate lint (when the YAML parses). */
    const fields: Record<string, string | undefined> = {};
    let notes: string[] = [];
    try {
      const parsed = parseYaml(fm[1] ?? "");
      notes = notesOf(parsed);
      for (const key of ["title", "description"]) {
        const v = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>)[key] : undefined;
        if (typeof v === "string") fields[key] = v;
      }
      const result = learnTextSchema.safeParse(parsed);
      if (result.success) {
        // Editorial lint (Story 7.11, D4), as check-events: correction notes here, title,
        // description and body below, whatever the review flags.
        for (const n of result.data.corrections) {
          for (const h of lintEventText(n.note, lang)) err(file, `correction "${n.id}": editorial lint: ${h.rule}: "${h.match}"`);
        }
        if (meta) {
          // Story 7.11 (D3): an ar/ru file of a legal Article declares its own legal flag.
          try {
            assertOwnLegalFlag(`${id}/${file}`, lang, result.data, meta);
          } catch (e) {
            err(file, (e as Error).message.replace(`${id}/${file}: `, ""));
          }
          const publishable = isPublishable(result.data, meta);
          langs[contentLang] = { publishable, file, events };
          if (publishable) published = true;
          const problems = correctionErrors({ meta: meta.corrections, text: result.data.corrections, publishable, today });
          for (const m of problems) err(file, m);
        }
      } else for (const issue of issuesOf(result.error.issues)) err(file, `frontmatter ${issue}`);
    } catch (e) {
      err(file, `frontmatter is not valid YAML (${(e as Error).message})`);
    }
    // Editorial lint (Story 7.11, D4): no image, long quote, "!", hype word or prediction.
    for (const key of ["title", "description"]) {
      const v = fields[key];
      if (v !== undefined) for (const h of lintEventText(v, lang)) err(file, `${key}: editorial lint: ${h.rule}: "${h.match}"`);
    }
    // Link targets stripped, so a `#src-`/`#page-event-` id holding a listed stem is no false hit.
    // A quoted headline of a declared source is not linted (Story 8.9, exemption ii, as check-content).
    for (const h of lintEventText(stripLinkTargets(blankQuotedSourceLinks(body, declaredSourceTitles(meta))), lang)) err(file, `body: editorial lint: ${h.rule}: "${h.match}"`);
    // Street-rate lint (Story 6.8): title, description and body, whatever the review flags.
    errors.push(...lintStreetRateFile(`${id}/${file}`, raw, body, fields, notes));
    if (body.trim() === "") err(file, "empty body");
    if (meta) {
      for (const m of checkCitations(body, meta)) err(file, m);
      for (const m of checkUnusedSources(body, meta)) err(file, m);
    }
    for (const m of checkRawLinks(body)) err(file, m);
    for (const m of checkPageLinks(body)) err(file, m);
    const frontmatterLines = raw.slice(0, raw.length - body.length).split(/\r?\n/).length - 1;
    for (const m of checkNoH1(body, frontmatterLines)) err(file, m);
  }
  if (texts === 0) err("", "has no {lang}.md text");
  if (meta && published) {
    meta.charts?.forEach((chart, i) => {
      const file = join(dataDir(), "series", `${chart.series}.json`);
      if (!existsSync(file) || !lstatSync(file).isFile()) err("meta.yaml", `charts[${i}].series "${chart.series}" has no data file (${file})`);
    });
    // Only the languages the Learn pages are built for (src/pages/[lang]/learn/[id].astro).
    for (const { code: lang } of enabledLocales()) {
      const shown = resolveTranslation(langs, lang);
      if (shown === null) continue;
      for (const eventId of shown.value.events) {
        if (!eventExists(eventId)) continue; // already reported
        if (resolveTranslation(eventItem(eventId), lang) === null) {
          err(
            shown.value.file,
            `page link (#page-event-${eventId}): Event "${eventId}" is not published in ${lang} or its fallback, so the ${lang} Article page would link to an unpublished Event Summary`,
          );
        }
      }
    }
  }
}

if (existsSync(learnDir) && lstatSync(learnDir).isDirectory()) {
  for (const entry of readdirSync(learnDir).sort()) {
    if (entry.startsWith(".")) continue;
    const full = join(learnDir, entry);
    if (lstatSync(full).isSymbolicLink() || !lstatSync(full).isDirectory()) {
      errors.push(`${entry}: unexpected file in ${learnDir}; each Article is a directory {id}/`);
      continue;
    }
    checkArticle(entry, full);
  }
  for (const [order, ids] of orders) {
    if (ids.length > 1) errors.push(`${ids.join(", ")}: meta.yaml: order ${order} is used by more than one Article (${ids.join(" and ")})`);
  }
}

if (errors.length > 0) {
  console.error(`check-learn: ${errors.length} problem(s)`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("check-learn: ok");
