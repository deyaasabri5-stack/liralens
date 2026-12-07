/**
 * Marker-owed alerts (Story 2.5, FR-12a). After a refresh, every Large Move dated after
 * `MARKER_ALERTS_FROM` that no published Event explains (`explainingEvent`, the only matcher) gets
 * one GitHub issue titled `Marker owed: {pair} {date}` with the `marker-owed` label, deduplicated by
 * exact title against every issue (open and closed) carrying that label. At most `max` new issues
 * per run; the rest are logged and opened on a later run.
 *
 * Story 4.7 adds the calendar step (`openCalendarMarkerIssues`): every TCMB rate decision or TÜİK
 * CPI release in `data/calendar/events.json` dated before today (Istanbul) and at most
 * `CALENDAR_WINDOW_DAYS` old, with no published Event whose id equals the calendar id, gets one
 * issue titled `Marker owed: {id}`. It does not wait for `MARKER_ALERTS_FROM`.
 *
 * Lira Basket Large Moves (BASKET/TRY) never open an issue (user decision, 2026-12-07): no Event can
 * name BASKET/TRY (only a lira-wide one explains it), and the same shock already owes USD/TRY and
 * EUR/TRY markers. They stay in `derived/large-moves.json`; only the alert skips them.
 *
 * Nothing here throws: a GitHub failure is logged and the refresh's exit code never changes. The
 * token goes only in the `Authorization` header and is never logged. Plain, erasable TypeScript only.
 */
import { explainingEvent, type LargeMove, type MatchableEvent } from "../src/lib/analytics/largeMoves.ts";
import { formatPercent } from "../src/i18n/format.ts";
import { MARKER_TARGET_DAYS } from "../src/lib/data/constants.ts";
import { BASKET_CODE } from "../src/lib/currencies.ts";
import type { UpcomingEventType } from "../src/lib/calendars.ts";
import { MARKER_ISSUE_LABEL } from "./config.ts";

/** An open issue as the overdue check (Story 2.16) reads it. */
export interface OpenIssue {
  readonly number: number;
  readonly title: string;
  /** Label names. */
  readonly labels: readonly string[];
  /** GitHub's `created_at` (ISO 8601, UTC). */
  readonly createdAt: string;
}

/** The GitHub calls the marker-owed alerts (Story 2.5) and the overdue check (Story 2.16) make. */
export interface GitHubClient {
  /** Titles of every issue (open and closed) with `label`, across all pages. */
  listIssueTitles(label: string): Promise<string[]>;
  createIssue(issue: { title: string; body: string; labels: string[] }): Promise<void>;
  /** Every open issue (pull requests skipped) with `label`, across all pages. */
  listOpenIssues(label: string): Promise<OpenIssue[]>;
  addLabels(number: number, labels: string[]): Promise<void>;
  createComment(number: number, body: string): Promise<void>;
}

export const GITHUB_API = "https://api.github.com";
const TIMEOUT_MS = 15_000;
const PER_PAGE = 100;
/** A safety stop for pagination (1 000 issues), so a slow GitHub cannot outlast the refresh job. */
const MAX_PAGES = 10;
/**
 * Calendar days after the Rate Date by which the Event is due (FR-12a). Defined in
 * src/lib/data/constants.ts (shared with the Sources & Method editorial rules).
 */
export const TARGET_DAYS = MARKER_TARGET_DAYS;

/** The pair whose Large Moves never owe a marker (Lira Basket, user decision 2026-12-07). */
export const NO_MARKER_PAIRS: ReadonlySet<string> = new Set([`${BASKET_CODE}/TRY`]);

const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

/**
 * A REST v3 client for `repo` (`owner/name`) authenticated with `token`, or `null` when either is
 * missing or `repo` is not `owner/name`. Any non-2xx answer or network error throws an Error that
 * names the method, path and status only.
 */
export function githubClient(opts: { fetch: typeof fetch; token: string | undefined; repo: string | undefined }): GitHubClient | null {
  const token = opts.token?.trim();
  const repo = opts.repo?.trim();
  if (!token || !repo || !REPO.test(repo)) return null;
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "lira-lens-pipeline",
  };
  const call = async (method: string, path: string, body?: unknown): Promise<Response> => {
    let res: Response;
    try {
      res = await opts.fetch(`${GITHUB_API}${path}`, {
        method,
        headers: body === undefined ? headers : { ...headers, "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      throw new Error(`GitHub ${method} ${path}: ${e instanceof Error ? e.name : "network error"}`);
    }
    if (!res.ok) throw new Error(`GitHub ${method} ${path}: HTTP ${res.status}`);
    return res;
  };
  /** Every item of a paginated issue list (`query` without `page`), at most `MAX_PAGES` pages. */
  const listAll = async (label: string, state: "all" | "open"): Promise<unknown[]> => {
    const all: unknown[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const path = `/repos/${repo}/issues?state=${state}&labels=${encodeURIComponent(label)}&per_page=${PER_PAGE}&page=${page}`;
      const res = await call("GET", path);
      const items: unknown = await res.json();
      if (!Array.isArray(items)) throw new Error(`GitHub GET ${path}: unexpected body`);
      all.push(...items);
      const hasNext = /<[^>]*>;\s*rel="next"/.test(res.headers.get("link") ?? "");
      if (!hasNext || items.length === 0) return all;
    }
    throw new Error(`GitHub issue list for label ${label} has more than ${MAX_PAGES} pages`);
  };
  return {
    async listIssueTitles(label) {
      const titles: string[] = [];
      for (const item of await listAll(label, "all")) {
        const title = (item as { title?: unknown } | null)?.title;
        if (typeof title === "string") titles.push(title);
      }
      return titles;
    },
    async createIssue(issue) {
      await call("POST", `/repos/${repo}/issues`, issue);
    },
    async listOpenIssues(label) {
      const issues: OpenIssue[] = [];
      for (const raw of await listAll(label, "open")) {
        const item = raw as { number?: unknown; title?: unknown; labels?: unknown; created_at?: unknown; pull_request?: unknown } | null;
        // The issues API also returns pull requests; they carry a `pull_request` key.
        if (item === null || typeof item !== "object" || item.pull_request !== undefined) continue;
        if (typeof item.number !== "number" || typeof item.title !== "string" || typeof item.created_at !== "string") continue;
        const labels = Array.isArray(item.labels)
          ? item.labels
              .map((l: unknown) => (typeof l === "string" ? l : (l as { name?: unknown } | null)?.name))
              .filter((n): n is string => typeof n === "string")
          : [];
        issues.push({ number: item.number, title: item.title, labels, createdAt: item.created_at });
      }
      return issues;
    },
    async addLabels(number, labels) {
      await call("POST", `/repos/${repo}/issues/${number}/labels`, { labels });
    },
    async createComment(number, body) {
      await call("POST", `/repos/${repo}/issues/${number}/comments`, { body });
    },
  };
}

/** `Marker owed: USD/TRY 2026-11-27`. */
export function issueTitle(move: Pick<LargeMove, "pair" | "date">): string {
  return `Marker owed: ${move.pair} ${move.date}`;
}

/** `date` (`YYYY-MM-DD`) plus `days` calendar days, computed in UTC. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const ms = Date.UTC(y, m - 1, d + days);
  return new Date(ms).toISOString().slice(0, 10);
}

/** The routine every marker-owed issue links to (Story 2.16). */
export const MARKER_ROUTINE_DOC = "docs/marker-routine.md";

/**
 * The one checklist for an owed marker (Story 2.16): used by `issueBody` and copied verbatim into
 * `.github/ISSUE_TEMPLATE/marker-owed.md` (a unit test keeps the two equal).
 */
export const MARKER_CHECKLIST: readonly string[] = [
  "- [ ] Draft the Event with Claude in TR and EN in `src/content/events/{id}/` (`meta.yaml`, `tr.md`, `en.md`) with `rateDate` set to this issue's Rate Date and the right `scope` (`lira-wide`, or `pairs` listing the pairs concerned). If the cause is unclear, set `causeUnclear: true` and list the sources; never guess a cause.",
  "- [ ] Fact-check every fact against its source, then set `factChecked: true`.",
  "- [ ] Do a separate language review of each language file, then set `languageReviewed: true` in that file.",
  "- [ ] Open a PR whose description says `Closes #<this issue>`, let CI run, check the marker on the PR preview, and merge by the target date.",
];

/** The English issue body: target date, pair, change and the editorial checklist. */
export function issueBody(move: LargeMove): string {
  const target = addDays(move.date, TARGET_DAYS);
  return [
    `A Large Move on ${move.pair} on Rate Date ${move.date} has no published Event that explains it.`,
    "",
    `- **Pair:** ${move.pair}`,
    `- **Rate Date:** ${move.date}`,
    `- **Daily change:** ${formatPercent(move.pctChange, "en")}`,
    `- **Target date:** ${target} (Rate Date + ${TARGET_DAYS} calendar days)`,
    "",
    "## Checklist",
    "",
    ...MARKER_CHECKLIST,
    "",
    `The routine is in \`${MARKER_ROUTINE_DOC}\`. One Event PR may close several issues.`,
    "",
  ].join("\n");
}

export interface MarkerAlertOptions {
  /** Only moves dated strictly after this Rate Date alert; `null` turns the alerts off. */
  readonly cutoff: string | null;
  /** `null` when there is no token or repository: the alerts are skipped. */
  readonly client: GitHubClient | null;
  readonly log: (line: string) => void;
  /** The most new issues to open in this run. */
  readonly max: number;
}

export interface MarkerAlertSummary {
  /**
   * `off` (no cut-off) or `no-client` (no token or repository): nothing was checked; `failed`: the
   * issue list could not be read, so nothing was created; `ran`: the list was read (a failed create
   * still counts as `ran`, with the rest in `deferred`).
   */
  readonly status: "off" | "no-client" | "ran" | "failed";
  /** Titles of the unexplained post-cut-off moves. */
  readonly owed: readonly string[];
  /** Titles opened in this run. */
  readonly opened: readonly string[];
  /** Titles left for a later run (over the cap, or not attempted after a failed create). */
  readonly deferred: readonly string[];
}

/**
 * Opens one `marker-owed` issue per unexplained Large Move after `cutoff` whose title does not
 * exist yet, at most `max` of them. Moves of `NO_MARKER_PAIRS` (the Lira Basket) are skipped. Never
 * throws; every GitHub failure is logged.
 */
export async function openMarkerOwedIssues(
  moves: readonly LargeMove[],
  events: readonly MatchableEvent[],
  opts: MarkerAlertOptions,
): Promise<MarkerAlertSummary> {
  const { cutoff, client, log, max } = opts;
  const none = { owed: [], opened: [], deferred: [] };
  if (cutoff === null) {
    log("pipeline: marker-owed alerts are off (MARKER_ALERTS_FROM is null in pipeline/config.ts).");
    return { status: "off", ...none };
  }
  if (client === null) {
    log("pipeline: marker-owed alerts skipped: GITHUB_TOKEN or GITHUB_REPOSITORY is not set.");
    return { status: "no-client", ...none };
  }
  const owedMoves = moves.filter((m) => !NO_MARKER_PAIRS.has(m.pair) && m.date > cutoff && explainingEvent(m, events) === null);
  const owed = owedMoves.map(issueTitle);
  if (owedMoves.length === 0) {
    log(`pipeline: marker-owed alerts: no unexplained Large Move after ${cutoff}.`);
    return { status: "ran", ...none };
  }
  let existing: Set<string>;
  try {
    existing = new Set(await client.listIssueTitles(MARKER_ISSUE_LABEL));
  } catch (e) {
    log(`pipeline: marker-owed alerts failed (the refresh is unaffected): ${message(e)}`);
    return { status: "failed", owed, opened: [], deferred: owed };
  }
  const missing = owedMoves.filter((m) => !existing.has(issueTitle(m)));
  const opened: string[] = [];
  const deferred: string[] = [];
  // The first failed create stops the run: the rest (likely failing the same way) wait for the next run.
  let stopped = false;
  for (const [i, move] of missing.entries()) {
    const title = issueTitle(move);
    if (stopped || i >= max) {
      deferred.push(title);
      continue;
    }
    try {
      await client.createIssue({ title, body: issueBody(move), labels: [MARKER_ISSUE_LABEL] });
      opened.push(title);
      log(`pipeline: opened issue "${title}".`);
    } catch (e) {
      deferred.push(title);
      stopped = true;
      log(`pipeline: could not open issue "${title}" (the refresh is unaffected); the rest open on a later run: ${message(e)}`);
    }
  }
  if (missing.length > max) {
    log(`pipeline: marker-owed alerts: ${missing.length - max} more issue(s) over the cap of ${max}; they open on a later run.`);
  }
  log(`pipeline: marker-owed alerts: ${owed.length} owed, ${owed.length - missing.length} already filed, ${opened.length} opened, ${deferred.length} deferred.`);
  return { status: "ran", owed, opened, deferred };
}

/** How far back (calendar days) a passed calendar entry still gets a `marker-owed` issue (Story 4.7). */
export const CALENDAR_WINDOW_DAYS = 30;

/** The English name of each Upcoming Event type, for calendar issue bodies (Story 4.7). */
export const UPCOMING_TYPE_NAME_EN: Readonly<Record<UpcomingEventType, string>> = {
  "tcmb-decision": "TCMB rate decision",
  "cpi-release": "TÜİK CPI release",
};

/** What the calendar step needs of a `data/calendar/events.json` entry. */
export interface CalendarAlertEntry {
  readonly id: string;
  readonly type: UpcomingEventType;
  readonly date: string;
  readonly officialUrl: string;
}

/** `Marker owed: tcmb-decision-2026-12-10`: the title ends with the event date (Story 2.16 reads it). */
export function calendarIssueTitle(entry: Pick<CalendarAlertEntry, "id">): string {
  return `Marker owed: ${entry.id}`;
}

/** The English issue body of a passed calendar entry: type, date, official URL, target date, folder and checklist. */
export function calendarIssueBody(entry: CalendarAlertEntry): string {
  const target = addDays(entry.date, TARGET_DAYS);
  return [
    `A ${UPCOMING_TYPE_NAME_EN[entry.type]} on ${entry.date} has passed and has no published Event Summary yet.`,
    "",
    `- **Event type:** \`${entry.type}\` (${UPCOMING_TYPE_NAME_EN[entry.type]})`,
    `- **Event date:** ${entry.date}`,
    `- **Official source:** ${entry.officialUrl}`,
    `- **Target date:** ${target} (event date + ${TARGET_DAYS} calendar days)`,
    "",
    `Create the Event Summary in \`src/content/events/${entry.id}/\` (the calendar id).`,
    "",
    "## Checklist",
    "",
    ...MARKER_CHECKLIST,
    "",
    `The routine is in \`${MARKER_ROUTINE_DOC}\`. One Event PR may close several issues.`,
    "",
  ].join("\n");
}

export interface CalendarAlertOptions {
  /** Today in Istanbul (`todayIstanbul(now)`), `YYYY-MM-DD`. */
  readonly today: string;
  /** `null` when there is no token or repository: the step is skipped. */
  readonly client: GitHubClient | null;
  readonly log: (line: string) => void;
  /** The most new issues to open in this run. */
  readonly max: number;
}

export interface CalendarAlertSummary {
  /** As `MarkerAlertSummary`, without `off`: the calendar step has no cut-off. */
  readonly status: "no-client" | "ran" | "failed";
  readonly owed: readonly string[];
  readonly opened: readonly string[];
  readonly deferred: readonly string[];
}

/**
 * The calendar entries that owe a marker on `today`: dated before today, at most
 * `CALENDAR_WINDOW_DAYS` old (inclusive), and with no published Event of the same id.
 * Plain `YYYY-MM-DD` string comparison.
 */
export function owedCalendarEntries<T extends CalendarAlertEntry>(entries: readonly T[], publishedIds: ReadonlySet<string>, today: string): T[] {
  const oldest = addDays(today, -CALENDAR_WINDOW_DAYS);
  return entries.filter((e) => e.date < today && e.date >= oldest && !publishedIds.has(e.id));
}

/**
 * Opens one `marker-owed` issue per passed calendar entry (Story 4.7) whose title does not exist yet,
 * at most `max` of them; the same dedup, cap and stop-on-first-failure rules as
 * `openMarkerOwedIssues`. Never throws; every GitHub failure is logged.
 */
export async function openCalendarMarkerIssues(
  entries: readonly CalendarAlertEntry[],
  publishedIds: ReadonlySet<string>,
  opts: CalendarAlertOptions,
): Promise<CalendarAlertSummary> {
  const { today, client, log, max } = opts;
  const none = { owed: [], opened: [], deferred: [] };
  if (client === null) {
    log("pipeline: calendar marker-owed alerts skipped: no GitHub client (GITHUB_TOKEN or GITHUB_REPOSITORY is not set).");
    return { status: "no-client", ...none };
  }
  const owedEntries = owedCalendarEntries(entries, publishedIds, today);
  const owed = owedEntries.map(calendarIssueTitle);
  if (owedEntries.length === 0) {
    log(`pipeline: calendar marker-owed alerts: no passed calendar event in the last ${CALENDAR_WINDOW_DAYS} days without a published Event.`);
    return { status: "ran", ...none };
  }
  let existing: Set<string>;
  try {
    existing = new Set(await client.listIssueTitles(MARKER_ISSUE_LABEL));
  } catch (e) {
    log(`pipeline: calendar marker-owed alerts failed (the refresh is unaffected): ${message(e)}`);
    return { status: "failed", owed, opened: [], deferred: owed };
  }
  const missing = owedEntries.filter((e) => !existing.has(calendarIssueTitle(e)));
  const opened: string[] = [];
  const deferred: string[] = [];
  let stopped = false;
  for (const [i, entry] of missing.entries()) {
    const title = calendarIssueTitle(entry);
    if (stopped || i >= max) {
      deferred.push(title);
      continue;
    }
    try {
      await client.createIssue({ title, body: calendarIssueBody(entry), labels: [MARKER_ISSUE_LABEL] });
      opened.push(title);
      log(`pipeline: opened issue "${title}".`);
    } catch (e) {
      deferred.push(title);
      stopped = true;
      log(`pipeline: could not open issue "${title}" (the refresh is unaffected); the rest open on a later run: ${message(e)}`);
    }
  }
  if (missing.length > max) {
    log(`pipeline: calendar marker-owed alerts: ${missing.length - max} more issue(s) over the cap of ${max}; they open on a later run.`);
  }
  log(`pipeline: calendar marker-owed alerts: ${owed.length} owed, ${owed.length - missing.length} already filed, ${opened.length} opened, ${deferred.length} deferred.`);
  return { status: "ran", owed, opened, deferred };
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
