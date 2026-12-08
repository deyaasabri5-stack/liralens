/**
 * EVDS dates → TCMB bulletin dates (user decision 2026-12-08). Pure functions, no I/O.
 *
 * TCMB announces its indicative rates at 15:30 in a daily bulletin dated that day (TCMB's public
 * bulletin archive, checked by hand as evidence only; it is never a data source, NFR-C1). EVDS files
 * the same values one row later:
 * under the **next EVDS row's date** (the working day the rates apply to). The site uses the bulletin
 * date as the Rate Date, so every fetched EVDS record is moved back to the date of the EVDS row
 * before it. Proven against the bulletin archive on 2026-12-08 (pipeline/README.md, "How EVDS dates
 * a Rate"):
 *
 * - Ordinary days and Friday → Monday: bulletin 07.12.2026 = EVDS 08-12-2026; bulletin Fri
 *   04.12.2026 = EVDS Mon 07-12-2026; bulletin Fri 10.08.2018 = EVDS 13-08-2018.
 * - Half-day eves (and a few holidays EVDS filled in, e.g. 2018-01-01) have **no bulletin**, but EVDS
 *   still has a row on them carrying the previous bulletin, and the next EVDS row repeats it exactly
 *   (bulletin 18.03.2026 = EVDS 19-03-2026 (eve) = EVDS 23-03-2026). That repeated row is dropped:
 *   it holds no new bulletin, and its "previous row" (the eve) is not a bulletin day.
 *
 * A repeat is recognised across series, never from one series alone: consecutive real bulletins can
 * carry the same USD value (17 and 18 Oct 2022 are both 18.5663 in two different bulletins). A row
 * is a repeat when at least `MIN_REPEAT_SERIES` series have a value on it and on the row before, and
 * every one of them is unchanged. Rows with no previous row (the first EVDS row fetched) are dropped,
 * since their bulletin date is unknown; the query starts early enough that this is never a stored date.
 *
 * Plain, erasable TypeScript only: Node runs pipeline files with built-in type stripping.
 */

/** Series that must all be unchanged for a row to count as a repeat of the row before it. */
export const MIN_REPEAT_SERIES = 2;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The part of a fetched EVDS record the mapping reads. */
export interface DatedValue {
  readonly date: string;
  readonly value: number;
}

/**
 * The bulletin date of every EVDS row date in `series` (all fetched series together, by pair):
 * `evdsDate → bulletinDate`, or `→ null` when the row is dropped (a repeat, or the first row).
 * Dates that are not `YYYY-MM-DD` are not in the map (callers keep them so validation reports them).
 */
export function bulletinDateMap(series: ReadonlyMap<string, readonly DatedValue[]>): Map<string, string | null> {
  const values = new Map<string, Map<string, number>>();
  const all = new Set<string>();
  for (const [pair, records] of series) {
    const byDate = new Map<string, number>();
    for (const r of records) {
      if (!ISO_DATE.test(r.date)) continue;
      byDate.set(r.date, r.value);
      all.add(r.date);
    }
    values.set(pair, byDate);
  }
  const dates = [...all].sort();
  const map = new Map<string, string | null>();
  for (let i = 0; i < dates.length; i += 1) {
    const date = dates[i]!;
    const prev = i > 0 ? dates[i - 1]! : null;
    if (prev === null) {
      map.set(date, null);
      continue;
    }
    let compared = 0;
    let unchanged = 0;
    for (const byDate of values.values()) {
      const now = byDate.get(date);
      const before = byDate.get(prev);
      if (now === undefined || before === undefined) continue;
      compared += 1;
      if (now === before) unchanged += 1;
    }
    const repeat = compared >= MIN_REPEAT_SERIES && unchanged === compared;
    map.set(date, repeat ? null : prev);
  }
  return map;
}

/**
 * Every record of `series` moved to its bulletin date (`bulletinDateMap`), dropping repeated rows,
 * records whose bulletin date is before `from(pair)` (`FIRST_DATE`, or a series' later `since`) and,
 * as a guard, any after `today` (a bulletin is never dated in the future). A record whose date is not
 * `YYYY-MM-DD` is kept unchanged so validation reports it. Order is kept.
 */
export function toBulletinDates<T extends DatedValue>(
  series: ReadonlyMap<string, readonly T[]>,
  from: (pair: string) => string,
  today: string,
): Map<string, T[]> {
  const map = bulletinDateMap(series);
  const out = new Map<string, T[]>();
  for (const [pair, records] of series) {
    const start = from(pair);
    const moved: T[] = [];
    for (const r of records) {
      if (!ISO_DATE.test(r.date)) {
        moved.push(r);
        continue;
      }
      const bulletin = map.get(r.date) ?? null;
      if (bulletin === null || bulletin < start || bulletin > today) continue;
      moved.push({ ...r, date: bulletin });
    }
    out.set(pair, moved);
  }
  return out;
}
