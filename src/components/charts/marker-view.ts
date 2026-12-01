/**
 * Event Markers in the browser (Story 2.7, UX-DR25). Imported only by the lazy draw module
 * (rate-chart-draw.ts re-exports it), so none of this is in a page's initial JS.
 *
 * - `readEventSlice` parses the chart's `<script type="application/json" data-event-slice>`
 *   (src/lib/content/event-slice.ts) without a schema library; anything malformed reads as no Events.
 * - `placeMarkers` fills the marker layer (a `dir="ltr"` sibling of the `role="img"` plot, so the
 *   links stay in the accessibility tree) with one real link per Event in the drawn window: a 44px
 *   hit area holding a 12px dot, hollow when the cause is unclear, larger and ringed (and
 *   `aria-current="page"`) for the Event page's own Event. Called on every draw.
 */
import type { EventSliceEntry } from "../../lib/content/event-slice";
import { markerRecord } from "./events";

/** What the markers need from one draw (a subset of rate-chart-draw.ts DrawnChart). */
export interface MarkerChart {
  readonly svg: Element;
  readonly records: readonly { readonly date: string; readonly value: number }[];
  /** The Events of the slice in the drawn window. */
  readonly events: readonly EventSliceEntry[];
  readonly x: (iso: string) => number;
  readonly y: (value: number) => number;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const isEntry = (v: unknown): v is EventSliceEntry => {
  if (!v || typeof v !== "object") return false;
  const e = v as Record<string, unknown>;
  return (
    typeof e.id === "string" &&
    typeof e.rateDate === "string" &&
    ISO_DATE.test(e.rateDate) &&
    typeof e.href === "string" &&
    typeof e.name === "string" &&
    typeof e.title === "string" &&
    typeof e.causeUnclear === "boolean"
  );
};

/** The Event slice inlined in `root` (the chart section), or `[]` when there is none or it is malformed. */
export function readEventSlice(root: ParentNode): EventSliceEntry[] {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(root.querySelector("script[data-event-slice]")?.textContent ?? "");
  } catch {
    parsed = null;
  }
  return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
}

/**
 * Replaces the markers in `layer` with one per Event of `chart` that has a record on or before it in
 * view, placed on that record (the Rate Date's own record, else the latest before it).
 */
export function placeMarkers(layer: HTMLElement, chart: MarkerChart, currentEvent?: string): void {
  const doc = layer.ownerDocument;
  const layerBox = layer.getBoundingClientRect();
  const svgBox = chart.svg.getBoundingClientRect();
  const width = Number(chart.svg.getAttribute("width"));
  const k = width > 0 && svgBox.width > 0 ? svgBox.width / width : 1;
  const dx = svgBox.left - layerBox.left;
  const dy = svgBox.top - layerBox.top;
  const markers: HTMLAnchorElement[] = [];
  for (const event of chart.events) {
    const record = markerRecord(chart.records, event.rateDate);
    if (record === null) continue;
    const a = doc.createElement("a");
    a.className = "rate-chart__marker";
    if (event.causeUnclear) a.classList.add("rate-chart__marker--unclear");
    a.href = event.href;
    a.setAttribute("aria-label", event.name);
    a.dataset.eventId = event.id;
    if (currentEvent !== undefined && event.id === currentEvent) a.setAttribute("aria-current", "page");
    // On the line: x and y both from the record the marker sits on.
    a.style.insetInlineStart = `${chart.x(record.date) * k + dx}px`;
    a.style.insetBlockStart = `${chart.y(record.value) * k + dy}px`;
    const dot = doc.createElement("span");
    dot.className = "rate-chart__marker-dot";
    dot.setAttribute("aria-hidden", "true");
    a.append(dot);
    markers.push(a);
  }
  layer.replaceChildren(...markers);
}
