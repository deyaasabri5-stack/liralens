/**
 * The History Chart's lazy draw module (Story 2.1, AD-9, AD-17). The only module that imports
 * Observable Plot, and it is only ever loaded with a dynamic `import()` from
 * rate-chart-controller.ts (enforced by scripts/lint.mjs), so Plot and Zod never count toward a
 * page's initial JS.
 *
 * - `loadRates` fetches one pair's `/data/rates/{CODE}.json` and validates it against `RatesFile`.
 * - `renderChart` draws one line for a range: published Rate Dates only, broken at outages. It also
 *   returns the plot's accessible name, the text summary and a builder of the "View as table"
 *   `<table>` (Story 2.2), all from the same records in view, and (Story 2.3) the records and the
 *   pixel mapping the crosshair needs.
 * - `attachCrosshair` (re-exported from crosshair-view.ts) wires the crosshair to one plot.
 * - Story 2.7: `renderChart` takes the page's Event slice and returns the Events in the window
 *   (counted in the summary, listed in the table); `readEventSlice` and `placeMarkers` (re-exported
 *   from marker-view.ts) read the slice and draw the Event Markers after the SVG is attached.
 * - Story 2.8: `placeMarkers` clusters markers closer than 44px; `openMarkerFor` (Enter on the plot)
 *   follows a marker or opens its cluster; the crosshair reads `events` for `[`/`]` and its text.
 * - Story 2.9: `loadLargeMoves` fetches `/data/derived/large-moves.json` (never throws: any failure
 *   gives no moves) and `unexplainedMoveDates` (re-exported from events.ts) picks the pair's moves
 *   no Event explains, for the crosshair's "No explanation recorded yet" sentence.
 *
 * - Story 4.5: `renderChart` takes the highlighted past-effects type (from the address, parsed by the
 *   controller) and returns its count in the window, the status line's text and the "Show all
 *   events" label (all strings live here, never in the initial JS); the summary states the count and
 *   `placeMarkers` marks each marker `data-highlight="match"` or `"dim"`.
 *
 * - Follow-up of 2026-12-08: `toLiraIndex` turns the Lira Basket's history into the lira strength
 *   index (src/lib/analytics/liraIndex.ts), and `renderChart`'s `kind` words and formats that chart.
 *
 * Colors and sizes come from tokens.css through CSS: the line is `currentColor`, coloured by
 * `.rate-chart__line { color: var(--color-chart-line) }`; the plot's block size, margins and
 * label size are read from the container's computed style.
 */
import * as Plot from "@observablehq/plot";
import type { Locale } from "../../../site.config";
import { t } from "../../i18n/t";
import { liraIndexSeries } from "../../lib/analytics/liraIndex";
import { CALENDARS, type UpcomingEventType } from "../../lib/calendars";
import { LargeMovesFile, RatesFile, type LargeMove, type Rate } from "../../lib/data/schemas";
import {
  CENTRED_RANGE,
  TICK_UNIT,
  centredWindow,
  chartCaptions,
  chartTicks,
  isoToUtcDate,
  lineSegments,
  minusDays,
  rangeWindow,
  tickLabel,
  utcDateToIso,
  type ChartCaptions,
  type Range,
} from "./range";
import type { EventSliceEntry } from "../../lib/content/event-slice";
import type { EventTypeName } from "../../lib/content/event-types";
import { drawableEvents } from "./events";
import { formatChartValue, type ChartKind } from "./kind";
import { chartName, chartSummary } from "./summary";
import { chartTable } from "./table";

export { attachCrosshair, type Crosshair } from "./crosshair-view";
export { openMarkerFor, placeMarkers, readEventSlice } from "./marker-view";
export { unexplainedMoveDates } from "./events";

const DAY_MS = 86_400_000;

/**
 * Fetches and validates the pair's history. Throws on a network error, a non-OK status, invalid
 * JSON, a file that fails `RatesFile`, or a file for another pair.
 */
export async function loadRates(url: string, pair: string, fetchImpl: typeof fetch = fetch): Promise<Rate[]> {
  const response = await fetchImpl(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const json: unknown = await response.json();
  const parsed = RatesFile.safeParse(json);
  if (!parsed.success) throw new Error(`${url}: does not match RatesFile`);
  if (parsed.data[0]?.pair !== pair) throw new Error(`${url}: holds ${parsed.data[0]?.pair}, not ${pair}`);
  return parsed.data;
}

/**
 * The lira strength index from the Lira Basket's history (`loadRates` of BASKET/TRY): same dates,
 * sources and pair, each value replaced by the index. Throws when the history has no record on the
 * index's base day (the chart then shows its load failure, like any unusable file).
 */
export function toLiraIndex(records: readonly Rate[]): Rate[] {
  const series = liraIndexSeries(records);
  if (series === null || series.length === 0) throw new Error("toLiraIndex: the Basket history has no record on the base day");
  return series;
}

/**
 * Fetches the Large Moves file (Story 2.9) and keeps the rows of `pair`. Never throws: a network
 * error, a non-OK status, invalid JSON or a file that fails `LargeMovesFile` gives `[]`, so the chart
 * works without it and shows no gap sentence.
 */
export async function loadLargeMoves(url: string, pair: string, fetchImpl: typeof fetch = fetch): Promise<LargeMove[]> {
  try {
    const response = await fetchImpl(url);
    if (!response.ok) return [];
    const parsed = LargeMovesFile.safeParse(await response.json());
    return parsed.success ? parsed.data.filter((m) => m.pair === pair) : [];
  } catch {
    return [];
  }
}

/** A length custom property of `el` (e.g. `--chart-block-size`) in CSS pixels, or `fallback`. */
function cssLength(el: Element, name: string, fallback: number): number {
  const value = Number.parseFloat(getComputedStyle(el).getPropertyValue(name));
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

export interface DrawnChart {
  readonly svg: SVGSVGElement | HTMLElement;
  readonly captions: ChartCaptions;
  readonly start: string;
  readonly end: string;
  readonly segments: number;
  /** The focusable plot's accessible name ("USD/TRY history chart, past year"). */
  readonly name: string;
  /** The text summary below the chart. */
  readonly summary: string;
  /** Builds the "View as table" `<table>` of the records in view (not attached). */
  readonly table: () => HTMLTableElement;
  /** The records in view, ascending (Story 2.3: the crosshair snaps only to these). */
  readonly records: readonly Rate[];
  /** The pair's whole history (the change of a day is taken against its previous record). */
  readonly history: readonly Rate[];
  /** The x position (SVG pixels) of a Rate Date. */
  readonly x: (iso: string) => number;
  /** The y position (SVG pixels) of a Rate value. */
  readonly y: (value: number) => number;
  /** The ISO date (rounded to the nearest UTC day) at an x position in SVG pixels. */
  readonly invertX: (px: number) => string;
  /** The plot frame's top and bottom (SVG pixels), for the crosshair rule. */
  readonly top: number;
  readonly bottom: number;
  /** The Events of the page's slice drawn as markers (Story 2.7): in the window, with a record on or before them in view; oldest first. */
  readonly events: readonly EventSliceEntry[];
  /** Story 4.5: the highlighted past-effects type, or null when the address names none. */
  readonly highlight: DrawnHighlight | null;
}

/** What the controller shows for a highlighted type (Story 4.5). */
export interface DrawnHighlight {
  /** The past-effects type the address names. */
  readonly type: UpcomingEventType;
  /** The Event type whose markers are highlighted (`CALENDARS[type].pastEffectsType`). */
  readonly eventType: EventTypeName;
  /** The Events of that type drawn as markers. */
  readonly count: number;
  /** The status line: "Showing past TCMB rate decisions", or the none-marked sentence when `count` is 0. */
  readonly status: string;
  /** The status line's link label: "Show all events". */
  readonly showAll: string;
}

/**
 * The `<table>` of `model`, built with DOM APIs only (`textContent`, never markup from data). Each
 * row's first cell (the date) is a `<th scope="row">`. A cell with hidden text shows its visible
 * text to sight only and reads the hidden text instead.
 */
export function buildTable(doc: Document, model: ReturnType<typeof chartTable>): HTMLTableElement {
  const table = doc.createElement("table");
  table.className = "rate-chart__table";
  const caption = doc.createElement("caption");
  caption.textContent = model.caption;
  const head = doc.createElement("thead");
  const headRow = doc.createElement("tr");
  for (const label of model.headers) {
    const th = doc.createElement("th");
    th.scope = "col";
    th.textContent = label;
    headRow.append(th);
  }
  head.append(headRow);
  if (model.eventColumn !== null) headRow.children[model.eventColumn]?.classList.add("rate-chart__cell--event");
  const body = doc.createElement("tbody");
  for (const cells of model.rows) {
    const tr = doc.createElement("tr");
    cells.forEach((cell, i) => {
      // The date names its row: a row header, so each Rate and change is read with its date.
      const td: HTMLTableCellElement = i === 0 ? doc.createElement("th") : doc.createElement("td");
      if (i === 0) td.scope = "row";
      if (i === model.eventColumn) td.className = "rate-chart__cell--event";
      if (cell.hiddenText === undefined && i !== model.eventColumn) {
        // Story 7.6: a lone value (date, Rate, change, source) sits in a <bdi>, so "+2.1%" keeps its
        // sign on the left in a right-to-left table; no isolate characters reach a copied cell.
        const value = doc.createElement("bdi");
        value.textContent = cell.text;
        td.append(value);
      } else if (cell.hiddenText === undefined) {
        td.textContent = cell.text;
      } else {
        const shown = doc.createElement("span");
        shown.setAttribute("aria-hidden", "true");
        shown.textContent = cell.text;
        const hidden = doc.createElement("span");
        hidden.className = "rate-chart__hidden";
        hidden.textContent = cell.hiddenText;
        td.append(shown, hidden);
      }
      tr.append(td);
    });
    body.append(tr);
  }
  table.append(caption, head, body);
  return table;
}

/**
 * Draws `records` for `range` into a new SVG sized to `container` (not attached; the caller swaps
 * it in). `records` must be non-empty and ascending (as `loadRates` returns them). With `center`
 * (Story 2.6, an ISO Rate Date) the window is `centredWindow` around it instead; `range` then only
 * sets the axis unit, the table sampling and the crosshair steps, and is always CENTRED_RANGE.
 * `events` is the page's Event slice (Story 2.7); only those dated in the window are used.
 * `highlight` (Story 4.5) is the past-effects type the address names, or null.
 * `kind` (follow-up of 2026-12-08): `"liraIndex"` names the chart, summary and table after the lira
 * strength index instead of `pair` (still the records' pair, for the captions) and formats its values.
 */
export function renderChart(
  container: HTMLElement,
  records: readonly Rate[],
  range: Range,
  pair: string,
  lang: Locale,
  center?: string,
  events: readonly EventSliceEntry[] = [],
  highlight: UpcomingEventType | null = null,
  kind: ChartKind = "rate",
): DrawnChart {
  const fmt = (v: number) => formatChartValue(v, lang, kind);
  // What the name, summary and table call the line: the pair, or the index's name.
  const label = kind === "liraIndex" ? t(lang, "Lira.indexName") : pair;
  // A centred chart always draws with CENTRED_RANGE; its period is named by the centre, or by the
  // actual days when the data cut the window short.
  if (center !== undefined) range = CENTRED_RANGE;
  const centred = center === undefined ? null : centredWindow(records, center);
  const view = centred ?? rangeWindow(records, range);
  const period = centred === null ? undefined : centred.clamped ? { start: centred.start, end: centred.end } : center;
  const segments = lineSegments(view.records);
  // The Events with a marker: in the window and with a record on or before them in view.
  const inWindow = drawableEvents(events, view.records, view.start, view.end);
  const facts = highlight === null ? null : CALENDARS[highlight];
  const matches = facts === null ? 0 : inWindow.filter((e) => e.type === facts.pastEffectsType).length;
  const data = segments.flatMap((segment, z) => segment.map((r) => ({ x: isoToUtcDate(r.date), y: r.value, z })));
  // A segment of one record (a lone Rate, or an isolated day between outages) is a dot: a one-point path is invisible.
  const lone = segments.filter((segment) => segment.length === 1).map(([r]) => ({ x: isoToUtcDate(r!.date), y: r!.value }));

  const width = Math.max(1, Math.floor(container.clientWidth));
  const height = Math.max(1, Math.floor(cssLength(container, "--chart-block-size", container.clientHeight)));
  const fontSize = cssLength(container, "--chart-font-size", 12);
  // Approximate glyph advance of tabular digits at the label size, for margins and tick spacing.
  const charWidth = fontSize * 0.62;
  const maxValue = Math.max(...view.records.map((r) => r.value));
  const yLabelChars = Math.max(fmt(maxValue).length, fmt(Math.min(...view.records.map((r) => r.value))).length);
  const marginLeft = Math.ceil(yLabelChars * charWidth + fontSize);
  const marginRight = Math.ceil(fontSize * 2);
  const marginTop = Math.ceil(fontSize);
  const marginBottom = Math.ceil(fontSize * 2.5);

  const unit = TICK_UNIT[range];
  const sampleLabel = tickLabel(view.end, unit, lang);
  const spacing = (sampleLabel.length + 3) * charWidth;
  const ticks = chartTicks(view.start, view.end, unit, (width - marginLeft - marginRight) / spacing).map(isoToUtcDate);

  const svg = Plot.plot({
    width,
    height,
    marginLeft,
    marginRight,
    marginTop,
    marginBottom,
    className: "rate-chart__svg",
    // One day only: pad the domain a day each side so the point sits mid-plot.
    x: {
      type: "utc",
      domain:
        view.start === view.end
          ? [isoToUtcDate(minusDays(view.start, 1)), isoToUtcDate(minusDays(view.end, -1))]
          : [isoToUtcDate(view.start), isoToUtcDate(view.end)],
    },
    y: { nice: true },
    marks: [
      Plot.gridY({ className: "rate-chart__grid", stroke: "currentColor", strokeOpacity: 1 }),
      Plot.axisY({ tickFormat: (v: number) => fmt(v), tickSize: 0, label: null }),
      Plot.axisX({ ticks, tickFormat: (d: Date) => tickLabel(utcDateToIso(d), unit, lang), label: null }),
      // The line itself is visual only (a generic <g> may not carry Plot's aria-label); the plot
      // container is the named, focusable chart, described by the text summary (Story 2.2).
      Plot.lineY(data, { x: "x", y: "y", z: "z", stroke: "currentColor", className: "rate-chart__line", ariaHidden: "true" }),
      Plot.dot(lone, { x: "x", y: "y", r: fontSize / 4, fill: "currentColor", stroke: null, className: "rate-chart__line", ariaHidden: "true" }),
    ],
  });
  // Plot adds an inline <style> (display/size defaults, repeated in global.css). Removed before the
  // SVG is attached, so the site's CSP (style-src 'self') has nothing to block.
  svg.querySelector("style")?.remove();

  // Plot attaches its scales to the figure; the crosshair maps pointer and data through them.
  const scaled = svg as unknown as { scale: (name: "x" | "y") => { apply: (v: unknown) => number; invert: (px: number) => unknown } };
  const xScale = scaled.scale("x");
  const yScale = scaled.scale("y");

  return {
    records: view.records,
    history: records,
    x: (iso) => xScale.apply(isoToUtcDate(iso)),
    y: (value) => yScale.apply(value),
    invertX: (px) => {
      const at = xScale.invert(px);
      const ms = at instanceof Date ? at.getTime() : Number(at);
      return utcDateToIso(new Date(Math.round(ms / DAY_MS) * DAY_MS));
    },
    top: marginTop,
    bottom: height - marginBottom,
    svg,
    captions: chartCaptions(view.records, pair, view.startsAtEarliest, lang),
    start: view.start,
    end: view.end,
    segments: segments.length,
    name: chartName(label, range, lang, period),
    summary: chartSummary(
      view.records,
      range,
      view.startsAtEarliest,
      label,
      lang,
      period,
      inWindow.length,
      highlight === null ? undefined : { type: highlight, count: matches },
      kind,
    ),
    table: () =>
      buildTable(
        container.ownerDocument,
        chartTable(view.records, range, label, lang, period, { windowStart: view.start, windowEnd: view.end, events: inWindow }, kind),
      ),
    events: inWindow,
    highlight:
      highlight === null || facts === null
        ? null
        : {
            type: highlight,
            eventType: facts.pastEffectsType,
            count: matches,
            status: t(lang, matches > 0 ? facts.highlightStatusKey : facts.highlightNoneKey),
            showAll: t(lang, "Chart.showAllEvents"),
          },
  };
}
