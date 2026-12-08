/**
 * The History Chart's browser controller (Story 2.1, AD-9, AD-17). Part of the page's initial JS,
 * so it stays tiny: its only runtime import is the tiny src/lib/track.ts (Story 8.2). Plot, Zod and
 * the labels live in the lazy draw module (rate-chart-draw.ts), loaded with a dynamic `import()`
 * only when the chart nears the viewport (IntersectionObserver, about one viewport ahead; at once
 * without IntersectionObserver).
 *
 * One fetch per load attempt; range changes and resizes redraw from the parsed records. A failure
 * (chunk, network, status, JSON, schema or pair) shows the message and "Try again", which retries.
 * The region is `aria-busy="true"` until the chart is drawn or has failed.
 *
 * Story 2.2: each draw also sets the plot's accessible name and the text summary, shows the "View
 * as table" toggle and, when the table is open, rebuilds it; a closed table is built when opened.
 * A failure hides the summary, the toggle and the table. The names, summary and table all come
 * from the lazy module; this file only places them.
 *
 * Story 2.3: the crosshair (pointer, touch and keys, the label chip and the live region) is wired
 * once by the lazy module's `attachCrosshair` and given each draw; a draw also shows the keyboard
 * shortcuts note. A failure resets the crosshair (hidden, live region cleared) and hides the note.
 *
 * Story 2.6: a centred chart (an Event page) carries `data-center` (an ISO Rate Date) and has no
 * Range chips; every draw passes the centre, with the default range for the axis, table and keys.
 *
 * Story 2.7: with an Event slice (`script[data-event-slice]`, read by the lazy module) each draw
 * passes the Events and places the Event Markers in the marker layer (`[data-chart-markers]`), with
 * `data-current-event` marking the Event page's own Event. The page's "Events in this range" list
 * (`[data-events-in-range]` with the same `data-pair`, outside the section) shows only the rows of
 * the Events drawn as markers, or its empty message; before a draw and after a failure every row shows.
 *
 * Story 2.8: markers closer than 44px are clustered on each draw (so on range change and resize);
 * Enter on the plot at a marker day opens that marker or cluster through the lazy `openMarkerFor`.
 *
 * Story 2.9: each load attempt also fetches the Large Moves file (`data-large-moves-url`) through the
 * lazy `loadLargeMoves`, in parallel with the rates and never awaited by the draw (it cannot fail:
 * any error gives no moves). The pair's unexplained move dates go to the crosshair on each draw,
 * and to the current draw when the file arrives after it. Once the current attempt's moves are
 * processed (loaded or failed), the root gets `data-large-moves="done"` (cleared on each attempt).
 *
 * Story 2.10: the root listens for `ll:show-date` (`{ date, place }`, from the Event sheet's "View on
 * chart" and `?event=`). When the drawn window lacks the date, the smallest Range chip (1M, 1Y, 5Y,
 * All) whose window holds it is checked and drawn; with `place` the crosshair is then placed on the
 * nearest published day and the plot focused (at once, so focus never waits on the load). Before the
 * records are loaded the request waits for the first draw. Its only import is the tiny, pure
 * src/lib/event-sheet.ts.
 *
 * Story 4.5: a chart with Range chips reads `range` and `type` from `location.search` once at setup
 * (the tiny, pure src/lib/chart-query.ts). A valid range checks its chip before the first draw; a
 * past-effects type is passed to every draw (chip changes and resizes keep it). Each such draw fills
 * the status line (`[data-chart-highlight]`, role="status") with the lazy module's text and a "Show
 * all events" link (the landing address without `type`); the line is unhidden (empty) at setup so its first fill is announced, refilled only when its text changes, and hidden on a failure with the type words. Focus never moves. The list
 * rows of that type show their type word. Without a type the status line stays hidden and empty.
 * The address is never rewritten.
 *
 * Follow-up of 2026-12-08: a chart with `data-index="lira"` (the Turkish lira page) fetches the Lira
 * Basket's history as usual, turns it into the lira strength index with the lazy `toLiraIndex` (a
 * history without the base day fails like any unusable file) and draws it with `kind` "liraIndex".
 * Its `chart_view` carries the pair "TRY".
 */
import { isEnabledLocale } from "../../i18n/locales";
import { parseChartQuery, withoutTypeParam } from "../../lib/chart-query";
import { rangeForDate, SHOW_DATE_EVENT, type ShowDateDetail } from "../../lib/event-sheet";

import { trackChartInView } from "../../lib/track";
import type { ChartKind } from "./kind";

type DrawModule = typeof import("./rate-chart-draw");
type Records = Awaited<ReturnType<DrawModule["loadRates"]>>;
type Lang = Parameters<DrawModule["renderChart"]>[4];
type RangeValue = Parameters<DrawModule["renderChart"]>[2];

/** The range of a centred chart: CENTRED_RANGE in range.ts (this file imports only src/lib/track.ts at runtime). */
const CENTRED_RANGE = "1Y" as RangeValue;

const loadDrawModule = (): Promise<DrawModule> => import("./rate-chart-draw");

/** Sets up every History Chart in `doc`. */
export function setUpRateCharts(doc: Document): void {
  for (const root of doc.querySelectorAll<HTMLElement>("[data-rate-chart]")) setUp(root);
}

function setUp(root: HTMLElement): void {
  const url = root.dataset.url ?? "";
  const largeMovesUrl = root.dataset.largeMovesUrl ?? "";
  const pair = root.dataset.pair ?? "";
  const lang = (root.dataset.lang ?? "") as Lang;
  const plot = root.querySelector<HTMLElement>("[data-chart-plot]");
  const skeleton = root.querySelector<HTMLElement>("[data-chart-skeleton]");
  const error = root.querySelector<HTMLElement>("[data-chart-error]");
  const retry = root.querySelector<HTMLButtonElement>("[data-chart-retry]");
  const rangeCaption = root.querySelector<HTMLElement>("[data-chart-range-caption]");
  const sourceCaption = root.querySelector<HTMLElement>("[data-chart-source-caption]");
  const summary = root.querySelector<HTMLElement>("[data-chart-summary]");
  const toggle = root.querySelector<HTMLButtonElement>("[data-chart-table-toggle]");
  const tableBox = root.querySelector<HTMLElement>("[data-chart-table]");
  const keysNote = root.querySelector<HTMLElement>("[data-chart-keys]");
  const overlay = root.querySelector<HTMLElement>("[data-chart-crosshair]");
  const rule = root.querySelector<HTMLElement>("[data-chart-crosshair-rule]");
  const dot = root.querySelector<HTMLElement>("[data-chart-crosshair-dot]");
  const label = root.querySelector<HTMLElement>("[data-chart-label]");
  const live = root.querySelector<HTMLElement>("[data-chart-live]");
  if (!plot || !skeleton || !error || !retry || !rangeCaption || !sourceCaption || !summary || !toggle || !tableBox) return;
  if (!keysNote || !overlay || !rule || !dot || !label || !live) return;
  const pegText = root.dataset.pegText ?? null;
  // Story 7.7 (D3): the language the peg line is shown in when the reviewed text fell back.
  // Validated like the Converter's caption languages (src/i18n/locales.ts is tiny and pure too).
  const pegLangRaw = root.dataset.pegLang;
  const pegLang: Lang | null = pegLangRaw !== undefined && isEnabledLocale(pegLangRaw) ? pegLangRaw : null;
  const center = root.dataset.center || undefined;
  // `data-index="lira"`: LIRA_INDEX_ATTR in kind.ts (only types are imported from there).
  const kind: ChartKind = root.dataset.index === "lira" ? "liraIndex" : "rate";
  const currentEvent = root.dataset.currentEvent || undefined;
  const markers = root.querySelector<HTMLElement>("[data-chart-markers]");
  const list = [...root.ownerDocument.querySelectorAll<HTMLElement>("[data-events-in-range]")].find((el) => el.dataset.pair === pair) ?? null;
  const listRows = list ? [...list.querySelectorAll<HTMLElement>("[data-event-id]")] : [];
  const listEmpty = list?.querySelector<HTMLElement>("[data-events-empty]") ?? null;
  const status = root.querySelector<HTMLElement>("[data-chart-highlight]");
  // Story 4.5: the address's range and past-effects type (a chart with Range chips only).
  const query = center === undefined ? parseChartQuery(location.search) : { range: null, type: null };
  // "Show all events": the landing address without `type`, taken now (the Event sheet may push its own address later).
  const showAllHref = query.type === null ? "" : withoutTypeParam(location.href);
  if (query.range !== null) {
    const chip = root.querySelector<HTMLInputElement>(`input[data-chart-range][value="${query.range}"]`);
    if (chip) chip.checked = true;
  }
  // An empty live region present before its first fill, so the first status text is announced.
  if (query.type !== null && status) status.hidden = false;
  /** The last status text and link label shown, so an unchanged redraw does not re-announce it. */
  let lastStatus = "";

  /** Shows the type word on the list rows of `eventType` (Story 4.5); none when null. */
  function showTypeWords(eventType: string | null): void {
    for (const row of listRows) {
      const word = row.querySelector<HTMLElement>("[data-event-type-word]");
      if (word) word.hidden = eventType === null || row.dataset.eventType !== eventType;
    }
  }

  // Busy from the moment the script runs (never in the markup, so a page without JS is not stuck busy).
  root.setAttribute("aria-busy", "true");

  let mod: DrawModule | null = null;
  let records: Records | null = null;
  let loading = false;
  let lastWidth = -1;
  let drawn: ReturnType<DrawModule["renderChart"]> | null = null;
  let crosshair: ReturnType<DrawModule["attachCrosshair"]> | null = null;
  let events: ReturnType<DrawModule["readEventSlice"]> = [];
  let moves: Awaited<ReturnType<DrawModule["loadLargeMoves"]>> = [];
  let unexplained: ReadonlySet<string> = new Set();
  /** Counts load attempts, so a Large Moves file from an older attempt is ignored. */
  let attempt = 0;
  /** An `ll:show-date` request waiting for the records (Story 2.10). */
  let pendingShow: ShowDateDetail | null = null;

  /** The pair's unexplained Large Move dates from the current moves and Event slice. */
  function refreshUnexplained(): void {
    unexplained = mod && moves.length > 0 ? mod.unexplainedMoveDates(moves, pair, events) : new Set();
  }

  /** Shows the list rows of the Events drawn (`ids`), or every row when no draw is given. */
  function filterList(ids?: ReadonlySet<string>): void {
    let shown = 0;
    for (const row of listRows) {
      row.hidden = ids !== undefined && !ids.has(row.dataset.eventId ?? "");
      if (!row.hidden) shown += 1;
    }
    if (listEmpty) listEmpty.hidden = shown > 0;
  }

  const checkedRange = (): RangeValue =>
    (root.querySelector<HTMLInputElement>("input[data-chart-range]:checked")?.value ?? "1Y") as RangeValue;
  const reducedMotion = (): boolean => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  const tableOpen = (): boolean => toggle!.getAttribute("aria-expanded") === "true";

  /** Shows (building it from the latest draw) or hides the table, and syncs `aria-expanded`. */
  function setTable(open: boolean): void {
    toggle!.setAttribute("aria-expanded", String(open));
    if (open && drawn) tableBox!.replaceChildren(drawn.table());
    else tableBox!.replaceChildren();
    tableBox!.hidden = !open;
  }

  function showError(): void {
    drawn = null;
    crosshair?.reset();
    live!.textContent = "";
    keysNote!.hidden = true;
    summary!.hidden = true;
    toggle!.hidden = true;
    setTable(false);
    plot?.querySelector("svg")?.remove();
    markers?.replaceChildren();
    filterList();
    if (status) {
      status.hidden = true;
      status.replaceChildren();
      lastStatus = "";
    }
    if (query.type !== null) showTypeWords(null);
    skeleton!.hidden = true;
    plot!.hidden = true;
    error!.hidden = false;
    rangeCaption!.hidden = true;
    sourceCaption!.hidden = true;
    root.removeAttribute("aria-busy");
    delete root.dataset.drawnRange;
  }

  function draw(fade: boolean): void {
    if (!mod || !records) return;
    const range = center === undefined ? checkedRange() : CENTRED_RANGE;
    try {
      plot!.hidden = false;
      drawn = mod.renderChart(plot!, records, range, pair, lang, center, events, query.type, kind);
    } catch {
      showError();
      return;
    }
    skeleton!.hidden = true;
    error!.hidden = true;
    plot!.querySelector("svg")?.remove();
    plot!.append(drawn.svg);
    lastWidth = plot!.clientWidth;
    if (fade && !reducedMotion()) {
      // A fade-in of at most 150ms (the transition lives in CSS; none under reduced motion).
      plot!.classList.add("rate-chart__plot--fading");
      void plot!.offsetWidth;
      plot!.classList.remove("rate-chart__plot--fading");
    }
    plot!.dataset.windowStart = drawn.start;
    plot!.dataset.windowEnd = drawn.end;
    plot!.dataset.segments = String(drawn.segments);
    rangeCaption!.textContent = drawn.captions.range ?? "";
    rangeCaption!.hidden = drawn.captions.range === null;
    sourceCaption!.textContent = drawn.captions.source;
    sourceCaption!.hidden = false;
    plot!.setAttribute("aria-label", drawn.name);
    summary!.textContent = drawn.summary;
    summary!.hidden = false;
    toggle!.hidden = false;
    keysNote!.hidden = false;
    setTable(tableOpen());
    const open = mod.openMarkerFor;
    crosshair ??= mod.attachCrosshair({ plot: plot!, overlay: overlay!, rule: rule!, dot: dot!, label: label!, live: live! }, lang, pegText, (id) => {
      if (markers) open(markers, id);
    }, pegLang, kind);
    crosshair.update({ ...drawn, unexplained }, range);
    if (markers) mod.placeMarkers(markers, drawn, lang, currentEvent);
    filterList(new Set(drawn.events.map((e) => e.id)));
    showHighlight(drawn.highlight);
    root.dataset.drawnRange = range;
    root.removeAttribute("aria-busy");
    // Story 8.2: `chart_view` once this chart is drawn and in view (once per page load).
    trackChartInView(root, kind === "liraIndex" ? "TRY" : pair || undefined);
    if (pendingShow) {
      const request = pendingShow;
      pendingShow = null;
      showDate(request);
    }
  }

  /** Story 4.5: fills and shows the status line for a highlighted type (never moving focus). */
  function showHighlight(highlight: ReturnType<DrawModule["renderChart"]>["highlight"]): void {
    if (!highlight) return;
    showTypeWords(highlight.eventType);
    if (!status) return;
    status.hidden = false;
    const key = `${highlight.status}\u0000${highlight.showAll}`;
    if (key === lastStatus) return;
    lastStatus = key;
    const link = status.ownerDocument.createElement("a");
    link.className = "rate-chart__show-all";
    link.href = showAllHref;
    link.textContent = highlight.showAll;
    status.replaceChildren(`${highlight.status} `, link);
  }


  /** Story 2.10: brings `date` into the drawn window (checking a wider chip if needed), then places the crosshair. */
  function showDate(request: ShowDateDetail): void {
    if (!mod || !records || !drawn) {
      pendingShow = request;
      return;
    }
    const { date, place } = request;
    if (center === undefined && !(date >= drawn.start && date <= drawn.end)) {
      const first = records[0]?.date;
      const last = records.at(-1)?.date;
      const range = first !== undefined && last !== undefined ? rangeForDate(date, first, last) : null;
      const chip = range === null ? null : root.querySelector<HTMLInputElement>(`input[data-chart-range][value="${range}"]`);
      if (chip && !chip.checked) {
        chip.checked = true;
        draw(true);
      }
    }
    if (place && drawn && crosshair) {
      crosshair.placeOn(date);
      plot!.focus();
    }
  }

  async function load(): Promise<void> {
    if (loading) return;
    loading = true;
    // Hiding the focused "Try again" would drop focus to <body>: keep it in the region, on its heading.
    if (retry!.contains(document.activeElement)) root.querySelector<HTMLElement>("h2")?.focus();
    error!.hidden = true;
    plot!.hidden = false;
    skeleton!.hidden = false;
    root.setAttribute("aria-busy", "true");
    const current = ++attempt;
    delete root.dataset.largeMoves;
    try {
      mod = await loadDrawModule();
      if (largeMovesUrl) {
        void mod.loadLargeMoves(largeMovesUrl, pair).then((loaded) => {
          if (current !== attempt) return;
          moves = loaded;
          refreshUnexplained();
          // Arrived after the draw: give the current draw the dates (the crosshair stays where it is).
          if (drawn && crosshair) crosshair.update({ ...drawn, unexplained }, (root.dataset.drawnRange ?? "1Y") as RangeValue);
          root.dataset.largeMoves = "done";
        });
      }
      const loaded = await mod.loadRates(url, pair);
      records = kind === "liraIndex" ? mod.toLiraIndex(loaded) : loaded;
      events = mod.readEventSlice(root);
      refreshUnexplained();
    } catch {
      records = null;
      loading = false;
      showError();
      return;
    }
    loading = false;
    draw(false);
  }

  root.addEventListener("change", (event) => {
    if ((event.target as HTMLElement | null)?.matches?.("input[data-chart-range]")) draw(true);
  });

  root.addEventListener(SHOW_DATE_EVENT, (event) => {
    const detail = (event as CustomEvent<Partial<ShowDateDetail> | null>).detail;
    if (typeof detail?.date !== "string") return;
    const request: ShowDateDetail = { date: detail.date, place: detail.place === true };
    // Focus moves at once (the plot is focusable before it is drawn), so it never waits on the load.
    if (request.place) plot.focus();
    showDate(request);
  });

  toggle.addEventListener("click", () => {
    setTable(!tableOpen());
  });

  retry.addEventListener("click", () => {
    void load();
  });

  if (typeof ResizeObserver === "function") {
    let frame = 0;
    new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (records && !plot.hidden && plot.clientWidth !== lastWidth) draw(false);
      });
    }).observe(plot);
  }

  if (typeof IntersectionObserver === "function") {
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          void load();
        }
      },
      { rootMargin: "100% 0% 100% 0%" },
    );
    io.observe(root);
  } else {
    void load();
  }
}
