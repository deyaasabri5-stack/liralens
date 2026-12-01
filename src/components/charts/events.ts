/**
 * Pure Event helpers of the History Chart (Story 2.7): which Events of the page's slice fall in the
 * drawn window, which record a marker sits on, and which table row lists each Event. No Plot and
 * no DOM, so they are unit-tested directly (tests/unit/chart-events.test.ts).
 */
import { explainingEvent } from "../../lib/analytics/largeMoves";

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

/** One placed marker (Story 2.8): its centre in CSS px and its Event. */
export interface MarkerPoint<E> {
  readonly x: number;
  readonly y: number;
  readonly event: E;
}

/** A group of markers drawn as one: a lone marker (one member) or a cluster; centre = mean of members. */
export interface MarkerGroup<E> {
  readonly x: number;
  readonly y: number;
  readonly members: readonly MarkerPoint<E>[];
}

/** The marker hit area (CSS px): markers whose centres are closer than this merge into a cluster. */
export const MARKER_MIN_DISTANCE = 44;

/**
 * Single-linkage clustering of the markers (Story 2.8, UX-DR26): two points join when their centres
 * are closer than `minDistance` (Euclidean, CSS px; exactly `minDistance` does not join), and
 * joining is transitive, so a chain merges into one group. Groups are ordered by their smallest x;
 * members by rateDate then id. Pure: re-run on every draw (range change, resize).
 */
export function clusterMarkers<E extends { readonly rateDate: string; readonly id: string }>(
  points: readonly MarkerPoint<E>[],
  minDistance: number = MARKER_MIN_DISTANCE,
): MarkerGroup<E>[] {
  const n = points.length;
  const parent = points.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = points[i]!;
      const b = points[j]!;
      if (Math.hypot(a.x - b.x, a.y - b.y) < minDistance) parent[find(i)] = find(j);
    }
  }
  const byRoot = new Map<number, MarkerPoint<E>[]>();
  points.forEach((p, i) => {
    const root = find(i);
    const members = byRoot.get(root);
    if (members) members.push(p);
    else byRoot.set(root, [p]);
  });
  const byDateThenId = (a: MarkerPoint<E>, b: MarkerPoint<E>) =>
    a.event.rateDate < b.event.rateDate ? -1 : a.event.rateDate > b.event.rateDate ? 1 : a.event.id < b.event.id ? -1 : a.event.id > b.event.id ? 1 : 0;
  return [...byRoot.values()]
    .map((members) => ({
      x: members.reduce((s, p) => s + p.x, 0) / members.length,
      y: members.reduce((s, p) => s + p.y, 0) / members.length,
      minX: Math.min(...members.map((p) => p.x)),
      members: members.sort(byDateThenId),
    }))
    .sort((a, b) => a.minX - b.minX)
    .map(({ x, y, members }) => ({ x, y, members }));
}

/**
 * The index in `records` (ascending) of the record a marker for `rateDate` sits on (as
 * `markerRecord`), or -1 when none is on or before it.
 */
export function markerIndex(records: readonly { readonly date: string }[], rateDate: string): number {
  let lo = 0;
  let hi = records.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (records[mid]!.date <= rateDate) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/** The marker days (Story 2.8): the indices of the records the Events' markers sit on, unique and ascending. */
export function markerDays(records: readonly { readonly date: string }[], events: readonly { readonly rateDate: string }[]): number[] {
  const days = new Set<number>();
  for (const e of events) {
    const i = markerIndex(records, e.rateDate);
    if (i >= 0) days.add(i);
  }
  return [...days].sort((a, b) => a - b);
}

/** The Events whose marker sits on `records[index]`, in their order. */
export function eventsOnDay<E extends { readonly rateDate: string }>(
  records: readonly { readonly date: string }[],
  events: readonly E[],
  index: number,
): E[] {
  return events.filter((e) => markerIndex(records, e.rateDate) === index);
}

/**
 * The record index after `[` (previous) or `]` (next) at `index` (null: no crosshair), over the
 * marker days `days` (ascending): `]` goes to the first marker day after `index`, `[` to the last
 * before it; with no crosshair `]` goes to the first marker day and `[` to the last. With none in
 * that direction it stays at `index`. `null` when there are no marker days (nothing happens).
 */
export function stepEventDay(days: readonly number[], index: number | null, key: "[" | "]"): number | null {
  if (days.length === 0) return null;
  if (index === null) return key === "]" ? days[0]! : days[days.length - 1]!;
  if (key === "]") return days.find((d) => d > index) ?? index;
  for (let i = days.length - 1; i >= 0; i--) if (days[i]! < index) return days[i]!;
  return index;
}

/**
 * The Rate Dates of the pair's unexplained Large Moves (Story 2.9, FR-12): the dates of `moves`
 * with `move.pair === pair` that no Event explains, decided only by `explainingEvent` (AD-18).
 * `events` is the page's Event slice, already filtered to the pair (`appliesToPair`), so each entry
 * is passed to the matcher as `scope: "lira-wide"` (it applies to this pair either way). The whole
 * slice is used, not only the Events drawn in the current window.
 */
export function unexplainedMoveDates(
  moves: readonly { readonly pair: string; readonly date: string }[],
  pair: string,
  events: readonly { readonly id: string; readonly rateDate: string }[],
): Set<string> {
  const matchable = events.map((e) => ({ id: e.id, rateDate: e.rateDate, scope: "lira-wide" }));
  const dates = new Set<string>();
  for (const move of moves) {
    if (move.pair !== pair) continue;
    if (explainingEvent(move, matchable) === null) dates.add(move.date);
  }
  return dates;
}
