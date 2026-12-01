/**
 * Overdue marker-owed issues (Story 2.16, FR-12a). Every open `marker-owed` issue whose Rate Date is
 * more than `TARGET_DAYS` calendar days before today (Istanbul) gets the `overdue` label and one
 * comment. The label is added first and is the dedup key: an issue that carries it is never touched
 * again, so a failed comment is logged and never retried. At most `max` issues per run; the first
 * failure stops the run and the rest wait for the next one.
 *
 * Runs on every refresh path whenever a GitHub client exists, independent of `MARKER_ALERTS_FROM`:
 * it only touches issues that already exist. Nothing here throws. Plain, erasable TypeScript only.
 */
import { MARKER_ISSUE_LABEL, MARKER_OVERDUE_LABEL } from "./config.ts";
import { istanbulToday } from "./evds.ts";
import { MARKER_ROUTINE_DOC, TARGET_DAYS, addDays, type GitHubClient, type OpenIssue } from "./marker-alerts.ts";

const ISO_DATE = /\d{4}-\d{2}-\d{2}/g;

/**
 * The Rate Date of an issue: the last `YYYY-MM-DD` in its title (`Marker owed: {what} {YYYY-MM-DD}`),
 * else the UTC date of `createdAt`, else `null`. A title date that is not a real calendar date gives
 * `null` (no fallback to `createdAt`).
 */
export function issueRateDate(issue: Pick<OpenIssue, "title" | "createdAt">): string | null {
  const inTitle = issue.title.match(ISO_DATE);
  if (inTitle) {
    const last = inTitle[inTitle.length - 1]!;
    // An impossible date (2026-02-30, 2026-13-05) would roll over: treat it as no Rate Date at all.
    return addDays(last, 0) === last ? last : null;
  }
  // GitHub's `created_at` is ISO 8601 in UTC (`2026-11-20T09:30:00Z`): its first 10 characters are the UTC date.
  const created = issue.createdAt.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(created) ? created : null;
}

/** True when `today` (Istanbul, `YYYY-MM-DD`) is strictly after the target date (Rate Date + 7 days). */
export function isOverdue(rateDate: string, today: string): boolean {
  return today > addDays(rateDate, TARGET_DAYS);
}

/** The one comment posted on an overdue issue. */
export function overdueComment(rateDate: string): string {
  const target = addDays(rateDate, TARGET_DAYS);
  return [
    `This marker is overdue: the target date was ${target} (Rate Date ${rateDate} + ${TARGET_DAYS} calendar days).`,
    "",
    `Follow the routine in [\`${MARKER_ROUTINE_DOC}\`](../blob/main/${MARKER_ROUTINE_DOC}) to publish the Event, or a \`causeUnclear: true\` Event with its sources.`,
    "",
  ].join("\n");
}

export interface OverdueOptions {
  readonly now: Date;
  readonly log: (line: string) => void;
  /** The most issues to label and comment on in this run. */
  readonly max: number;
}

export interface OverdueSummary {
  /** `no-client`: nothing checked; `failed`: the issue list could not be read; `ran`: the list was read. */
  readonly status: "no-client" | "ran" | "failed";
  /** Numbers of the overdue issues not yet labelled when the run started. */
  readonly overdue: readonly number[];
  /** Numbers labelled `overdue` in this run. */
  readonly labelled: readonly number[];
  /** Numbers that got the overdue comment in this run. */
  readonly commented: readonly number[];
  /** Numbers left for a later run (over the cap, or not attempted after a failure). */
  readonly deferred: readonly number[];
}

/**
 * Labels and comments once on every open `marker-owed` issue past its target date, at most `max`
 * of them. Never throws; every GitHub failure is logged.
 */
export async function markOverdueIssues(client: GitHubClient | null, opts: OverdueOptions): Promise<OverdueSummary> {
  const { now, log, max } = opts;
  const overdue: number[] = [];
  const labelled: number[] = [];
  const commented: number[] = [];
  const deferred: number[] = [];
  const summary = (status: OverdueSummary["status"]): OverdueSummary => ({ status, overdue, labelled, commented, deferred });
  if (client === null) {
    log("pipeline: overdue check skipped: GITHUB_TOKEN or GITHUB_REPOSITORY is not set.");
    return summary("no-client");
  }
  try {
    let issues: OpenIssue[];
    try {
      issues = await client.listOpenIssues(MARKER_ISSUE_LABEL);
    } catch (e) {
      log(`pipeline: overdue check failed (the refresh is unaffected): ${message(e)}`);
      return summary("failed");
    }
    const today = istanbulToday(now);
    const due: { issue: OpenIssue; rateDate: string }[] = [];
    for (const issue of issues) {
      // GitHub matches label names case-insensitively: `Overdue` is the same label.
      if (issue.labels.some((l) => l.toLowerCase() === MARKER_OVERDUE_LABEL.toLowerCase())) continue;
      const rateDate = issueRateDate(issue);
      if (rateDate === null) {
        log(`pipeline: overdue check: issue #${issue.number} has no valid Rate Date in its title or creation date; skipped.`);
        continue;
      }
      if (isOverdue(rateDate, today)) due.push({ issue, rateDate });
    }
    overdue.push(...due.map((d) => d.issue.number));
    // The first failure stops the run: the rest (likely failing the same way) wait for the next run.
    let stopped = false;
    for (const [i, { issue, rateDate }] of due.entries()) {
      if (stopped || i >= max) {
        deferred.push(issue.number);
        continue;
      }
      try {
        await client.addLabels(issue.number, [MARKER_OVERDUE_LABEL]);
      } catch (e) {
        deferred.push(issue.number);
        stopped = true;
        log(`pipeline: could not label issue #${issue.number} overdue (the refresh is unaffected); the rest are checked on a later run: ${message(e)}`);
        continue;
      }
      labelled.push(issue.number);
      try {
        await client.createComment(issue.number, overdueComment(rateDate));
        commented.push(issue.number);
        log(`pipeline: labelled issue #${issue.number} overdue (target ${addDays(rateDate, TARGET_DAYS)}).`);
      } catch (e) {
        stopped = true;
        log(`pipeline: labelled issue #${issue.number} overdue but could not comment (not retried; the refresh is unaffected); the rest are checked on a later run: ${message(e)}`);
      }
    }
    if (due.length > max) {
      log(`pipeline: overdue check: ${due.length - max} more overdue issue(s) over the cap of ${max}; they are labelled on a later run.`);
    }
    log(`pipeline: overdue check: ${issues.length} open marker-owed issue(s), ${due.length} newly overdue, ${labelled.length} labelled, ${commented.length} commented, ${deferred.length} deferred.`);
    return summary("ran");
  } catch (e) {
    log(`pipeline: overdue check failed (the refresh is unaffected): ${message(e)}`);
    return summary("failed");
  }
}

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
