/**
 * Pure Event helpers of the History Chart (Story 2.7): which Events of the page's slice fall in the
 * drawn window, which record a marker sits on, and which table row lists each Event. No Plot and
 * no DOM, so they are unit-tested directly (tests/unit/chart-events.test.ts).
 */

/** The Events with `rateDate` in [start, end] (inclusive), in their slice order. */
export function eventsInWindow<E extends { readonly rateDate: string }>(entries: readonly E[], start: string, end: string): E[] {
  return entries.filter((e) => e.rateDate >= start && e.rateDate <= end);
}

/**
 * The record a marker for `rateDate` sits on: the record dated `rateDate`, else the latest record
 * before it, among `records` (the records in view, ascending). `null` when none is on or before it.
 */
export function markerRecord<R extends { readonly date: string }>(records: readonly R[], rateDate: string): R | null {
  let found: R | null = null;
  for (const r of records) {
    if (r.date > rateDate) break;
    found = r;
  }
  return found;
}

/**
 * The Events the chart draws: those dated in [start, end] that have a record on or before them in
 * `records` (the records in view, ascending), so a marker can be placed. The summary count, the
 * table and the "Events in this range" list all use this one list.
 */
export function drawableEvents<E extends { readonly rateDate: string }>(
  entries: readonly E[],
  records: readonly { readonly date: string }[],
  start: string,
  end: string,
): E[] {
  return eventsInWindow(entries, start, end).filter((e) => markerRecord(records, e.rateDate) !== null);
}

/**
 * The Events each table row lists: row i takes the Events with rateDate in (row i−1's date, row i's
 * date]; the first row takes [windowStart, its date]; the last row also takes those after its date
 * up to `windowEnd` (a centred window can end after its last record). `rowDates` ascending; Events
 * keep their order.
 */
export function eventsByRow<E extends { readonly rateDate: string }>(
  rowDates: readonly string[],
  events: readonly E[],
  windowStart: string,
  windowEnd: string,
): E[][] {
  return rowDates.map((date, i) => {
    const prev = rowDates[i - 1];
    const upTo = i === rowDates.length - 1 && windowEnd > date ? windowEnd : date;
    return events.filter((e) => (prev === undefined ? e.rateDate >= windowStart : e.rateDate > prev) && e.rateDate <= upTo);
  });
}
