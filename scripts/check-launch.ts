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
//   - Story 8.11 (run by the CLI; launchErrors() only when given `extended`): a requiresLegal trust
//     page without legalReviewed: true; missing real data (data/latest.json, a launch currency's
//     data/rates/{CODE}.json, an Outlook data/derived/outlook-{code}.json); an EVDS series not yet
//     verified or a peg with no verifiedOn (src/lib/currencies.ts, NFR-C6); MARKER_ALERTS_FROM still
//     null (pipeline/config.ts); and every unticked or `Status: blocked` item of
//     docs/launch/checklist.md outside the Monetization gate section (LL_CHECKLIST_FILE overrides it).
//     The CLI prints the problems grouped by area, and non-blocking notes (survey panel hidden,
//     AR/RU line not applicable, street-rate Article unpublished) on stdout.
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
import { CPI_YOY, MARKER_ALERTS_FROM, POLICY_RATE, SURVEY_USD_TRY } from "../pipeline/config.ts";
import { CURRENCIES, type Currency } from "../src/lib/currencies.ts";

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

// ---------------------------------------------------------------------------------------------
// Story 8.11: the rest of the launch blockers, so `npm run check:launch` lists everything still open
// (docs/launch/go-live.md). launchErrorGroups() runs these only when given `extended` options (the
// CLI always gives them), so the older tests that call launchErrors() with partial options are
// unaffected.

/** The repository's data/ (rates, derived files), resolved from this file. */
export const DEFAULT_SITE_DATA_DIR = fileURLToPath(new URL("../data", import.meta.url));
/** docs/launch/checklist.md, resolved from this file. */
export const DEFAULT_CHECKLIST_FILE = fileURLToPath(new URL("../docs/launch/checklist.md", import.meta.url));
/** The legal-gated Learn Article (Story 6.8, NFR-L7), resolved from this file. */
export const STREET_RATE_ARTICLE_META = fileURLToPath(new URL("../src/content/learn/official-vs-street-rates/meta.yaml", import.meta.url));

/**
 * Missing real data (the EVDS probe and first backfill, NFR-L6): `latest.json`, a Rate file per
 * launch currency with an EVDS series, and an Outlook backtest file per currency with `outlook`.
 */
export function dataProblems(dataDir: string, currencies: readonly Currency[] = CURRENCIES): string[] {
  const problems: string[] = [];
  if (!existsSync(join(dataDir, "latest.json"))) {
    problems.push(`${dataDir}/latest.json is missing: no Rates yet. Run the EVDS probe and the first backfill (LIVE STEP, docs/launch/go-live.md)`);
  }
  const noRates = currencies.filter((c) => c.kind === "launch" && c.evdsSeries !== null && !existsSync(join(dataDir, "rates", `${c.code}.json`))).map((c) => c.code);
  if (noRates.length > 0) problems.push(`${dataDir}/rates/ has no Rate file for ${noRates.join(", ")}: run the first backfill (\`npm run pipeline\`)`);
  const noOutlook = currencies.filter((c) => c.outlook && !existsSync(join(dataDir, "derived", `outlook-${c.code.toLowerCase()}.json`))).map((c) => c.code.toLowerCase());
  if (noOutlook.length > 0) {
    problems.push(`${dataDir}/derived/ has no Outlook backtest file for ${noOutlook.join(", ")}: the pipeline writes them after the backfill (NFR-L6)`);
  }
  return problems;
}

/** Registry items to confirm before launch: EVDS series not yet verified by the live probe, and pegs with no `verifiedOn` (NFR-C6). */
export function registryProblems(currencies: readonly Currency[] = CURRENCIES): string[] {
  const problems: string[] = [];
  const unverified = currencies.filter((c) => c.evdsSeries !== null && !c.evdsSeries.verified).map((c) => c.code);
  if (unverified.length > 0) {
    problems.push(`src/lib/currencies.ts: the EVDS series for ${unverified.join(", ")} are not confirmed by the live probe (\`npm run probe:evds\`, then set verified: true)`);
  }
  for (const c of currencies) {
    if (c.peg !== null && c.peg.verifiedOn === null) {
      problems.push(`src/lib/currencies.ts: the ${c.code} peg has no verifiedOn date: re-verify it against its central bank and set verifiedOn (NFR-C6)`);
    }
  }
  return problems;
}

/** Marker-owed alerts (Story 2.5) must be switched on at go-live by setting the launch date. */
export function markerAlertsProblems(markerAlertsFrom: string | null): string[] {
  if (markerAlertsFrom === null) {
    return ["pipeline/config.ts MARKER_ALERTS_FROM is null: set it to the launch date at go-live (marker-owed alerts, Story 2.5; docs/launch/go-live.md)"];
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(markerAlertsFrom) ? [] : [`pipeline/config.ts MARKER_ALERTS_FROM ${JSON.stringify(markerAlertsFrom)} is not a YYYY-MM-DD date`];
}

/**
 * Trust pages that need a lawyer (meta.yaml `requiresLegal: true`) but are not yet marked
 * `legalReviewed: true` (NFR-L3, NFR-L8; docs/launch/legal-signoff.md). Invalid meta files are
 * left to readPageItems(), which reports them.
 */
export function legalReviewProblems(pagesDir: string): string[] {
  const problems: string[] = [];
  if (!existsSync(pagesDir) || !lstatSync(pagesDir).isDirectory()) return problems;
  for (const id of readdirSync(pagesDir).sort()) {
    const metaFile = join(pagesDir, id, "meta.yaml");
    if (id.startsWith(".") || !existsSync(metaFile)) continue;
    let meta: PageMeta;
    try {
      const result = pageMetaSchema.safeParse(parseYaml(readFileSync(metaFile, "utf8")));
      if (!result.success) continue;
      meta = result.data;
    } catch {
      continue;
    }
    if (meta.requiresLegal && !meta.legalReviewed) {
      problems.push(`${pagesDir}/${id}/meta.yaml: legalReviewed is not true: a lawyer must review the ${id} page first (docs/launch/legal-signoff.md)`);
    }
  }
  return problems;
}

/** Checklist sections whose open items do not block the launch (they stay open while the feature is off). */
export const NON_BLOCKING_CHECKLIST_SECTIONS: readonly RegExp[] = [/^Monetization gate\b/];

const CHECKBOX = /^(\s*)- \[([ xX])\] (.*)$/;
const BLOCKED_STATUS = /Status:\s*\**\s*blocked\b/i;
/** The tag of a checklist item that can only be done on or after the go-live deploy (docs/launch/go-live.md). */
export const AT_GO_LIVE_TAG = "(at or after go-live)";
const AT_GO_LIVE = /\(at or after go-live\)/i;

/**
 * The open and blocked items of docs/launch/checklist.md (Story 8.11): one message per section
 * listing its unticked items by their bold title, and one per item whose status is `blocked`
 * (ticked or not). Sections in {@link NON_BLOCKING_CHECKLIST_SECTIONS} are skipped, and so is an
 * unticked item tagged {@link AT_GO_LIVE_TAG} or naming `check:launch` itself. An item's text
 * runs on while lines are blank or indented deeper than its checkbox.
 */
export function checklistProblems(markdown: string, label = "docs/launch/checklist.md"): string[] {
  const lines = markdown.split(/\r?\n/);
  const open = new Map<string, string[]>();
  const problems: string[] = [];
  let section = "(top)";
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? "";
    const heading = /^##\s+(.*?)\s*$/.exec(line);
    if (heading) {
      section = heading[1] ?? section;
      continue;
    }
    const box = CHECKBOX.exec(line);
    if (!box) continue;
    const indent = box[1]?.length ?? 0;
    const parts = [box[3] ?? ""];
    for (let j = i + 1; j < lines.length; j += 1) {
      const next = lines[j] ?? "";
      if (CHECKBOX.test(next) || /^#/.test(next)) break;
      if (next.trim() !== "" && next.length - next.trimStart().length <= indent) break;
      parts.push(next.trim());
    }
    if (NON_BLOCKING_CHECKLIST_SECTIONS.some((re) => re.test(section))) continue;
    const text = parts.join(" ");
    const title = (/\*\*(.+?)\*\*/.exec(text)?.[1] ?? text.slice(0, 80)).trim().replace(/[.:]\s*$/, "");
    if (BLOCKED_STATUS.test(text)) problems.push(`${label} "${section}": "${title}" is marked blocked`);
    // Done on or after the go-live deploy (so not before it), or this gate's own item.
    const later = AT_GO_LIVE.test(text) || title.includes("check:launch");
    if (box[2] === " " && !later) open.set(section, [...(open.get(section) ?? []), title]);
  }
  for (const [s, titles] of open) problems.push(`${label} "${s}": ${titles.length} open item(s): ${titles.join("; ")}`);
  return problems;
}

/**
 * Things that do not block the launch but must be recorded in the checklist (printed by the CLI as
 * notes): the Survey Marker panel stays hidden (NFR-L5), the Learn official charts wait for their
 * series, the AR/RU line is not applicable while those languages are off, and the street-rate
 * Article stays unpublished without a lawyer (NFR-L7).
 */
export function launchNotes(input: {
  readonly surveyVerified: boolean;
  readonly officialSeriesVerified: boolean;
  readonly enabledLocales: readonly string[];
  readonly streetArticleLegalReviewed: boolean;
}): string[] {
  const notes: string[] = [];
  if (!input.surveyVerified) {
    notes.push("NFR-L5: the TCMB survey series is not confirmed (pipeline/config.ts SURVEY_USD_TRY), so the Survey Marker panel stays hidden. Allowed; record it in docs/launch/checklist.md");
  }
  if (!input.officialSeriesVerified) {
    notes.push("Learn: the CPI and policy-rate series are not confirmed (pipeline/config.ts CPI_YOY, POLICY_RATE), so the two Learn Articles with official charts cannot publish yet");
  }
  if (!input.enabledLocales.some((l) => l === "ar" || l === "ru")) {
    notes.push('NFR-L8: Arabic and Russian are off, so the "not an official translation" line is "not applicable until enabled"');
  }
  if (!input.streetArticleLegalReviewed) {
    notes.push('NFR-L7: "Official vs street exchange rates" has no legalReviewed: true, so it stays unpublished. Allowed; record it in docs/launch/checklist.md');
  }
  return notes;
}

/** The inputs of the Story 8.11 checks (the CLI passes the repository's real ones). */
export interface ExtendedLaunchOptions {
  /** data/ with latest.json, rates/ and derived/. */
  readonly siteDataDir: string;
  readonly currencies: readonly Currency[];
  readonly markerAlertsFrom: string | null;
  /** The launch checklist's Markdown text, or null when the file is missing (reported). */
  readonly checklist: string | null;
}

/** A titled group of launch problems, in the order the CLI prints them. */
export interface LaunchErrorGroup {
  readonly title: string;
  readonly errors: readonly string[];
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
  /** The Story 8.11 checks (data, registry, alerts, legal review, checklist); absent = not run. */
  readonly extended?: ExtendedLaunchOptions;
}

/** Every launch-blocking problem, grouped by area (empty groups included); none when the site may launch. */
export function launchErrorGroups(options: LaunchOptions = {}): LaunchErrorGroup[] {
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
    extended,
  } = options;
  const contactErrors: string[] = [];
  const parsed = contactSchema.safeParse(contact);
  if (!parsed.success) {
    contactErrors.push(`site.config.ts contact is invalid: ${issues(parsed.error.issues)}`);
  } else {
    for (const field of contactPlaceholderFields(parsed.data)) {
      contactErrors.push(`site.config.ts ${field} is still a placeholder: fill in the real value`);
    }
  }
  const pageErrors: string[] = [];
  const items = readPageItems(pagesDir, pageErrors);
  pageErrors.push(...trustPageCoverageErrors(items, langs));
  pageErrors.push(...requiredNativeErrors(items));
  pageErrors.push(...placeholderTextErrors(pagesDir));
  const contentErrors = [...upcomingLaunchErrors({ upcomingDir, dataDir, ...(today === undefined ? {} : { today }) })];
  if (eventsDir !== undefined) contentErrors.push(...eventCoverageErrors(publishedEventDatesIn(eventsDir)));
  const groups: LaunchErrorGroup[] = [
    { title: "Production domain and analytics (accounts, domain, Umami)", errors: [...siteUrlProblems(siteUrl), ...analyticsProblems(analytics)] },
    { title: "İletişim contact details (Law 5651)", errors: contactErrors },
    { title: "Trust pages (review flags, [PLACEHOLDER] facts)", errors: pageErrors },
    { title: "Content (Upcoming notes, Event coverage)", errors: contentErrors },
  ];
  if (extended !== undefined) {
    groups.push(
      { title: "Legal review (docs/launch/legal-signoff.md)", errors: legalReviewProblems(pagesDir) },
      {
        title: "Data and pipeline (EVDS probe, backfill, pegs, alerts)",
        errors: [...dataProblems(extended.siteDataDir, extended.currencies), ...registryProblems(extended.currencies), ...markerAlertsProblems(extended.markerAlertsFrom)],
      },
      {
        title: "Launch checklist (docs/launch/checklist.md: items you tick by hand)",
        errors: extended.checklist === null ? ["docs/launch/checklist.md is missing"] : checklistProblems(extended.checklist),
      },
    );
  }
  return groups;
}

/** Every launch-blocking problem; empty when the site may launch. */
export function launchErrors(options: LaunchOptions = {}): string[] {
  return launchErrorGroups(options).flatMap((g) => g.errors);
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
  const pagesDir = process.env.LL_PAGES_DIR || DEFAULT_PAGES_DIR;
  const checklistFile = process.env.LL_CHECKLIST_FILE || DEFAULT_CHECKLIST_FILE;
  const groups = launchErrorGroups({
    pagesDir,
    upcomingDir: process.env.LL_UPCOMING_DIR || DEFAULT_UPCOMING_DIR,
    dataDir: process.env.LL_DATA_DIR || DEFAULT_DATA_DIR,
    eventsDir,
    extended: {
      siteDataDir: process.env.LL_DATA_DIR || DEFAULT_SITE_DATA_DIR,
      currencies: CURRENCIES,
      markerAlertsFrom: MARKER_ALERTS_FROM,
      checklist: existsSync(checklistFile) ? readFileSync(checklistFile, "utf8") : null,
    },
  });
  const streetMeta = existsSync(STREET_RATE_ARTICLE_META) ? readFileSync(STREET_RATE_ARTICLE_META, "utf8") : "";
  const notes = launchNotes({
    surveyVerified: SURVEY_USD_TRY.verified,
    officialSeriesVerified: CPI_YOY.verified && POLICY_RATE.verified,
    enabledLocales: siteConfig.locales.enabled,
    streetArticleLegalReviewed: /^legalReviewed:\s*true\s*$/m.test(streetMeta),
  });
  for (const note of notes) console.log(`check-launch: note (not blocking): ${note}`);
  const total = groups.reduce((n, g) => n + g.errors.length, 0);
  if (total > 0) {
    console.error(`check-launch: ${total} problem(s) block the launch (the order to work through them is in docs/launch/go-live.md):`);
    for (const g of groups) {
      if (g.errors.length === 0) continue;
      console.error(`${g.title}: ${g.errors.length}`);
      for (const e of g.errors) console.error(`  - ${e}`);
    }
    process.exit(1);
  }
  console.log(
    "check-launch: ok (real siteUrl, analytics on with a real Umami website id, contact details filled in, every trust page published and legally reviewed, Privacy native in TR, no [PLACEHOLDER] texts, every upcoming calendar entry has a published note, Event coverage met, real Rates and Outlook files, EVDS series and pegs confirmed, marker alerts dated, no open or blocked item in docs/launch/checklist.md)",
  );
}
