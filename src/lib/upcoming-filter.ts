/**
 * The What's Ahead client filter (Story 4.4, FR-13): which rows have passed, judged with the
 * browser's clock so a page built days ago drops passed dates without a rebuild. An entry dated
 * today (Istanbul) stays all day and is past from the next Istanbul calendar day. A row whose date
 * is not a `YYYY-MM-DD` string fails open (stays shown, like the no-JS page).
 *
 * Story 4.6: also hosts the calendar order (`compareUpcoming`, re-exported by upcoming-view.ts), the row
 * id `upcomingRowId` and `pickNextUpcoming`, so the Home card's browser script stays import-light.
 *
 * Pure: no DOM, no Astro. Imports only the Istanbul clock (and types).
 */
import { todayIstanbul } from "./analytics/freshness";
import type { UpcomingEventType } from "./calendars";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Whether `date` is before the Istanbul day `today`. Not a `YYYY-MM-DD` string → false. */
function isPastOn(date: string | null | undefined, today: string): boolean {
  return typeof date === "string" && ISO_DATE.test(date) && date < today;
}

/** Whether an Upcoming Event dated `date` (`YYYY-MM-DD`) has passed at `now`. Invalid → false. */
export function isPastUpcoming(date: string | null | undefined, now: Date): boolean {
  return isPastOn(date, todayIstanbul(now));
}

/** Per row, whether to hide it; `allPast` when every row is hidden (false for no rows). */
export function upcomingVisibility(dates: readonly (string | null | undefined)[], now: Date): { hidden: boolean[]; allPast: boolean } {
  const today = todayIstanbul(now);
  const hidden = dates.map((d) => isPastOn(d, today));
  return { hidden, allPast: hidden.length > 0 && hidden.every(Boolean) };
}

/** `upcoming-{id}`: a What's Ahead row's element id (the Home "Coming up" card links to it, Story 4.6). */
export function upcomingRowId(id: string): string {
  return `upcoming-${id}`;
}

/** The calendar fields that order Upcoming Events and pick the next one. */
export interface UpcomingKey {
  readonly id: string;
  readonly type: UpcomingEventType;
  /** `YYYY-MM-DD`. */
  readonly date: string;
}

/** Same-day order: a rate decision before a CPI release. */
const SAME_DAY_RANK: Readonly<Record<UpcomingEventType, number>> = { "tcmb-decision": 0, "cpi-release": 1 };

/** Calendar order: date ascending, then `tcmb-decision` before `cpi-release`, then id. */
export function compareUpcoming(a: UpcomingKey, b: UpcomingKey): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const rank = SAME_DAY_RANK[a.type] - SAME_DAY_RANK[b.type];
  if (rank !== 0) return rank;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * Story 4.6: the next Upcoming Event at `now` (the Home "Coming up" card): the first item, in calendar
 * order, dated today (Istanbul) or later; `null` when none is left. An item whose date is not a
 * `YYYY-MM-DD` string is never picked. `items` is not modified.
 */
export function pickNextUpcoming<T extends UpcomingKey>(items: readonly T[], now: Date): T | null {
  const today = todayIstanbul(now);
  let next: T | null = null;
  for (const item of items) {
    if (typeof item.date !== "string" || !ISO_DATE.test(item.date) || item.date < today) continue;
    if (next === null || compareUpcoming(item, next) < 0) next = item;
  }
  return next;
}
