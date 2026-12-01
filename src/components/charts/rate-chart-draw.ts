/**
 * The History Chart's lazy draw module (Story 2.1, AD-9, AD-17). The only module that imports
 * Observable Plot, and it is only ever loaded with a dynamic `import()` from
 * rate-chart-controller.ts (enforced by scripts/lint.mjs), so Plot and Zod never count toward a
 * page's initial JS.
 *
 * - `loadRates` fetches one pair's `/data/rates/{CODE}.json` and validates it against `RatesFile`.
 * - `renderChart` draws one line for a range: published Rate Dates only, broken at outages. It also
 *   returns the plot's accessible name, the text summary and a builder of the "View as table"
 *   `<table>` (Story 2.2), all from the same records in view.
 *
 * Colors and sizes come from tokens.css through CSS: the line is `currentColor`, coloured by
 * `.rate-chart__line { color: var(--color-chart-line) }`; the plot's block size, margins and
 * label size are read from the container's computed style.
 */
import * as Plot from "@observablehq/plot";
import type { Locale } from "../../../site.config";
import { formatRate } from "../../i18n/format";
import { RatesFile, type Rate } from "../../lib/data/schemas";
import {
  TICK_UNIT,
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
import { chartName, chartSummary } from "./summary";
import { chartTable } from "./table";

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
  const body = doc.createElement("tbody");
  for (const cells of model.rows) {
    const tr = doc.createElement("tr");
    cells.forEach((cell, i) => {
      // The date names its row: a row header, so each Rate and change is read with its date.
      const td: HTMLTableCellElement = i === 0 ? doc.createElement("th") : doc.createElement("td");
      if (i === 0) td.scope = "row";
      if (cell.hiddenText === undefined) {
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
 * it in). `records` must be non-empty and ascending (as `loadRates` returns them).
 */
export function renderChart(container: HTMLElement, records: readonly Rate[], range: Range, pair: string, lang: Locale): DrawnChart {
  const view = rangeWindow(records, range);
  const segments = lineSegments(view.records);
  const data = segments.flatMap((segment, z) => segment.map((r) => ({ x: isoToUtcDate(r.date), y: r.value, z })));
  // A segment of one record (a lone Rate, or an isolated day between outages) is a dot: a one-point path is invisible.
  const lone = segments.filter((segment) => segment.length === 1).map(([r]) => ({ x: isoToUtcDate(r!.date), y: r!.value }));

  const width = Math.max(1, Math.floor(container.clientWidth));
  const height = Math.max(1, Math.floor(cssLength(container, "--chart-block-size", container.clientHeight)));
  const fontSize = cssLength(container, "--chart-font-size", 12);
  // Approximate glyph advance of tabular digits at the label size, for margins and tick spacing.
  const charWidth = fontSize * 0.62;
  const maxValue = Math.max(...view.records.map((r) => r.value));
  const yLabelChars = Math.max(formatRate(maxValue, lang).length, formatRate(Math.min(...view.records.map((r) => r.value)), lang).length);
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
      Plot.axisY({ tickFormat: (v: number) => formatRate(v, lang), tickSize: 0, label: null }),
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

  return {
    svg,
    captions: chartCaptions(view.records, pair, view.startsAtEarliest, lang),
    start: view.start,
    end: view.end,
    segments: segments.length,
    name: chartName(pair, range, lang),
    summary: chartSummary(view.records, range, view.startsAtEarliest, pair, lang),
    table: () => buildTable(container.ownerDocument, chartTable(view.records, range, pair, lang)),
  };
}
