/**
 * The Learn chart crosshair in the browser (Story 6.5): a vertical rule and a dot over the plot,
 * the label chip beside the point and the polite live region. Modelled on crosshair-view.ts (the
 * History Chart's, which stays Rate-typed and unchanged) without Events or Large Moves. Imported only
 * by the lazy draw module (series-chart-draw.ts re-exports `attachSeriesCrosshair`), so none of this
 * is in a page's initial JS.
 *
 * - Mouse/pen: moving places the crosshair (never announced); pressing places it. Leaving the plot
 *   hides it unless the plot has focus.
 * - Touch (the primary finger only): a tap places it; a drag scrubs only when a crosshair was already placed and the gesture
 *   locked horizontal (|dx| > |dy| and |dx| ≥ 8px); vertical drags stay with the page (`pan-y`).
 *   The live region is set at touch end.
 * - Keys on the focused plot: ← → PageUp PageDown Home End step (series.ts `seriesStepIndex`; ← is
 *   always earlier, never mirrored), announced ~300ms after the last step; Esc hides the label and
 *   crosshair and clears the live region (an Escape another control already handled is ignored).
 *
 * Every position snaps to a published Observation in view. No transitions, ever.
 */
import type { Locale } from "../../../site.config";
import type { OfficialSeriesId } from "../../lib/data/schemas";
import { isStepKey, nearestIndex } from "./crosshair";
import { seriesAnnouncement, seriesLabel, seriesStepIndex, type SeriesPoint } from "./series";

/** What the crosshair needs from one draw. */
export interface SeriesCrosshairChart {
  readonly svg: Element;
  readonly records: readonly SeriesPoint[];
  readonly x: (iso: string) => number;
  readonly y: (value: number) => number;
  readonly invertX: (px: number) => string;
  readonly top: number;
  readonly bottom: number;
}

export interface SeriesCrosshairElements {
  /** The focusable `[data-series-plot]` container (dir="ltr", position: relative). */
  readonly plot: HTMLElement;
  readonly overlay: HTMLElement;
  readonly rule: HTMLElement;
  readonly dot: HTMLElement;
  /** The label chip inside the plot (aria-hidden). */
  readonly label: HTMLElement;
  /** The polite, atomic live region. */
  readonly live: HTMLElement;
}

export interface SeriesCrosshair {
  /** After each draw: keep the crosshair on the same date if it is in view, else hide it. */
  update(chart: SeriesCrosshairChart): void;
  /** Hides the crosshair and label, cancels a pending announcement and clears the live region. */
  reset(): void;
}

/** Delay of the keyboard announcement after the last step. */
export const ANNOUNCE_DELAY_MS = 300;
/** Horizontal travel (CSS px) before a touch drag locks into scrubbing. */
const LOCK_PX = 8;
/** Gap (CSS px) between the point and the chip. */
const CHIP_GAP = 8;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/** Wires the crosshair to one plot. */
export function attachSeriesCrosshair(els: SeriesCrosshairElements, id: OfficialSeriesId, lang: Locale): SeriesCrosshair {
  const { plot, overlay, rule, dot, label, live } = els;
  let chart: SeriesCrosshairChart | null = null;
  let index: number | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let touch: { id: number; x0: number; y0: number; had: boolean; locked: boolean; moved: boolean } | null = null;

  /** The SVG's offset in the plot and its CSS-px per SVG-px factor. */
  function frame(c: SeriesCrosshairChart): { dx: number; dy: number; k: number } {
    const box = plot.getBoundingClientRect();
    const svgBox = c.svg.getBoundingClientRect();
    const width = Number(c.svg.getAttribute("width"));
    const k = width > 0 && svgBox.width > 0 ? svgBox.width / width : 1;
    return { dx: svgBox.left - box.left, dy: svgBox.top - box.top, k };
  }

  function cancelAnnouncement(): void {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  function hide(): void {
    cancelAnnouncement();
    index = null;
    overlay.hidden = true;
    label.hidden = true;
    label.replaceChildren();
    delete plot.dataset.crosshairDate;
  }

  function announceNow(): void {
    cancelAnnouncement();
    const point = chart && index !== null ? chart.records[index] : undefined;
    if (point) live.textContent = seriesAnnouncement(point, id, lang);
  }

  function announceLater(): void {
    cancelAnnouncement();
    timer = setTimeout(announceNow, ANNOUNCE_DELAY_MS);
  }

  function place(i: number): void {
    if (!chart) return;
    const point = chart.records[i];
    if (!point) return;
    index = i;
    const { dx, dy, k } = frame(chart);
    const px = chart.x(point.date) * k + dx;
    const py = chart.y(point.value) * k + dy;
    overlay.hidden = false;
    rule.style.insetInlineStart = `${px}px`;
    rule.style.insetBlockStart = `${chart.top * k + dy}px`;
    rule.style.blockSize = `${Math.max(0, chart.bottom - chart.top) * k}px`;
    dot.style.insetInlineStart = `${px}px`;
    dot.style.insetBlockStart = `${py}px`;
    plot.dataset.crosshairDate = point.date;

    const lines = seriesLabel(point, id, lang).map((text) => {
      const line = plot.ownerDocument.createElement("span");
      line.className = "series-chart__label-line";
      line.textContent = text;
      return line;
    });
    label.replaceChildren(...lines);
    // Measured at the plot's start edge, so its width is never squeezed by the previous position
    // (an absolutely positioned box shrinks to the room left before the plot's edge).
    label.style.insetInlineStart = "0px";
    label.style.insetBlockStart = "0px";
    label.hidden = false;
    // Beside the point, preferring above and to the inline end; flipped or clamped inside the plot.
    const w = label.offsetWidth;
    const h = label.offsetHeight;
    const width = plot.clientWidth;
    const height = plot.clientHeight;
    let left = px + CHIP_GAP;
    let beside = left + w <= width;
    if (!beside) {
      left = px - CHIP_GAP - w;
      beside = left >= 0;
    }
    let top: number;
    if (beside) {
      top = clamp(py - CHIP_GAP - h, 0, height - h);
    } else {
      left = clamp(left, 0, width - w);
      top = py - CHIP_GAP - h >= 0 ? py - CHIP_GAP - h : py + CHIP_GAP;
      if (top + h > height && py - CHIP_GAP - h < 0) top = clamp(top, 0, height - h);
    }
    // `left` is measured from the plot's left edge (the plot is dir="ltr"). The label carries the
    // page direction (Story 7.6), and its inline start is its own right edge in Arabic.
    const rtl = getComputedStyle(label).direction === "rtl";
    label.style.insetInlineStart = `${rtl ? width - left - w : left}px`;
    label.style.insetBlockStart = `${top}px`;
  }

  function placeAt(clientX: number): void {
    if (!chart || chart.records.length === 0) return;
    const { dx, k } = frame(chart);
    const svgX = (clientX - plot.getBoundingClientRect().left - dx) / k;
    place(nearestIndex(chart.records, chart.invertX(svgX)));
  }

  const onChip = (event: Event) => event.target instanceof Node && label.contains(event.target);

  plot.addEventListener("keydown", (event) => {
    if (event.target !== plot) return;
    if (event.key === "Escape" || event.key === "Esc") {
      hide();
      live.textContent = "";
      return;
    }
    if (!isStepKey(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!chart || chart.records.length === 0) return;
    event.preventDefault();
    place(seriesStepIndex(chart.records, index, event.key));
    announceLater();
  });

  plot.addEventListener("pointerdown", (event) => {
    if (!chart || onChip(event)) return;
    if (event.pointerType === "touch") {
      // One finger only: a second touch never overwrites the first one's scrub.
      if (!event.isPrimary || touch !== null) return;
      touch = { id: event.pointerId, x0: event.clientX, y0: event.clientY, had: index !== null, locked: false, moved: false };
      return;
    }
    if (event.button !== 0) return;
    cancelAnnouncement();
    placeAt(event.clientX);
  });

  plot.addEventListener("pointermove", (event) => {
    if (!chart) return;
    if (event.pointerType === "touch") {
      if (!touch || touch.id !== event.pointerId) return;
      const dx = event.clientX - touch.x0;
      const dy = event.clientY - touch.y0;
      if (Math.abs(dx) >= LOCK_PX || Math.abs(dy) >= LOCK_PX) touch.moved = true;
      if (!touch.locked && touch.had && Math.abs(dx) > Math.abs(dy) && Math.abs(dx) >= LOCK_PX) touch.locked = true;
      if (touch.locked) placeAt(event.clientX);
      return;
    }
    if (onChip(event)) return;
    cancelAnnouncement();
    placeAt(event.clientX);
  });

  // Esc also dismisses a hover-placed chip while the plot is not focused (WCAG 1.4.13).
  plot.ownerDocument.addEventListener("keydown", (event) => {
    if ((event.key !== "Escape" && event.key !== "Esc") || index === null || event.defaultPrevented) return;
    if (plot.ownerDocument.activeElement === plot) return;
    hide();
    live.textContent = "";
  });

  plot.addEventListener("pointerup", (event) => {
    if (event.pointerType !== "touch" || !touch || touch.id !== event.pointerId) return;
    const { locked, moved } = touch;
    touch = null;
    if (locked) {
      announceNow();
    } else if (!moved && !onChip(event)) {
      placeAt(event.clientX);
      announceNow();
    }
  });

  plot.addEventListener("pointercancel", (event) => {
    if (!touch || touch.id !== event.pointerId) return;
    const { locked } = touch;
    touch = null;
    if (locked) announceNow();
  });

  plot.addEventListener("pointerleave", (event) => {
    if (event.pointerType === "touch") return;
    if (plot.ownerDocument.activeElement !== plot) hide();
  });

  return {
    update(next) {
      const date = chart && index !== null ? chart.records[index]?.date : undefined;
      chart = next;
      if (date === undefined) {
        hide();
        return;
      }
      const at = next.records.findIndex((r) => r.date === date);
      if (at < 0) hide();
      else place(at);
    },
    reset() {
      chart = null;
      touch = null;
      hide();
      live.textContent = "";
    },
  };
}
