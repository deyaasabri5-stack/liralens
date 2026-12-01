/**
 * The What's Ahead client filter (Story 4.4, FR-13): which rows have passed, judged with the
 * browser's clock so a page built days ago drops passed dates without a rebuild. An entry dated
 * today (Istanbul) stays all day and is past from the next Istanbul calendar day. A row whose date
 * is not a `YYYY-MM-DD` string fails open (stays shown, like the no-JS page).
 *
 * Pure: no DOM, no Astro. Imports only the Istanbul clock.
 */
import { todayIstanbul } from "./analytics/freshness";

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
