/**
 * Marker-owed alerts (Story 2.5, FR-12a). After a refresh, every Large Move dated after
 * `MARKER_ALERTS_FROM` that no published Event explains (`explainingEvent`, the only matcher) gets
 * one GitHub issue titled `Marker owed: {pair} {date}` with the `marker-owed` label, deduplicated by
 * exact title against every issue (open and closed) carrying that label. At most `max` new issues
 * per run; the rest are logged and opened on a later run.
 *
 * Nothing here throws: a GitHub failure is logged and the refresh's exit code never changes. The
 * token goes only in the `Authorization` header and is never logged. Plain, erasable TypeScript only.
 */
import { explainingEvent, type LargeMove, type MatchableEvent } from "../src/lib/analytics/largeMoves.ts";
import { formatPercent } from "../src/i18n/format.ts";
import { MARKER_ISSUE_LABEL } from "./config.ts";

/** The two GitHub calls the alerts make. */
export interface GitHubClient {
  /** Titles of every issue (open and closed) with `label`, across all pages. */
  listIssueTitles(label: string): Promise<string[]>;
  createIssue(issue: { title: string; body: string; labels: string[] }): Promise<void>;
}

export const GITHUB_API = "https://api.github.com";
const TIMEOUT_MS = 15_000;
const PER_PAGE = 100;
/** A safety stop for pagination (1 000 issues), so a slow GitHub cannot outlast the refresh job. */
const MAX_PAGES = 10;
/** Calendar days after the Rate Date by which the Event is due (FR-12a). */
export const TARGET_DAYS = 7;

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
  return {
    async listIssueTitles(label) {
      const titles: string[] = [];
      for (let page = 1; page <= MAX_PAGES; page++) {
        const path = `/repos/${repo}/issues?state=all&labels=${encodeURIComponent(label)}&per_page=${PER_PAGE}&page=${page}`;
        const res = await call("GET", path);
        const items: unknown = await res.json();
        if (!Array.isArray(items)) throw new Error(`GitHub GET ${path}: unexpected body`);
        for (const item of items) {
          const title = (item as { title?: unknown } | null)?.title;
          if (typeof title === "string") titles.push(title);
        }
        const hasNext = /<[^>]*>;\s*rel="next"/.test(res.headers.get("link") ?? "");
        if (!hasNext || items.length === 0) return titles;
      }
      throw new Error(`GitHub issue list for label ${label} has more than ${MAX_PAGES} pages`);
    },
    async createIssue(issue) {
      await call("POST", `/repos/${repo}/issues`, issue);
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
    `- [ ] Write the Event in \`src/content/events/{id}/\` with \`rateDate: "${move.date}"\` and either \`scope: lira-wide\` or \`scope: pairs\` listing ${move.pair}. If the cause is unclear, write it with \`causeUnclear: true\` and its sources; never guess a cause.`,
    "- [ ] Fact-check it and set `factChecked: true`.",
    "- [ ] Language-review it and set `languageReviewed: true`.",
    "",
    "Close this issue once the Event is published.",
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
 * exist yet, at most `max` of them. Never throws; every GitHub failure is logged.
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
  const owedMoves = moves.filter((m) => m.date > cutoff && explainingEvent(m, events) === null);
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

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
