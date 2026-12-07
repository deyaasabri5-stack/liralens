/**
 * Event Markers in the browser (Story 2.7, UX-DR25; clusters Story 2.8, UX-DR26). Imported only by
 * the lazy draw module (rate-chart-draw.ts re-exports it), so none of this is in a page's initial JS.
 *
 * - `readEventSlice` parses the chart's `<script type="application/json" data-event-slice>`
 *   (src/lib/content/event-slice.ts) without a schema library; anything malformed reads as no Events.
 * - `placeMarkers` fills the marker layer (a `dir="ltr"` sibling of the `role="img"` plot, so the
 *   links stay in the accessibility tree) on every draw. Markers whose centres are closer than 44px
 *   (`clusterMarkers`, recomputed each draw, so on range change and resize) merge into a cluster.
 *   - A lone Event is a real link: a 44px hit area holding a 12px dot, hollow when the cause is
 *     unclear, larger and ringed (and `aria-current="page"`) for the Event page's own Event.
 *   - A cluster is a `<button>` (same hit area and halo, the count in large surface text, named
 *     "3 events, 10–24 Mar 2025") that discloses a sibling `<ul>` of links "{date} · {title}" to
 *     its Events. Activating it toggles the list and focuses its first link; Esc (on the button or
 *     in the list) closes it and returns focus to the button; a click outside closes it; a redraw
 *     rebuilds it closed. It is ringed when it holds the Event page's own Event.
 * - Story 4.5: with a highlighted Event type (`chart.highlight`), a lone marker of that type gets
 *   `data-highlight="match"` and every other `"dim"`; a cluster button is `match` when any member
 *   matches, else `dim`, and each link of its list gets its own. Without one, no attribute is set.
 *   Dimming is visual only (CSS): every marker stays a focusable link or button.
 * - `openMarkerFor` (Story 2.8, Enter on the plot) follows a lone marker's link or opens the
 *   cluster holding the Event.
 */
import type { Locale } from "../../../site.config";
import { isolateFor } from "../../i18n/bidi";
import { dirOf } from "../../i18n/locales";
import { formatRateDate, formatRateDateRange } from "../../i18n/format";
import { t } from "../../i18n/t";
import type { EventSliceEntry } from "../../lib/content/event-slice";
import type { EventTypeName } from "../../lib/content/event-types";
import { clusterMarkers, markerRecord, type MarkerPoint } from "./events";

/** What the markers need from one draw (a subset of rate-chart-draw.ts DrawnChart). */
export interface MarkerChart {
  readonly svg: Element;
  readonly records: readonly { readonly date: string; readonly value: number }[];
  /** The Events of the slice in the drawn window. */
  readonly events: readonly EventSliceEntry[];
  readonly x: (iso: string) => number;
  readonly y: (value: number) => number;
  /** Story 4.5: the highlighted Event type, or null/absent for none. */
  readonly highlight?: { readonly eventType: EventTypeName } | null;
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
    typeof e.type === "string" &&
    typeof e.title === "string" &&
    typeof e.causeUnclear === "boolean" &&
    (e.titleLang === undefined || typeof e.titleLang === "string")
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

/** Gap (CSS px) between a cluster's hit area and its open list. */
const LIST_GAP = 4;
/** Half the marker hit area (CSS px). */
const HALF_HIT = 22;

/** Ids for the cluster lists (unique in the page, whatever the number of charts). */
let listSeq = 0;
/** Layers whose delegated cluster listeners are wired (once per layer; draws replace only the children). */
const wired = new WeakSet<HTMLElement>();

const listOf = (button: HTMLElement): HTMLElement | null => {
  const id = button.getAttribute("aria-controls");
  const list = id === null ? null : button.ownerDocument.getElementById(id);
  return list && button.parentElement?.contains(list) ? list : null;
};

/** The cluster button controlling `list` in `layer`. */
const buttonFor = (layer: HTMLElement, list: HTMLElement): HTMLElement | null =>
  [...layer.querySelectorAll<HTMLElement>(".rate-chart__cluster")].find((b) => b.getAttribute("aria-controls") === list.id) ?? null;

/** Closes `button`'s list; with `focus`, puts focus back on the button. */
function closeCluster(button: HTMLElement, focus: boolean): void {
  button.setAttribute("aria-expanded", "false");
  const list = listOf(button);
  if (list) list.hidden = true;
  if (focus) button.focus();
}

/**
 * Opens `button`'s list (closing any other open list in the layer), places it beside the cluster
 * inside the layer (below it, else above it) and focuses its first link.
 */
function openCluster(layer: HTMLElement, button: HTMLElement): void {
  for (const other of layer.querySelectorAll<HTMLElement>('.rate-chart__cluster[aria-expanded="true"]')) {
    if (other !== button) closeCluster(other, false);
  }
  const list = listOf(button);
  if (!list) return;
  button.setAttribute("aria-expanded", "true");
  // Measured at the layer's start edge, so the previous offset never squeezes its width.
  list.style.insetInlineStart = "0px";
  list.style.insetBlockStart = "0px";
  list.hidden = false;
  const cx = Number.parseFloat(button.style.insetInlineStart) || 0;
  const cy = Number.parseFloat(button.style.insetBlockStart) || 0;
  const w = list.offsetWidth;
  const h = list.offsetHeight;
  const width = layer.clientWidth;
  const height = layer.clientHeight;
  const left = Math.min(Math.max(0, cx - w / 2), Math.max(0, width - w));
  const below = cy + HALF_HIT + LIST_GAP;
  const above = cy - HALF_HIT - LIST_GAP - h;
  const preferred = below + h <= height || above < 0 ? below : above;
  const top = Math.min(Math.max(0, preferred), Math.max(0, height - h));
  // `left` is from the layer's left edge (the layer is dir="ltr"); an Arabic list (dir="rtl", Story
  // 7.6) resolves its inline start to its own right edge.
  const rtl = getComputedStyle(list).direction === "rtl";
  list.style.insetInlineStart = `${rtl ? width - left - w : left}px`;
  list.style.insetBlockStart = `${top}px`;
  list.querySelector<HTMLElement>("a")?.focus();
}

/** Wires the layer's cluster behaviour once: toggle on activation, Esc, click outside. */
function wire(layer: HTMLElement): void {
  if (wired.has(layer)) return;
  wired.add(layer);
  const doc = layer.ownerDocument;
  layer.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest<HTMLElement>(".rate-chart__cluster") : null;
    if (!button || !layer.contains(button)) return;
    if (button.getAttribute("aria-expanded") === "true") closeCluster(button, false);
    else openCluster(layer, button);
  });
  // Tabbing out of an open cluster (its button and list) closes it, without moving focus.
  layer.addEventListener("focusout", (event) => {
    const next = event.relatedTarget instanceof Node ? event.relatedTarget : null;
    if (next === null) return;
    for (const button of layer.querySelectorAll<HTMLElement>('.rate-chart__cluster[aria-expanded="true"]')) {
      if (button.contains(next) || listOf(button)?.contains(next)) continue;
      closeCluster(button, false);
    }
  });
  layer.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" && event.key !== "Esc") return;
    const target = event.target instanceof Element ? event.target : null;
    const button = target?.closest<HTMLElement>(".rate-chart__cluster") ?? null;
    const list = target?.closest<HTMLElement>(".rate-chart__cluster-list") ?? null;
    const owner = button ?? (list ? buttonFor(layer, list) : null);
    if (!owner || owner.getAttribute("aria-expanded") !== "true") return;
    event.preventDefault();
    event.stopPropagation();
    closeCluster(owner, true);
  });
  doc.addEventListener("click", (event) => {
    const target = event.target instanceof Node ? event.target : null;
    for (const button of layer.querySelectorAll<HTMLElement>('.rate-chart__cluster[aria-expanded="true"]')) {
      const list = listOf(button);
      if (target && (button.contains(target) || list?.contains(target))) continue;
      closeCluster(button, false);
    }
  });
}

/**
 * Enter on the plot (Story 2.8): follows the lone marker of `eventId` (`click()`, as its link), or
 * opens the cluster holding it. False when the layer has no marker for it.
 */
export function openMarkerFor(layer: HTMLElement, eventId: string): boolean {
  for (const el of layer.querySelectorAll<HTMLElement>("[data-event-id]")) {
    if (el.dataset.eventId !== eventId) continue;
    if (el.classList.contains("rate-chart__marker")) {
      el.click();
      return true;
    }
    const list = el.closest<HTMLElement>(".rate-chart__cluster-list");
    const button = list ? buttonFor(layer, list) : null;
    if (button) {
      openCluster(layer, button);
      return true;
    }
  }
  return false;
}

/** Sets `el`'s `data-highlight` for a highlighted Event type (Story 4.5); none without one. */
function setHighlight(el: HTMLElement, match: boolean, eventType: string | undefined): void {
  if (eventType !== undefined) el.dataset.highlight = match ? "match" : "dim";
}

function markerLink(doc: Document, event: EventSliceEntry, currentEvent: string | undefined, eventType?: string): HTMLAnchorElement {
  const a = doc.createElement("a");
  a.className = "rate-chart__marker";
  if (event.causeUnclear) a.classList.add("rate-chart__marker--unclear");
  a.href = event.href;
  a.setAttribute("aria-label", event.name);
  a.dataset.eventId = event.id;
  if (currentEvent !== undefined && event.id === currentEvent) a.setAttribute("aria-current", "page");
  setHighlight(a, event.type === eventType, eventType);
  const dot = doc.createElement("span");
  dot.className = "rate-chart__marker-dot";
  dot.setAttribute("aria-hidden", "true");
  a.append(dot);
  return a;
}

/** A cluster button and its (hidden) list of Event links. */
function cluster(
  doc: Document,
  events: readonly EventSliceEntry[],
  lang: Locale,
  currentEvent: string | undefined,
  eventType?: string,
): [HTMLButtonElement, HTMLUListElement] {
  const id = `rate-chart-cluster-${++listSeq}`;
  const button = doc.createElement("button");
  button.type = "button";
  button.className = "rate-chart__cluster";
  const first = events[0]!.rateDate;
  const last = events[events.length - 1]!.rateDate;
  button.setAttribute("aria-label", t(lang, "Chart.clusterName", { count: events.length, dates: formatRateDateRange(first, last, lang) }));
  button.setAttribute("aria-expanded", "false");
  button.setAttribute("aria-controls", id);
  setHighlight(button, events.some((e) => e.type === eventType), eventType);
  const count = doc.createElement("span");
  count.className = "rate-chart__cluster-count";
  count.setAttribute("aria-hidden", "true");
  count.textContent = String(events.length);
  button.append(count);

  const list = doc.createElement("ul");
  list.className = "rate-chart__cluster-list";
  list.id = id;
  list.hidden = true;
  // Story 7.6: the list is page text, not plot: in Arabic it reads right to left (dates isolated),
  // while it is still positioned in the ltr layer's coordinates.
  if (dirOf(lang) === "rtl") list.dir = "rtl";
  for (const event of events) {
    const a = doc.createElement("a");
    a.className = "rate-chart__cluster-link";
    a.href = event.href;
    a.dataset.eventId = event.id;
    setHighlight(a, event.type === eventType, eventType);
    if (currentEvent !== undefined && event.id === currentEvent) {
      a.setAttribute("aria-current", "page");
      button.classList.add("rate-chart__cluster--current");
    }
    const title = doc.createElement("span");
    title.textContent = event.title;
    if (typeof event.titleLang === "string" && event.titleLang !== lang) title.lang = event.titleLang;
    a.append(`${isolateFor(lang, formatRateDate(event.rateDate, lang))} · `, title);
    const li = doc.createElement("li");
    li.append(a);
    list.append(li);
  }
  return [button, list];
}

/**
 * Replaces the markers in `layer` with one per Event of `chart` that has a record on or before it in
 * view, placed on that record (the Rate Date's own record, else the latest before it); markers
 * closer than 44px merge into a cluster at their mean centre (closed).
 */
export function placeMarkers(layer: HTMLElement, chart: MarkerChart, lang: Locale, currentEvent?: string): void {
  const doc = layer.ownerDocument;
  wire(layer);
  const layerBox = layer.getBoundingClientRect();
  const svgBox = chart.svg.getBoundingClientRect();
  const width = Number(chart.svg.getAttribute("width"));
  const k = width > 0 && svgBox.width > 0 ? svgBox.width / width : 1;
  const dx = svgBox.left - layerBox.left;
  const dy = svgBox.top - layerBox.top;
  const points: MarkerPoint<EventSliceEntry>[] = [];
  for (const event of chart.events) {
    const record = markerRecord(chart.records, event.rateDate);
    if (record === null) continue;
    // On the line: x and y both from the record the marker sits on.
    points.push({ x: chart.x(record.date) * k + dx, y: chart.y(record.value) * k + dy, event });
  }
  // A redraw replaces the elements: remember the Event focus was on, to refocus its marker or cluster.
  const active = doc.activeElement;
  let focusedId: string | undefined;
  if (active instanceof HTMLElement && layer.contains(active)) {
    const list = active.closest<HTMLElement>(".rate-chart__cluster-list");
    const button = active.closest<HTMLElement>(".rate-chart__cluster") ?? (list ? buttonFor(layer, list) : null);
    focusedId = active.dataset.eventId ?? (button ? (listOf(button)?.querySelector<HTMLElement>("[data-event-id]")?.dataset.eventId ?? undefined) : undefined);
  }
  const eventType = chart.highlight?.eventType;
  const children: HTMLElement[] = [];
  let refocus: HTMLElement | null = null;
  for (const group of clusterMarkers(points)) {
    const events = group.members.map((m) => m.event);
    const [el, list] = events.length === 1 ? [markerLink(doc, events[0]!, currentEvent, eventType), null] : cluster(doc, events, lang, currentEvent, eventType);
    el.style.insetInlineStart = `${group.x}px`;
    el.style.insetBlockStart = `${group.y}px`;
    children.push(el);
    if (list) children.push(list);
    if (focusedId !== undefined && events.some((e) => e.id === focusedId)) refocus = el;
  }
  layer.replaceChildren(...children);
  refocus?.focus();
}
