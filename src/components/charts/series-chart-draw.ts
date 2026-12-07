/**
 * The Learn chart's lazy draw module (Story 6.5, SeriesChart, AD-9, AD-17). Like rate-chart-draw.ts
 * it is the only importer of Observable Plot for this chart and is only ever loaded with a dynamic
 * `import()` from series-chart-controller.ts (enforced by scripts/lint.mjs), so Plot and Zod never
 * count toward a page's initial JS.
 *
 * - `loadSeries` fetches one `/data/series/{id}.json` and validates it against `SeriesFile` (an
 *   empty file is valid).
 * - `renderSeries` draws the Observations in the chart's fixed range (series.ts): `cpi-yoy` as a
 *   straight line between months, `policy-rate` as a step after each decision, both broken at gaps
 *   (a lone point is a dot). It returns the plot's accessible name, the text summary, the caption, a
 *   builder of the "View as table" `<table>` and the pixel mapping the crosshair needs; with no
 *   Observation it returns only the empty text (no SVG).
 * - `attachSeriesCrosshair` (re-exported from series-crosshair-view.ts) wires the crosshair.
 *
 * Colors come from tokens.css through CSS: the line is `currentColor`, coloured by
 * `.series-chart__line { color: var(--color-chart-line) }`.
 */
import * as Plot from "@observablehq/plot";
import type { Locale } from "../../../site.config";
import { formatLevelPercent } from "../../i18n/format";
import { SeriesFile, type Observation, type OfficialSeriesId } from "../../lib/data/schemas";
import { chartTicks, dayNumber, isoToUtcDate, minusDays, tickLabel, utcDateToIso, type TickUnit } from "./range";
import {
  seriesCaption,
  seriesChartName,
  seriesCurve,
  seriesSegments,
  seriesSummary,
  seriesTable,
  seriesWindow,
  type SeriesRange,
} from "./series";

export { attachSeriesCrosshair, type SeriesCrosshair } from "./series-crosshair-view";

const DAY_MS = 86_400_000;

/**
 * Fetches and validates one series file. Throws on a network error, a non-OK status, invalid
 * JSON, a file that fails `SeriesFile`, or a file of another series.
 */
export async function loadSeries(url: string, id: OfficialSeriesId, fetchImpl: typeof fetch = fetch): Promise<Observation[]> {
  const response = await fetchImpl(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const json: unknown = await response.json();
  const parsed = SeriesFile.safeParse(json);
  if (!parsed.success) throw new Error(`${url}: does not match SeriesFile`);
  const other = parsed.data.find((o) => o.series !== id);
  if (other !== undefined) throw new Error(`${url}: holds ${other.series}, not ${id}`);
  return parsed.data;
}

/** A length custom property of `el` (e.g. `--chart-block-size`) in CSS pixels, or `fallback`. */
function cssLength(el: Element, name: string, fallback: number): number {
  const value = Number.parseFloat(getComputedStyle(el).getPropertyValue(name));
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

/** What every draw returns. */
interface DrawnBase {
  /** The focusable plot's accessible name. */
  readonly name: string;
  /** The text summary (with no Observation: "No data yet for this chart."). */
  readonly summary: string;
}

/** A draw with no Observation: no plot, no axes, no table. */
export interface EmptySeries extends DrawnBase {
  readonly empty: true;
}

/** A draw with Observations. */
export interface DrawnSeries extends DrawnBase {
  readonly empty: false;
  readonly svg: SVGSVGElement | HTMLElement;
  /** "{source} · {latest month}". */
  readonly caption: string;
  readonly start: string;
  readonly end: string;
  readonly segments: number;
  /** Builds the "View as table" `<table>` (not attached). */
  readonly table: () => HTMLTableElement;
  /** The Observations in view, ascending (the crosshair snaps only to these). */
  readonly records: readonly Observation[];
  readonly x: (iso: string) => number;
  readonly y: (value: number) => number;
  /** The ISO date (rounded to the nearest UTC day) at an x position in SVG pixels. */
  readonly invertX: (px: number) => string;
  readonly top: number;
  readonly bottom: number;
}

/** The `<table>` of `model`, built with DOM APIs only (`textContent`, never markup from data). */
export function buildSeriesTable(doc: Document, model: ReturnType<typeof seriesTable>): HTMLTableElement {
  const table = doc.createElement("table");
  table.className = "series-chart__table";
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
  for (const [month, value] of model.rows) {
    const tr = doc.createElement("tr");
    // The month names its row: a row header, so each value is read with its month.
    const th = doc.createElement("th");
    th.scope = "row";
    // Story 7.6: each lone value in a <bdi> (no isolate characters in a copied cell).
    const monthText = doc.createElement("bdi");
    monthText.textContent = month;
    th.append(monthText);
    const td = doc.createElement("td");
    const valueText = doc.createElement("bdi");
    valueText.textContent = value;
    td.append(valueText);
    tr.append(th, td);
    body.append(tr);
  }
  table.append(caption, head, body);
  return table;
}

/**
 * Draws the Observations of `history` (ascending, as `loadSeries` returns them) in `range` into a
 * new SVG sized to `container` (not attached; the caller swaps it in). No Observation: the empty
 * result, with no SVG.
 */
export function renderSeries(
  container: HTMLElement,
  history: readonly Observation[],
  id: OfficialSeriesId,
  range: SeriesRange,
  lang: Locale,
): DrawnSeries | EmptySeries {
  const name = seriesChartName(id, range, lang);
  const view = seriesWindow(history, range);
  if (view.start === null || view.end === null || view.records.length === 0) {
    return { empty: true, name, summary: seriesSummary([], history, id, lang) };
  }
  const { start, end, records } = view;
  const segments = seriesSegments(records, id);
  const data = segments.flatMap((segment, z) => segment.map((r) => ({ x: isoToUtcDate(r.date), y: r.value, z })));
  // A segment of one Observation is a dot: a one-point path is invisible.
  const lone = segments.filter((segment) => segment.length === 1).map(([r]) => ({ x: isoToUtcDate(r!.date), y: r!.value }));

  const width = Math.max(1, Math.floor(container.clientWidth));
  const height = Math.max(1, Math.floor(cssLength(container, "--chart-block-size", container.clientHeight)));
  const fontSize = cssLength(container, "--chart-font-size", 12);
  const charWidth = fontSize * 0.62;
  const values = records.map((r) => r.value);
  // Measured at the ends of the niced domain the axis will use: nicing can cross a digit boundary
  // (9.8 → 10.0%), and the widest tick label must fit the left margin.
  const niced = (Plot.scale({ y: { domain: [Math.min(...values), Math.max(...values)], nice: true } }).domain ?? []) as number[];
  const yLabelChars = Math.max(...[Math.min(...values), Math.max(...values), ...niced].map((v) => formatLevelPercent(v, lang).length));
  const marginLeft = Math.ceil(yLabelChars * charWidth + fontSize);
  const marginTop = Math.ceil(fontSize);
  const marginBottom = Math.ceil(fontSize * 2.5);

  // Month labels up to about two years of data, years beyond.
  const unit: TickUnit = dayNumber(end) - dayNumber(start) <= 731 ? "month" : "year";
  const sampleLabel = tickLabel(end, unit, lang);
  // Room for half a label at the end, so a tick on the latest month is not clipped.
  const marginRight = Math.ceil(Math.max(fontSize * 2, (sampleLabel.length * charWidth) / 2 + fontSize / 2));
  const spacing = (sampleLabel.length + 3) * charWidth;
  const ticks = chartTicks(start, end, unit, (width - marginLeft - marginRight) / spacing).map(isoToUtcDate);

  const svg = Plot.plot({
    width,
    height,
    marginLeft,
    marginRight,
    marginTop,
    marginBottom,
    className: "series-chart__svg",
    // One Observation only: pad the domain a fortnight each side so the dot sits mid-plot.
    x: {
      type: "utc",
      domain: start === end ? [isoToUtcDate(minusDays(start, 15)), isoToUtcDate(minusDays(end, -15))] : [isoToUtcDate(start), isoToUtcDate(end)],
    },
    y: { nice: true },
    marks: [
      Plot.gridY({ className: "series-chart__grid", stroke: "currentColor", strokeOpacity: 1 }),
      Plot.axisY({ tickFormat: (v: number) => formatLevelPercent(v, lang), tickSize: 0, label: null }),
      Plot.axisX({ ticks, tickFormat: (d: Date) => tickLabel(utcDateToIso(d), unit, lang), label: null }),
      // Visual only: the plot container is the named, focusable chart, described by the summary.
      Plot.lineY(data, { x: "x", y: "y", z: "z", curve: seriesCurve(id), stroke: "currentColor", className: "series-chart__line", ariaHidden: "true" }),
      Plot.dot(lone, { x: "x", y: "y", r: fontSize / 4, fill: "currentColor", stroke: null, className: "series-chart__line", ariaHidden: "true" }),
    ],
  });
  // Plot's inline <style> is removed before the SVG is attached, for the CSP (style-src 'self').
  svg.querySelector("style")?.remove();

  const scaled = svg as unknown as { scale: (name: "x" | "y") => { apply: (v: unknown) => number; invert: (px: number) => unknown } };
  const xScale = scaled.scale("x");
  const yScale = scaled.scale("y");

  return {
    empty: false,
    name,
    summary: seriesSummary(records, history, id, lang),
    caption: seriesCaption(records, lang) ?? "",
    svg,
    start,
    end,
    segments: segments.length,
    table: () => buildSeriesTable(container.ownerDocument, seriesTable(records, id, range, lang)),
    records,
    x: (iso) => xScale.apply(isoToUtcDate(iso)),
    y: (value) => yScale.apply(value),
    invertX: (px) => {
      const at = xScale.invert(px);
      const ms = at instanceof Date ? at.getTime() : Number(at);
      return utcDateToIso(new Date(Math.round(ms / DAY_MS) * DAY_MS));
    },
    top: marginTop,
    bottom: height - marginBottom,
  };
}
