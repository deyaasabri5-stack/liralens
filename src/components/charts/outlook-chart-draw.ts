/**
 * The Outlook chart's lazy draw module (Story 5.5, AD-9, AD-17). Like rate-chart-draw.ts it is the
 * only importer of Observable Plot for this chart and is only ever loaded with a dynamic `import()`
 * from outlook-chart-controller.ts (enforced by scripts/lint.mjs), so Plot never counts toward the
 * page's initial JS.
 *
 * It draws the page's inline data (`OutlookChartData`, built by src/lib/outlook-view.ts) as given:
 * nothing is recomputed. Marks:
 * - the recent history, in chart-line;
 * - the No-Change Line, 2px dashed text-secondary, from (asOf, noChange) to `lineEnd`;
 * - per visible band, the `outlook-band` fill fanning out from (asOf, noChange) to (endDate,
 *   lower/upper), and its two 1.5px brand-teal edges (Story 8.7). The selected band (`selectedDays`, Story 5.6:
 *   the chip the visitor chose) has solid edges and its prepared label; the others have dashed
 *   edges (full opacity, so ≥3:1: Story 8.7) and no label. No midpoint and no single future line.
 *
 * Colors come from tokens through CSS classes (`currentColor`); no transitions, no transforms.
 */
import * as Plot from "@observablehq/plot";
import { formatRate } from "../../i18n/format";
import { dirOf } from "../../i18n/locales";
import type { OutlookChartData } from "../../lib/outlook-view";
import { chartTicks, isoToUtcDate, tickLabel, utcDateToIso } from "./range";

/** A length custom property of `el` in CSS pixels, or `fallback`. */
function cssLength(el: Element, name: string, fallback: number): number {
  const value = Number.parseFloat(getComputedStyle(el).getPropertyValue(name));
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

/**
 * Reads the chart's inline data from `script[data-outlook-data]` inside `root`; `null` when it is
 * missing or malformed (the controller then shows no chart).
 */
export function readOutlookData(root: Element): OutlookChartData | null {
  const text = root.querySelector("script[data-outlook-data]")?.textContent;
  if (!text) return null;
  try {
    const data = JSON.parse(text) as OutlookChartData;
    if (typeof data?.asOf !== "string" || typeof data.noChange !== "number" || !Array.isArray(data.bands) || !Array.isArray(data.history)) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

/**
 * Draws `data` into a new SVG sized to `container` (not attached; the caller swaps it in), with the
 * band of `selectedDays` emphasised (none when `null` or not a visible band).
 */
export function renderOutlook(container: HTMLElement, data: OutlookChartData, selectedDays: number | null): SVGSVGElement | HTMLElement {
  const { lang, asOf, noChange, lineEnd, history, bands } = data;
  const rtl = dirOf(lang) === "rtl";
  const width = Math.max(1, Math.floor(container.clientWidth));
  const height = Math.max(1, Math.floor(cssLength(container, "--chart-block-size", container.clientHeight)));
  const fontSize = cssLength(container, "--chart-font-size", 12);
  const charWidth = fontSize * 0.62;

  const values = [noChange, ...history.map(([, v]) => v), ...bands.flatMap((b) => [b.lower, b.upper])];
  const yLabelChars = Math.max(...values.map((v) => formatRate(v, lang).length));
  const marginLeft = Math.ceil(yLabelChars * charWidth + fontSize);
  const marginRight = Math.ceil(fontSize * 2);
  // Room above the plot for the selected band's label.
  const marginTop = Math.ceil(fontSize * 2.5);
  const marginBottom = Math.ceil(fontSize * 2.5);

  const start = history[0]?.[0] ?? asOf;
  const end = lineEnd > asOf ? lineEnd : asOf;
  const sampleLabel = tickLabel(end, "month", lang);
  const spacing = (sampleLabel.length + 3) * charWidth;
  const ticks = chartTicks(start, end, "month", (width - marginLeft - marginRight) / spacing).map(isoToUtcDate);

  const at = isoToUtcDate(asOf);
  const historyData = history.map(([date, value]) => ({ x: isoToUtcDate(date), y: value }));
  const fans = bands.map((b) => ({
    band: { ...b, selected: b.days === selectedDays },
    area: [
      { x: at, y1: noChange, y2: noChange },
      { x: isoToUtcDate(b.endDate), y1: b.lower, y2: b.upper },
    ],
    edges: [
      { x: at, y: noChange, z: "lower" },
      { x: isoToUtcDate(b.endDate), y: b.lower, z: "lower" },
      { x: at, y: noChange, z: "upper" },
      { x: isoToUtcDate(b.endDate), y: b.upper, z: "upper" },
    ],
  }));
  const selected = bands.find((b) => b.days === selectedDays) ?? null;

  const svg = Plot.plot({
    width,
    height,
    marginLeft,
    marginRight,
    marginTop,
    marginBottom,
    className: "outlook-chart__svg",
    x: { type: "utc", domain: [isoToUtcDate(start), isoToUtcDate(end)] },
    y: { nice: true, domain: [Math.min(...values), Math.max(...values)] },
    marks: [
      Plot.gridY({ className: "outlook-chart__grid", stroke: "currentColor", strokeOpacity: 1 }),
      Plot.axisY({ tickFormat: (v: number) => formatRate(v, lang), tickSize: 0, label: null }),
      Plot.axisX({ ticks, tickFormat: (d: Date) => tickLabel(utcDateToIso(d), "month", lang), label: null }),
      ...fans.map(({ band, area }) =>
        Plot.areaY(area, {
          x: "x",
          y1: "y1",
          y2: "y2",
          fill: "currentColor",
          className: band.selected ? "outlook-chart__band outlook-chart__band--selected" : "outlook-chart__band outlook-chart__band--dim",
          ariaHidden: "true",
        }),
      ),
      ...fans.map(({ band, edges }) =>
        Plot.line(edges, {
          x: "x",
          y: "y",
          z: "z",
          stroke: "currentColor",
          strokeWidth: 1.5,
          strokeDasharray: band.selected ? undefined : "4 3",
          // Full opacity on every edge (Story 8.7, UX-DR9): the band fill is below 3:1, so its edges are
          // the boundary and must reach 3:1; the unselected ones are told apart by their dashes.
          strokeOpacity: 1,
          className: band.selected ? "outlook-chart__edge outlook-chart__edge--selected" : "outlook-chart__edge outlook-chart__edge--unselected",
          ariaHidden: "true",
        }),
      ),
      Plot.line(historyData, { x: "x", y: "y", stroke: "currentColor", className: "outlook-chart__history", ariaHidden: "true" }),
      Plot.line(
        [
          { x: at, y: noChange },
          { x: isoToUtcDate(end), y: noChange },
        ],
        {
          x: "x",
          y: "y",
          stroke: "currentColor",
          strokeWidth: 2,
          strokeDasharray: "6 4",
          className: "outlook-chart__no-change",
          ariaHidden: "true",
        },
      ),
      ...(selected === null
        ? []
        : [
            Plot.text([{ x: isoToUtcDate(selected.endDate), y: selected.upper, text: selected.label }], {
              x: "x",
              y: "y",
              text: "text",
              // Story 7.6 (D6): in Arabic the label reads right to left (direction set below), so its
              // anchor is "start" (the right edge): the same place, inside the plot, as "end" in LTR.
              textAnchor: rtl ? "start" : "end",
              lineAnchor: "bottom",
              dy: -fontSize / 2,
              fill: "currentColor",
              className: "outlook-chart__label",
              ariaHidden: "true",
            }),
          ]),
    ],
  });
  // Plot's inline <style> is removed before the SVG is attached, for the CSP (style-src 'self').
  svg.querySelector("style")?.remove();
  if (rtl) for (const g of svg.querySelectorAll(".outlook-chart__label")) g.setAttribute("direction", "rtl");
  return svg;
}
