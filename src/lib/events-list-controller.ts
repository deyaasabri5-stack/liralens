/**
 * The Events list in the browser (Story 2.11, FR-37, UX-DR64), for the markup of
 * src/pages/[lang]/events/index.astro. Static hosting cannot filter by query, so the built page lists
 * every Event and this controller filters it:
 *
 * - On load: the filters of `location.search` (src/lib/events-filter.ts; unknown values ignored) set
 *   the two selects, rows that do not match get `hidden`, and the count is updated.
 * - On a select `change` or the form's `submit` (default prevented): the same, then the address is
 *   replaced (`history.replaceState`) with `eventsPath(lang, filters)`.
 * - The count ("6 events") is the text of a polite live region (made live after the initial filter); with no match it says
 *   `Events.noMatch` and the "Clear filters" link shows. That link resets the filters in place.
 *
 * Language and strings come from data attributes on the `[data-events-list]` root. No `astro:`
 * import, no Plot.
 */
import type { Locale } from "../../site.config";
import { matchesEventFilters, parseEventFilters, type EventFilters, type FilterableEvent } from "./events-filter";
import { eventsPath } from "./routes";

/** The row's filter fields from its `data-type` and `data-pairs` (`*` for a lira-wide Event). */
function rowEvent(row: HTMLElement): FilterableEvent {
  const pairs = row.dataset.pairs ?? "";
  return pairs === "*"
    ? { type: row.dataset.type ?? "", scope: "lira-wide" }
    : { type: row.dataset.type ?? "", scope: "pairs", pairs: pairs.split(" ").filter((p) => p !== "") };
}

function setUpEventsList(root: HTMLElement): void {
  const lang = root.dataset.lang as Locale;
  const form = root.querySelector<HTMLFormElement>("[data-events-form]");
  const typeSelect = root.querySelector<HTMLSelectElement>("[data-events-type]");
  const pairSelect = root.querySelector<HTMLSelectElement>("[data-events-pair]");
  const count = root.querySelector<HTMLElement>("[data-events-count]");
  const empty = root.querySelector<HTMLElement>("[data-events-empty]");
  const clear = root.querySelector<HTMLAnchorElement>("[data-events-clear]");
  const rows = [...root.querySelectorAll<HTMLElement>("[data-events-row]")];
  if (!form || !typeSelect || !pairSelect || !count || !empty || !clear) return;

  const countText = (n: number): string => {
    if (n === 0) return root.dataset.noMatch ?? "";
    return n === 1 ? (root.dataset.countOne ?? "") : (root.dataset.countOther ?? "").replace("{count}", String(n));
  };

  /** The filters the selects show now (empty "All" values dropped, unknown values ignored). */
  const selected = (): EventFilters => {
    const params = new URLSearchParams();
    if (typeSelect.value !== "") params.set("type", typeSelect.value);
    if (pairSelect.value !== "") params.set("pair", pairSelect.value);
    return parseEventFilters(params);
  };

  const show = (filters: EventFilters): void => {
    let shown = 0;
    for (const row of rows) {
      const match = matchesEventFilters(rowEvent(row), filters);
      row.hidden = !match;
      if (match) shown += 1;
    }
    const text = countText(shown);
    if (count.textContent !== text) count.textContent = text;
    empty.hidden = shown !== 0;
  };

  const apply = (): void => {
    const filters = selected();
    show(filters);
    history.replaceState(history.state, "", eventsPath(lang, filters));
  };

  const initial = parseEventFilters(new URLSearchParams(location.search));
  typeSelect.value = initial.type ?? "";
  pairSelect.value = initial.pair ?? "";
  show(initial);
  // Live only from here: the count set from the address on load is not announced.
  count.setAttribute("aria-live", "polite");

  typeSelect.addEventListener("change", apply);
  pairSelect.addEventListener("change", apply);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    apply();
  });
  clear.addEventListener("click", (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    typeSelect.value = "";
    pairSelect.value = "";
    apply();
    // The link is hidden now: keep focus in the filters.
    typeSelect.focus();
  });
}

/** Wires every Events list in `doc`. */
export function setUpEventsLists(doc: Document): void {
  for (const root of doc.querySelectorAll<HTMLElement>("[data-events-list]")) setUpEventsList(root);
}
