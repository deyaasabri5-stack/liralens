/**
 * The History Chart crosshair in the browser (Story 2.3): a vertical rule and a dot over the plot,
 * the Crosshair label chip beside the point and the polite live region. Imported only by the lazy
 * draw module (rate-chart-draw.ts re-exports `attachCrosshair`), so none of this is in a page's
 * initial JS.
 *
 * - Mouse/pen: moving places the crosshair (never announced); pressing places it. Leaving the plot
 *   hides it unless the plot has focus. Moving over the chip keeps it where it is (hoverable).
 * - Touch: a tap places it; a drag scrubs only when a crosshair was already placed and the gesture
 *   locked horizontal (|dx| > |dy| and |dx| ≥ 8px); vertical drags stay with the page (`pan-y`).
 *   The live region is set at touch end.
 * - Keys on the focused plot: ← → PageUp PageDown Home End step (← is always earlier, never
 *   mirrored), announced ~300ms after the last step; Esc hides the label and crosshair.
 * - Story 2.8: `[` / `]` jump to the previous / next Event Marker's day (matched on `event.key`,
 *   ignoring Ctrl/Alt for AltGr layouts, not Meta), announced like the other steps; Enter on a
 *   marker day calls `openEvent` with its first Event (the marker layer follows the link or opens
 *   the cluster). The label adds "Event: {title}" lines and the live phrase names the Events.
 * - Story 2.9: on a day in `unexplained` with no Event Marker, the label's last line and the end of
 *   the live phrase say "No explanation recorded yet for this move."
 *
 * - Story 2.10: `placeOn(date)` places it on the published day in view nearest to a date (the Event
 *   sheet's "View on chart"), announced like a key step.
 *
 * Every position snaps to a published Rate Date in view (crosshair.ts). No transitions, ever.
 */
import type { Locale } from "../../../site.config";
import type { Rate } from "../../lib/data/schemas";
import {
  crosshairAnnouncementParts,
  crosshairEventLines,
  crosshairGapLines,
  crosshairLabelLines,
  isEventStepKey,
  isStepKey,
  nearestIndex,
  stepIndex,
  type CrosshairEvent,
} from "./crosshair";
import { eventsOnDay, markerDays, stepEventDay } from "./events";
import type { ChartKind } from "./kind";
import { DEFAULT_RANGE, type Range } from "./range";

/** What the crosshair needs from one draw (a subset of rate-chart-draw.ts DrawnChart). */
export interface CrosshairChart {
  readonly svg: Element;
  readonly records: readonly Rate[];
  readonly history: readonly Rate[];
  readonly x: (iso: string) => number;
  readonly y: (value: number) => number;
  readonly invertX: (px: number) => string;
  readonly top: number;
  readonly bottom: number;
  /** The Events drawn as markers (Story 2.8), oldest first; none ⇒ `[`/`]`/Enter do nothing. */
  readonly events?: readonly (CrosshairEvent & { readonly id: string; readonly rateDate: string })[];
  /** The Rate Dates of the pair's unexplained Large Moves (Story 2.9); none ⇒ no gap sentence. */
  readonly unexplained?: ReadonlySet<string>;
}

export interface CrosshairElements {
  /** The focusable `[data-chart-plot]` container (dir="ltr", position: relative). */
  readonly plot: HTMLElement;
  /** The rule-and-dot overlay inside the plot. */
  readonly overlay: HTMLElement;
  readonly rule: HTMLElement;
  readonly dot: HTMLElement;
  /** The Crosshair label chip inside the plot (aria-hidden). */
  readonly label: HTMLElement;
  /** The polite, atomic live region. */
  readonly live: HTMLElement;
}

export interface Crosshair {
  /** After each draw: keep the crosshair on the same Rate Date if it is in view, else hide it. */
  update(chart: CrosshairChart, range: Range): void;
  /** Hides the crosshair and label, cancels a pending announcement and clears the live region. */
  reset(): void;
  /**
   * Story 2.10 ("View on chart"): places the crosshair on the published day in view nearest to
   * `date` (an ISO date) and announces it like a key step. False (nothing placed) before a draw.
   */
  placeOn(date: string): boolean;
}

/** Delay of the keyboard announcement after the last step. */
const ANNOUNCE_DELAY_MS = 300;
/** Horizontal travel (CSS px) before a touch drag locks into scrubbing. */
const LOCK_PX = 8;
/** Gap (CSS px) between the point and the chip. */
const CHIP_GAP = 8;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi));

/**
 * Wires the crosshair to one plot. `openEvent` (Story 2.8) is called with an Event id when Enter is
 * pressed on the focused plot with the crosshair on that Event's marker day. `kind` (follow-up of
 * 2026-12-08) words the label and the live region for the lira strength index.
 */
export function attachCrosshair(
  els: CrosshairElements,
  lang: Locale,
  pegText: string | null,
  openEvent?: (eventId: string) => void,
  pegLang: Locale | null = null,
  kind: ChartKind = "rate",
): Crosshair {
  const { plot, overlay, rule, dot, label, live } = els;
  let chart: CrosshairChart | null = null;
  let range: Range = DEFAULT_RANGE;
  let index: number | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let touch: { id: number; x0: number; y0: number; had: boolean; locked: boolean; moved: boolean } | null = null;

  /** The SVG's offset in the plot and its CSS-px per SVG-px factor. */
  function frame(c: CrosshairChart): { dx: number; dy: number; k: number } {
    const box = plot.getBoundingClientRect();
    const svgBox = c.svg.getBoundingClientRect();
    const width = Number(c.svg.getAttribute("width"));
    const k = width > 0 && svgBox.width > 0 ? svgBox.width / width : 1;
    return { dx: svgBox.left - box.left, dy: svgBox.top - box.top, k };
  }

  function hide(): void {
    cancelAnnouncement();
    index = null;
    overlay.hidden = true;
    label.hidden = true;
    label.replaceChildren();
    delete plot.dataset.crosshairDate;
  }

  /** The Events whose marker sits on `c.records[i]`. */
  function dayEvents(c: CrosshairChart, i: number) {
    return c.events && c.events.length > 0 ? eventsOnDay(c.records, c.events, i) : [];
  }

  /** True when `c.records[i]` is an unexplained Large Move with no Event Marker on its day (Story 2.9). */
  function isGap(c: CrosshairChart, i: number, dayEventCount: number): boolean {
    const record = c.records[i];
    return dayEventCount === 0 && record !== undefined && (c.unexplained?.has(record.date) ?? false);
  }

  function cancelAnnouncement(): void {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  function announceNow(): void {
    cancelAnnouncement();
    if (!chart || index === null) return;
    const record = chart.records[index];
    if (!record) return;
    const at = chart.history.indexOf(record);
    const events = dayEvents(chart, index);
    const gap = isGap(chart, index, events.length);
    const parts =
      at >= 0
        ? crosshairAnnouncementParts(chart.history, at, lang, pegText, events, gap, pegLang, kind)
        : crosshairAnnouncementParts(chart.records, index, lang, pegText, events, gap, pegLang, kind);
    // Story 7.12 (D6): a part in another language (a fallback Event title, the fallback peg text) is a
    // child <span lang> (+ dir on Arabic pages), so a screen reader can switch voice for it.
    live.replaceChildren(
      ...parts.map(({ text, lang: partLang, dir }) => {
        if (partLang === undefined) return plot.ownerDocument.createTextNode(text);
        const span = plot.ownerDocument.createElement("span");
        span.textContent = text;
        span.lang = partLang;
        if (dir !== undefined) span.dir = dir;
        return span;
      }),
    );
  }

  function announceLater(): void {
    cancelAnnouncement();
    timer = setTimeout(announceNow, ANNOUNCE_DELAY_MS);
  }

  function place(i: number): void {
    if (!chart) return;
    const record = chart.records[i];
    if (!record) return;
    index = i;
    const { dx, dy, k } = frame(chart);
    const px = chart.x(record.date) * k + dx;
    const py = chart.y(record.value) * k + dy;
    overlay.hidden = false;
    rule.style.insetInlineStart = `${px}px`;
    rule.style.insetBlockStart = `${chart.top * k + dy}px`;
    rule.style.blockSize = `${Math.max(0, chart.bottom - chart.top) * k}px`;
    dot.style.insetInlineStart = `${px}px`;
    dot.style.insetBlockStart = `${py}px`;
    plot.dataset.crosshairDate = record.date;

    const events = dayEvents(chart, i);
    const texts: { text: string; lang?: string; dir?: string }[] = [
      ...crosshairLabelLines(record, lang, pegText, pegLang, kind),
      ...crosshairEventLines(events, lang),
      ...crosshairGapLines(isGap(chart, i, events.length), lang).map((text) => ({ text })),
    ];
    const lines = texts.map(({ text, lang: textLang, dir: textDir }) => {
      const line = plot.ownerDocument.createElement("span");
      line.className = "rate-chart__label-line";
      line.textContent = text;
      if (textLang !== undefined) line.lang = textLang;
      if (textDir !== undefined) line.dir = textDir;
      return line;
    });
    label.replaceChildren(...lines);
    // Measured at the plot's start edge, so its width is never squeezed by the previous position
    // (an absolutely positioned box shrinks to the room left before the plot's edge).
    label.style.insetInlineStart = "0px";
    label.style.insetBlockStart = "0px";
    label.hidden = false;
    // Beside the point, preferring above and to the inline end; flipped or clamped inside the plot,
    // and never over the point (when it cannot sit beside it, it sits above or below it).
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
      cancelAnnouncement();
      live.textContent = "";
      return;
    }
    // `[` and `]`: matched on the key only; Ctrl/Alt are ignored (AltGr layouts such as Turkish Q
    // report Ctrl+Alt for them), Meta is not.
    if (isEventStepKey(event.key) && !event.metaKey) {
      if (!chart || chart.records.length === 0) return;
      const next = stepEventDay(markerDays(chart.records, chart.events ?? []), index, event.key);
      if (next === null) return;
      event.preventDefault();
      place(next);
      announceLater();
      return;
    }
    if (event.key === "Enter" && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      if (!chart || index === null) return;
      const first = dayEvents(chart, index)[0];
      if (first === undefined) return;
      event.preventDefault();
      openEvent?.(first.id);
      return;
    }
    if (!isStepKey(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
    if (!chart || chart.records.length === 0) return;
    event.preventDefault();
    place(stepIndex(chart.records, index, event.key, range));
    announceLater();
  });

  plot.addEventListener("pointerdown", (event) => {
    if (!chart || onChip(event)) return;
    if (event.pointerType === "touch") {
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
    if ((event.key !== "Escape" && event.key !== "Esc") || index === null) return;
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
    update(next, nextRange) {
      const date = chart && index !== null ? chart.records[index]?.date : undefined;
      chart = next;
      range = nextRange;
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
      cancelAnnouncement();
      live.textContent = "";
    },
    placeOn(date) {
      if (!chart || chart.records.length === 0) return false;
      place(nearestIndex(chart.records, date));
      announceLater();
      return true;
    },
  };
}
