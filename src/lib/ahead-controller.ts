/**
 * What's Ahead's browser filter (Story 4.4, FR-13). Run once on load: hides every row of
 * `[data-upcoming-list]` dated before today (Istanbul, browser clock) with the `hidden` attribute
 * and, when none is left, hides the list and reveals the build-rendered `[data-ahead-empty]` block.
 * No timer, no back/forward-cache re-run, no focus moves, no live region. Any throw leaves the
 * build-time state.
 *
 * Story 4.6: when the address names a row this hid (`#upcoming-{id}`, e.g. a Home "Coming up" link
 * followed after its date passed), the first shown row, or the empty state, is scrolled into view
 * with the default (instant) behaviour, so the visitor never lands on nothing. Focus never moves.
 *
 * Imports only the pure filter (and through it the Istanbul clock): never Plot, never fetch.
 */
import { upcomingVisibility } from "./upcoming-filter";

/** Filters the What's Ahead list in `doc`. `now` is injectable (tests fix the page clock). */
export function setUpAheadFilter(doc: Document, now: () => Date = () => new Date()): void {
  try {
    const list = doc.querySelector<HTMLElement>("[data-upcoming-list]");
    if (!list) return; // Build-time empty state: nothing to do.
    const rows = [...list.querySelectorAll<HTMLElement>("li[data-upcoming-row]")];
    const { hidden, allPast } = upcomingVisibility(
      rows.map((row) => row.getAttribute("data-date")),
      now(),
    );
    const empty = allPast ? doc.querySelector<HTMLElement>("[data-ahead-empty]") : null;
    if (allPast && !empty) return; // No empty state to show: never leave a blank page.
    rows.forEach((row, i) => {
      if (hidden[i]) row.hidden = true;
    });
    if (allPast && empty) {
      list.hidden = true;
      empty.hidden = false;
    }
    const target = staleHashTarget(doc, rows, hidden, empty);
    target?.scrollIntoView();
  } catch {
    // Keep the build-time state.
  }
}

/**
 * When the address fragment names a row in `rows` that is now hidden, the element to show instead:
 * the first row still shown, else the empty state; `null` when the fragment names no hidden row.
 */
export function staleHashTarget(doc: Document, rows: readonly HTMLElement[], hidden: readonly boolean[], empty: HTMLElement | null): HTMLElement | null {
  const hash = doc.location?.hash ?? "";
  if (hash.length < 2) return null;
  let id: string;
  try {
    id = decodeURIComponent(hash.slice(1));
  } catch {
    id = hash.slice(1);
  }
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0 || !hidden[index]) return null;
  return rows.find((_row, i) => !hidden[i]) ?? empty;
}
