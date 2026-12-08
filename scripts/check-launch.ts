#!/usr/bin/env node
// The launch gate (Story 3.1, Epic 8 checklist: docs/pre-launch-checklist.md), run as
// `npm run check:launch`. Not part of `npm run build`: the site builds (with warnings) while these
// are open, but it must not launch. Exits 1, listing each problem, when:
//   - a site.config.ts `contact` field still holds a marked placeholder (`[PLACEHOLDER]`, or an
//     e-mail on a reserved domain such as `.invalid` or example.com): Law 5651 needs the real
//     details from launch;
//   - a trust page (src/lib/content/page-items.ts TRUST_PAGE_IDS) has no published text, native or
//     through the fallback, for an enabled locale (both review flags true in src/content/pages/{id}/);
//   - a page that must always be published natively in a language (REQUIRED_NATIVE: Privacy in TR,
//     Story 3.2) is published in some language but not natively in that one (the build fails too);
//   - a calendar entry in data/calendar/events.json dated today (Istanbul) or later has no published
//     TR or EN "why it matters" note in src/content/upcoming/{id}/ (Story 4.2; the build only warns
//     while the notes are unreviewed drafts, and fails when a note is missing altogether);
//   - a trust page Markdown file (src/content/pages/{id}/{lang}.md) still holds a `[PLACEHOLDER]`
//     text: a fact not yet confirmed (Story 3.2: e.g. the Umami region, the retention periods);
//   - site.config.ts `siteUrl` is not a bare `https://host` origin, or is still a placeholder (a
//     reserved TLD such as `.example`, example.com/net/org, a `*.workers.dev` address, or a host
//     containing "placeholder"): Story 8.1, the production domain (docs/launch/checklist.md);
//   - site.config.ts `analytics` (as configured, ignoring the test-only fixture switch) is not
//     "umami", or `umami.websiteId` is still a placeholder (all zeros, or containing "placeholder")
//     or not a lowercase UUID, or `umami.origin` is not a bare https origin: Story 8.2,
//     the Umami LIVE STEP (docs/launch/checklist.md, NFR-L8);
//   - Event coverage (Story 8.9, D3, eventCoverageErrors): fewer than 20 published Event Summaries,
//     or none published in 2018, none between September 2021 and March 2022, or none from June 2023
//     on. The CLI prints the actual published count. launchErrors() runs it only when given an
//     `eventsDir` (the CLI always gives one: EVENTS_DIR, then LL_EVENTS_DIR, then src/content/events).
// An invalid contact or page file is reported too (the build fails on those as well).
//
// LL_PAGES_DIR overrides the pages directory (the same variable as src/content.config.ts); the default
// src/content/pages is resolved from this script's location, so the working directory does not matter.
// LL_UPCOMING_DIR and LL_DATA_DIR override the notes and data directories (defaults resolved the same way).
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseDocument } from "yaml";
import { CONFIGURED_ANALYTICS, siteConfig } from "../site.config.ts";
import { contactPlaceholderFields, contactSchema } from "../src/lib/contact.ts";
import { assertOwnLegalFlag, isPublishable } from "../src/lib/content/gate.ts";
import { requiredNativeErrors, trustPageCoverageErrors } from "../src/lib/content/page-items.ts";
import { pageMetaSchema, pageTextSchema, type PageMeta } from "../src/lib/content/schemas.ts";
import type { ContentLang, TranslationItem } from "../src/lib/content/translation.ts";
import { LOCALES } from "../src/i18n/locales.ts";
import { publishedEventDates } from "../src/lib/content/content-audit.ts";
import { DEFAULT_CONTENT_DIRS, readCollection } from "./check-content.ts";
import { DEFAULT_DATA_DIR, DEFAULT_UPCOMING_DIR, upcomingLaunchErrors } from "./check-upcoming.ts";
import { siteUrlLaunchProblems } from "./site-url.mjs";

/** src/content/pages, resolved from this file (not the working directory). */
export const DEFAULT_PAGES_DIR = fileURLToPath(new URL("../src/content/pages", import.meta.url));

const CONTENT_LANGS: readonly string[] = LOCALES.map((l) => l.code);

function parseYaml(text: string): unknown {
  const doc = parseDocument(text, { customTags: ["timestamp"], merge: true, schema: "core" });
  if (doc.errors.length > 0) throw doc.errors[0];
  return doc.toJS();
}

const issues = (list: readonly { path: readonly PropertyKey[]; message: string }[]): string =>
  list.map((i) => `${i.path.map(String).join(".") || "(root)"}: ${i.message}`).join("; ");

/**
 * Each page under `pagesDir` as its gated translation item (only `publishable` matters here).
 * Files that do not parse are reported in `errors` and left out.
 */
export function readPageItems(pagesDir: string, errors: string[]): Map<string, TranslationItem> {
  const items = new Map<string, TranslationItem>();
  if (!existsSync(pagesDir) || !lstatSync(pagesDir).isDirectory()) return items;
  for (const id of readdirSync(pagesDir).sort()) {
    const dir = join(pagesDir, id);
    if (id.startsWith(".") || !lstatSync(dir).isDirectory()) continue;
    const metaFile = join(dir, "meta.yaml");
    if (!existsSync(metaFile)) {
      errors.push(`${pagesDir}/${id}/meta.yaml: missing`);
      continue;
    }
    let meta: PageMeta;
    try {
      const result = pageMetaSchema.safeParse(parseYaml(readFileSync(metaFile, "utf8")));
      if (!result.success) {
        errors.push(`${pagesDir}/${id}/meta.yaml: ${issues(result.error.issues)}`);
        continue;
      }
      meta = result.data;
    } catch (e) {
      errors.push(`${pagesDir}/${id}/meta.yaml: not valid YAML (${(e as Error).message})`);
      continue;
    }
    const item: Record<string, { publishable: boolean }> = {};
    for (const file of readdirSync(dir).sort()) {
      const lang = /^([^.]+)\.md$/.exec(file)?.[1];
      if (lang === undefined) continue;
      if (!CONTENT_LANGS.includes(lang)) {
        errors.push(`${pagesDir}/${id}/${file}: "${lang}" is not a content language`);
        continue;
      }
      const fm = /^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(join(dir, file), "utf8"));
      try {
        const result = pageTextSchema.safeParse(fm ? parseYaml(fm[1] ?? "") : undefined);
        if (!result.success) {
          errors.push(`${pagesDir}/${id}/${file}: frontmatter ${issues(result.error.issues)}`);
          continue;
        }
        try {
          assertOwnLegalFlag(`${pagesDir}/${id}/${file}`, lang, result.data, meta);
        } catch (e) {
          errors.push((e as Error).message);
          continue;
        }
        item[lang] = { publishable: isPublishable(result.data, meta) };
      } catch (e) {
        errors.push(`${pagesDir}/${id}/${file}: frontmatter is not valid YAML (${(e as Error).message})`);
      }
    }
    items.set(id, item as TranslationItem);
  }
  return items;
}

const PLACEHOLDER = /\[placeholder\]/gi;

/**
 * One message per trust page Markdown file under `pagesDir` that still holds a `[PLACEHOLDER]`
 * text (any case), naming the file and the count.
 */
export function placeholderTextErrors(pagesDir: string): string[] {
  const errors: string[] = [];
  if (!existsSync(pagesDir) || !lstatSync(pagesDir).isDirectory()) return errors;
  for (const id of readdirSync(pagesDir).sort()) {
    const dir = join(pagesDir, id);
    if (id.startsWith(".") || !lstatSync(dir).isDirectory()) continue;
    for (const file of readdirSync(dir).sort()) {
      if (!file.endsWith(".md")) continue;
      const count = readFileSync(join(dir, file), "utf8").match(PLACEHOLDER)?.length ?? 0;
      if (count > 0) {
        errors.push(`${pagesDir}/${id}/${file}: ${count} [PLACEHOLDER] text(s) left: replace each with the confirmed fact`);
      }
    }
  }
  return errors;
}

/**
 * Problems with the public origin (Story 8.1): its shape, or that it is still a placeholder.
 * Empty when the site may launch on it.
 */
export function siteUrlProblems(url: unknown): string[] {
  return siteUrlLaunchProblems(url);
}

/** The analytics part of site.config.ts that the launch gate reads. */
export interface AnalyticsConfig {
  readonly analytics: unknown;
  readonly umami?: { readonly origin?: unknown; readonly websiteId?: unknown } | undefined;
}

/**
 * Problems with the analytics settings (Story 8.2, D1): analytics must be "umami" with a real
 * website id. Empty when the site may launch with them.
 */
export function analyticsProblems(config: AnalyticsConfig): string[] {
  const problems: string[] = [];
  if (config.analytics !== "umami") {
    problems.push(
      `site.config.ts analytics is ${JSON.stringify(config.analytics)}, not "umami": create the Umami Cloud website (LIVE STEP, docs/launch/checklist.md NFR-L8) and switch analytics on`,
    );
  }
  const id = config.umami?.websiteId;
  if (typeof id !== "string" || id.trim() === "" || /^[0-]+$/.test(id) || /placeholder/i.test(id)) {
    problems.push(`site.config.ts umami.websiteId is a placeholder: set the real Umami website id (LIVE STEP, docs/launch/checklist.md NFR-L8)`);
  } else if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) {
    problems.push(`site.config.ts umami.websiteId ${JSON.stringify(id)} is not a lowercase UUID (8-4-4-4-12 hex), as Umami website ids are`);
  }
  const origin = config.umami?.origin;
  let originOk = false;
  try {
    originOk = typeof origin === "string" && new URL(origin).protocol === "https:" && new URL(origin).origin === origin;
  } catch {
    originOk = false;
  }
  if (!originOk) problems.push(`site.config.ts umami.origin ${JSON.stringify(origin)} must be a bare https:// origin`);
  return problems;
}

/** The fewest published Event Summaries the site may launch with (Story 8.9, D3). */
export const MIN_PUBLISHED_EVENTS = 20;

/** The periods that must each hold at least one published Event Summary (Story 8.9, D3), ISO dates inclusive. */
export const EVENT_COVERAGE_WINDOWS: readonly { readonly label: string; readonly from: string; readonly to: string }[] = [
  { label: "in 2018", from: "2018-01-01", to: "2018-12-31" },
  { label: "between September 2021 and March 2022", from: "2021-09-01", to: "2022-03-31" },
  { label: "from June 2023 on", from: "2023-06-01", to: "9999-12-31" },
];

/** The ISO dates of the published Event Summaries under `eventsDir`, by the site's gate. */
export function publishedEventDatesIn(eventsDir: string = DEFAULT_CONTENT_DIRS.events): string[] {
  return publishedEventDates(readCollection(eventsDir, "events"));
}

/**
 * Event coverage (Story 8.9, D3): at least {@link MIN_PUBLISHED_EVENTS} published Event Summaries
 * (the message gives the actual count) and one in each {@link EVENT_COVERAGE_WINDOWS} period.
 * `dates` are the published Events' ISO dates.
 */
export function eventCoverageErrors(dates: readonly string[]): string[] {
  const errors: string[] = [];
  if (dates.length < MIN_PUBLISHED_EVENTS) {
    errors.push(
      `published Event Summaries: ${dates.length}, needs at least ${MIN_PUBLISHED_EVENTS} (fact-check and language-review the drafts in src/content/events/)`,
    );
  }
  for (const w of EVENT_COVERAGE_WINDOWS) {
    if (!dates.some((d) => d >= w.from && d <= w.to)) errors.push(`no published Event Summary ${w.label} (Event coverage, Story 8.9)`);
  }
  return errors;
}

export interface LaunchOptions {
  /** The public origin (default: site.config.ts `siteUrl`). */
  readonly siteUrl?: unknown;
  /** The analytics settings (default: site.config.ts `analytics` and `umami`). */
  readonly analytics?: AnalyticsConfig;
  /** The raw `contact` object (default: site.config.ts). */
  readonly contact?: unknown;
  /** The trust pages directory (default: src/content/pages). */
  readonly pagesDir?: string;
  /** The languages every trust page must cover (default: the enabled locales). */
  readonly langs?: readonly ContentLang[];
  /** The Upcoming Event notes directory (default: src/content/upcoming). */
  readonly upcomingDir?: string;
  /** The data directory holding calendar/events.json (default: data). */
  readonly dataDir?: string;
  /** Istanbul today, `YYYY-MM-DD` (default: todayIstanbul(buildNow())). */
  readonly today?: string;
  /** The Events directory for the Event coverage rule (Story 8.9, D3); absent = the rule is not run. */
  readonly eventsDir?: string;
}

/** Every launch-blocking problem; empty when the site may launch. */
export function launchErrors(options: LaunchOptions = {}): string[] {
  const {
    siteUrl = siteConfig.siteUrl,
    // The configured value, not the fixture-overridden one (PUBLIC_LL_FIXTURE_ANALYTICS is test-only).
    analytics = { analytics: CONFIGURED_ANALYTICS, umami: siteConfig.umami },
    contact = siteConfig.contact,
    pagesDir = DEFAULT_PAGES_DIR,
    langs = siteConfig.locales.enabled as readonly ContentLang[],
    upcomingDir = DEFAULT_UPCOMING_DIR,
    dataDir = DEFAULT_DATA_DIR,
    today,
    eventsDir,
  } = options;
  const errors: string[] = [...siteUrlProblems(siteUrl), ...analyticsProblems(analytics)];
  const parsed = contactSchema.safeParse(contact);
  if (!parsed.success) {
    errors.push(`site.config.ts contact is invalid: ${issues(parsed.error.issues)}`);
  } else {
    for (const field of contactPlaceholderFields(parsed.data)) {
      errors.push(`site.config.ts ${field} is still a placeholder: fill in the real value`);
    }
  }
  const items = readPageItems(pagesDir, errors);
  errors.push(...trustPageCoverageErrors(items, langs));
  errors.push(...requiredNativeErrors(items));
  errors.push(...placeholderTextErrors(pagesDir));
  errors.push(...upcomingLaunchErrors({ upcomingDir, dataDir, ...(today === undefined ? {} : { today }) }));
  if (eventsDir !== undefined) errors.push(...eventCoverageErrors(publishedEventDatesIn(eventsDir)));
  return errors;
}

const isMain = (() => {
  try {
    return realpathSync(process.argv[1] ?? "") === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  const eventsDir = process.env.EVENTS_DIR || process.env.LL_EVENTS_DIR || DEFAULT_CONTENT_DIRS.events;
  console.log(`check-launch: ${publishedEventDatesIn(eventsDir).length} published Event Summaries (needs at least ${MIN_PUBLISHED_EVENTS})`);
  const errors = launchErrors({
    pagesDir: process.env.LL_PAGES_DIR || DEFAULT_PAGES_DIR,
    upcomingDir: process.env.LL_UPCOMING_DIR || DEFAULT_UPCOMING_DIR,
    dataDir: process.env.LL_DATA_DIR || DEFAULT_DATA_DIR,
    eventsDir,
  });
  if (errors.length > 0) {
    console.error(`check-launch: ${errors.length} problem(s) block the launch:`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log(
    "check-launch: ok (real siteUrl, analytics on with a real Umami website id, contact details filled in, every trust page published in every enabled locale, Privacy native in TR, no [PLACEHOLDER] texts, every upcoming calendar entry has a published note, Event coverage met)",
  );
}
