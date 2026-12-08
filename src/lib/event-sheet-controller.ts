/**
 * The Event sheet and side panel in the browser (Story 2.10, FR-9, UX-DR30/31/32), for the markup of
 * src/components/events/EventSheet.astro. Part of a Currency page's initial JS: it imports only the
 * pure helpers of event-sheet.ts and share.ts (never Plot or a chart draw module).
 *
 * - Opening: a plain left click or Enter on an Event Marker (`a.rate-chart__marker`), a cluster link
 *   (`a.rate-chart__cluster-link`) or an "Events in this range" row (`a.events-in-range__link`), found
 *   through delegated listeners on the chart root and the list, opens the Event when its id is in the
 *   chart's inline Event slice. Modified clicks and other ids navigate as usual.
 * - Content: the prerendered Event page (the slice entry's same-origin `href`) is fetched and its
 *   `[data-event-summary]` block (headings one level down) and `[data-share]` block are shown; Share
 *   is wired with `wireShare`. A static skeleton shows while fetching. Any failure (network, status,
 *   extraction) falls back to `location.replace(href)` (the pushed Event entry becomes the Event page). Once in, the title (tabindex -1) is focused
 *   and `document.title` becomes the fetched page's title.
 * - Below 768px: a modal sheet (`role="dialog"`, `aria-modal`), every element outside it `inert`
 *   (the siblings along its ancestor chain, except the Toast), Tab and Shift+Tab wrap inside it.
 *   Dragging the handle up makes it full height (a tap on it toggles full height); dragging it down
 *   past a threshold closes it. In-sheet citations (`#src-…`) move within the sheet, with no history step.
 *   "View on chart" closes it and dispatches `ll:show-date` (`place: true`) on the chart root.
 * - From 768px: a region in the side panel that replaces the list while open; no inert, no trap.
 *   Esc closes only while focus is in the panel. A media-query change while open re-lays it out.
 * - History: opening pushes `{ llEvent: id }` at the Event page's address (or replaces it when an
 *   Event is already open); closing by X, Esc, swipe or "View on chart" goes back when this page
 *   pushed the entry. A `popstate` without `llEvent` closes it (focus returned) and restores the title;
 *   with a known id it opens that Event.
 * - Focus on close: the opener when still connected and visible, else the cluster button whose list
 *   holds the Event, else the chart plot ("View on chart": the plot, from the chart controller).
 * - `?event={id}` on load with an id of the slice: the address is replaced by the bare Currency path,
 *   the Event opens as above and `ll:show-date` (`place: false`) brings its marker into range. An
 *   unknown id is ignored and the query left alone.
 */
import { extractEventContent, nextFocusTarget, SHOW_DATE_EVENT, type ShowDateDetail } from "./event-sheet";
import { wireShare } from "./share";
import { track } from "./track";

/** The phone layout (a modal sheet); keep in sync with the 768px breakpoint in global.css. */
const SHEET_QUERY = "(width < 768px)";
const OPENERS = "a.rate-chart__marker, a.rate-chart__cluster-link, a.events-in-range__link";
const KEBAB_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Handle travel (CSS px) upwards that makes the sheet full height, and downwards that closes it. */
const DRAG_FULL_PX = 40;
const DRAG_CLOSE_PX = 80;
/** Handle travel (CSS px) below which a press counts as a tap. */
const TAP_PX = 5;
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface SliceEntry {
  readonly id: string;
  readonly rateDate: string;
  readonly href: string;
}

/** The chart's inline Event slice by id (only entries with a kebab id, an ISO date and a same-origin path). */
function readSlice(chart: HTMLElement, origin: string): Map<string, SliceEntry> {
  const entries = new Map<string, SliceEntry>();
  let parsed: unknown;
  try {
    parsed = JSON.parse(chart.querySelector("script[data-event-slice]")?.textContent ?? "");
  } catch {
    return entries;
  }
  if (!Array.isArray(parsed)) return entries;
  for (const item of parsed as unknown[]) {
    if (typeof item !== "object" || item === null) continue;
    const { id, rateDate, href } = item as Record<string, unknown>;
    if (typeof id !== "string" || !KEBAB_ID.test(id) || typeof rateDate !== "string" || !ISO_DATE.test(rateDate)) continue;
    if (typeof href !== "string") continue;
    let sameOrigin = false;
    try {
      sameOrigin = new URL(href, origin).origin === origin;
    } catch {
      // Not a URL: skipped.
    }
    if (!sameOrigin) continue;
    entries.set(id, { id, rateDate, href });
  }
  return entries;
}

/** Sets up every Event sheet in `doc`. */
export function setUpEventSheets(doc: Document): void {
  for (const sheet of doc.querySelectorAll<HTMLElement>("[data-event-sheet]")) setUp(sheet);
}

const isUsable = (el: HTMLElement): boolean => el.isConnected && el.getClientRects().length > 0;

function setUp(sheet: HTMLElement): void {
  const doc = sheet.ownerDocument;
  const win = doc.defaultView;
  if (!win) return;
  const pair = sheet.dataset.pair ?? "";
  const chart = [...doc.querySelectorAll<HTMLElement>("[data-rate-chart]")].find((el) => el.dataset.pair === pair && !el.dataset.center);
  const list = [...doc.querySelectorAll<HTMLElement>("[data-events-in-range]")].find((el) => el.dataset.pair === pair) ?? null;
  const body = sheet.querySelector<HTMLElement>("[data-event-sheet-body]");
  const content = sheet.querySelector<HTMLElement>("[data-event-sheet-content]");
  const skeleton = sheet.querySelector<HTMLElement>("[data-event-sheet-skeleton]");
  const loading = sheet.querySelector<HTMLElement>("[data-event-sheet-loading]");
  const closeButton = sheet.querySelector<HTMLButtonElement>("[data-event-sheet-close]");
  const chartLink = sheet.querySelector<HTMLAnchorElement>("[data-event-sheet-chart]");
  const handle = sheet.querySelector<HTMLElement>("[data-event-sheet-handle]");
  if (!chart || !body || !content || !skeleton || !loading || !closeButton || !chartLink || !handle) return;
  const slice = readSlice(chart, win.location.origin);
  if (slice.size === 0) return;
  const plot = chart.querySelector<HTMLElement>("[data-chart-plot]");
  const history = win.history;
  const location = win.location;
  const media = typeof win.matchMedia === "function" ? win.matchMedia(SHEET_QUERY) : null;

  const baseTitle = doc.title;
  /** The page's own address (path, query and hash) while no Event is shown. */
  const here = (): string => location.pathname + location.search + location.hash;
  let basePath = here();
  /** The Event shown (or loading), or null when closed. */
  let openId: string | null = null;
  let opener: HTMLElement | null = null;
  /** True while the current history entry is an Event entry this page pushed (back returns to the Currency page). */
  let pushed = false;
  /** Bumped on every open and close, so a late fetch never fills a closed or newer sheet. */
  let token = 0;
  let modal = false;
  let inerted: HTMLElement[] = [];
  let drag: { id: number; y0: number; dy: number } | null = null;
  /** The scroll restoration mode to put back after a `history.back()` of `close`. */
  let restoreScroll: ScrollRestoration | null = null;

  const isPhone = (): boolean => media?.matches ?? false;

  /** Makes every element outside the sheet inert (`on`), or undoes it. The Toast stays live. */
  function setInert(on: boolean): void {
    if (!on) {
      for (const el of inerted) el.inert = false;
      inerted = [];
      return;
    }
    if (inerted.length > 0) return;
    let node: HTMLElement = sheet;
    while (node.parentElement && node !== doc.body) {
      const parent: HTMLElement = node.parentElement;
      for (const sibling of parent.children) {
        if (sibling === node || !(sibling instanceof HTMLElement) || sibling.inert) continue;
        if (sibling.matches("script, style, template, [data-toast]")) continue;
        sibling.inert = true;
        inerted.push(sibling);
      }
      node = parent;
    }
  }

  /** Lays the open sheet out for the current viewport: a modal sheet on phones, a panel region from 768px. */
  function applyLayout(): void {
    if (openId === null) return;
    modal = isPhone();
    if (modal) {
      sheet.setAttribute("role", "dialog");
      sheet.setAttribute("aria-modal", "true");
      chartLink!.hidden = false;
      if (list) list.hidden = false;
      setInert(true);
    } else {
      sheet.setAttribute("role", "region");
      sheet.removeAttribute("aria-modal");
      endDrag();
      sheet.classList.remove("event-sheet--full");
      chartLink!.hidden = true;
      if (list) list.hidden = true;
      setInert(false);
    }
  }

  function endDrag(): void {
    drag = null;
    sheet.style.transform = "";
    sheet.classList.remove("event-sheet--dragging");
  }

  async function open(id: string, from: HTMLElement | null, push: boolean): Promise<void> {
    const entry = slice.get(id);
    if (!entry) return;
    const wasOpen = openId !== null;
    if (from !== null || !wasOpen) opener = from;
    openId = id;
    const mine = ++token;
    if (push) {
      const state = { llEvent: id };
      if (wasOpen && pushed) history.replaceState(state, "", entry.href);
      else history.pushState(state, "", entry.href);
      pushed = true;
    }
    endDrag();
    sheet.classList.remove("event-sheet--full");
    body!.replaceChildren();
    skeleton!.hidden = false;
    sheet.setAttribute("aria-labelledby", loading!.id);
    sheet.setAttribute("aria-busy", "true");
    sheet.hidden = false;
    applyLayout();
    content!.scrollTop = 0;
    sheet.focus();

    let html: string;
    try {
      const response = await win!.fetch(entry.href, { credentials: "same-origin" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      html = await response.text();
    } catch {
      if (mine === token) location.replace(entry.href);
      return;
    }
    if (mine !== token) return;
    const result = extractEventContent(html, id);
    if (result === null) {
      location.replace(entry.href);
      return;
    }
    // Story 3.7: the Event page's own "Report an error" link (its body names the Event's address);
    // the Currency page's link outside the sheet is never rewritten.
    body!.innerHTML = result.summary + (result.share ?? "") + (result.reportError ?? "");
    const share = body!.querySelector<HTMLElement>("[data-share]");
    if (share) wireShare(share);
    const title = body!.querySelector<HTMLElement>(".event-summary__title");
    skeleton!.hidden = true;
    sheet.removeAttribute("aria-busy");
    if (title?.id) sheet.setAttribute("aria-labelledby", title.id);
    doc.title = result.title;
    if (title) {
      title.tabIndex = -1;
      title.focus();
    }
    // Story 8.2: the Event Summary is shown (sheet, side panel or `?event=` deep link). No pair.
    track("event_open", { lang: doc.documentElement.lang });
  }

  /** The cluster button whose list holds Event `id`, if any. */
  function clusterButtonFor(id: string): HTMLElement | null {
    const listEl = chart!.querySelector<HTMLElement>(`.rate-chart__cluster-list [data-event-id="${id}"]`)?.closest<HTMLElement>(".rate-chart__cluster-list");
    return listEl?.id ? chart!.querySelector<HTMLElement>(`.rate-chart__cluster[aria-controls="${listEl.id}"]`) : null;
  }

  /**
   * Closes the sheet. `goBack`: the visitor closed it here (X, Esc, swipe, "View on chart"), so the
   * Event entry this page pushed is left with `history.back()` (else the address is put back).
   * `returnFocus`: focus goes to the opener (or its fallbacks).
   */
  function close(goBack: boolean, returnFocus: boolean): void {
    if (openId === null) return;
    const id = openId;
    openId = null;
    token += 1;
    endDrag();
    setInert(false);
    modal = false;
    sheet.hidden = true;
    sheet.classList.remove("event-sheet--full");
    sheet.removeAttribute("role");
    sheet.removeAttribute("aria-modal");
    sheet.removeAttribute("aria-busy");
    body!.replaceChildren();
    skeleton!.hidden = true;
    if (list) list.hidden = false;
    doc.title = baseTitle;
    if (goBack) {
      if (pushed) {
        pushed = false;
        // The page stays where it is (focus may just have moved): no scroll restoration for this step.
        restoreScroll = history.scrollRestoration;
        history.scrollRestoration = "manual";
        history.back();
      } else if (here() !== basePath) {
        history.replaceState(null, "", basePath);
      }
    }
    if (returnFocus) nextFocusTarget(opener, isUsable, clusterButtonFor(id), plot)?.focus();
    opener = null;
  }

  // Opening: delegated on the chart root (markers and cluster links) and the list (rows).
  const onClick = (event: MouseEvent): void => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>(OPENERS) : null;
    if (!link) return;
    const id = link.dataset.eventId ?? link.closest<HTMLElement>("[data-event-id]")?.dataset.eventId;
    if (id === undefined || !slice.has(id)) return;
    event.preventDefault();
    void open(id, link, true);
  };
  chart.addEventListener("click", onClick);
  list?.addEventListener("click", onClick);

  closeButton.addEventListener("click", () => close(true, true));

  // In-sheet citations (`#src-{id}`): move to the source row inside the sheet, with no history step
  // (a fragment navigation would fire popstate and close the sheet).
  body.addEventListener("click", (event) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
    if (!link || !body!.contains(link)) return;
    event.preventDefault();
    const id = decodeURIComponent(link.getAttribute("href")!.slice(1));
    const target = [...body!.querySelectorAll<HTMLElement>("[id]")].find((el) => el.id === id);
    if (!target) return;
    if (!target.matches(FOCUSABLE) && !target.hasAttribute("tabindex")) target.tabIndex = -1;
    target.scrollIntoView({ block: "nearest" });
    target.focus({ preventScroll: true });
  });

  chartLink.addEventListener("click", (event) => {
    event.preventDefault();
    const entry = openId === null ? undefined : slice.get(openId);
    close(true, false);
    if (entry) chart.dispatchEvent(new CustomEvent<ShowDateDetail>(SHOW_DATE_EVENT, { detail: { date: entry.rateDate, place: true } }));
  });

  doc.addEventListener("keydown", (event) => {
    if (openId === null) return;
    if (event.key === "Escape" || event.key === "Esc") {
      if (!modal && !sheet.contains(doc.activeElement)) return;
      event.preventDefault();
      close(true, true);
      return;
    }
    if (event.key !== "Tab" || !modal) return;
    // Tab and Shift+Tab wrap inside the sheet (everything else is inert).
    const items = [...sheet.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(isUsable);
    const first = items[0];
    const last = items.at(-1);
    const active = doc.activeElement;
    if (first === undefined || last === undefined) {
      event.preventDefault();
      sheet.focus();
    } else if (event.shiftKey && (active === first || active === sheet || !sheet.contains(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !sheet.contains(active))) {
      event.preventDefault();
      first.focus();
    }
  });

  // Dragging the handle (pointer events; X and Esc always work too).
  handle.addEventListener("pointerdown", (event) => {
    if (!modal || (event.pointerType === "mouse" && event.button !== 0)) return;
    drag = { id: event.pointerId, y0: event.clientY, dy: 0 };
    handle.setPointerCapture?.(event.pointerId);
    sheet.classList.add("event-sheet--dragging");
  });
  handle.addEventListener("pointermove", (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    drag.dy = event.clientY - drag.y0;
    sheet.style.transform = drag.dy > 0 ? `translateY(${drag.dy}px)` : "";
  });
  handle.addEventListener("pointerup", (event) => {
    if (!drag || drag.id !== event.pointerId) return;
    const { dy } = drag;
    endDrag();
    // A tap (no real travel) toggles full height, so it never needs a drag gesture.
    if (Math.abs(dy) < TAP_PX) sheet.classList.toggle("event-sheet--full");
    else if (dy <= -DRAG_FULL_PX) sheet.classList.add("event-sheet--full");
    else if (dy >= DRAG_CLOSE_PX) close(true, true);
  });
  handle.addEventListener("pointercancel", (event) => {
    if (drag && drag.id === event.pointerId) endDrag();
  });

  media?.addEventListener?.("change", applyLayout);

  win.addEventListener("popstate", (event) => {
    if (restoreScroll !== null) {
      const mode = restoreScroll;
      restoreScroll = null;
      win.setTimeout(() => (history.scrollRestoration = mode), 0);
    }
    const state: unknown = event.state;
    const id = typeof state === "object" && state !== null ? (state as { llEvent?: unknown }).llEvent : undefined;
    if (typeof id === "string" && slice.has(id)) {
      // An Event entry of this page: the one before it is the Currency page.
      pushed = true;
      if (openId !== id) {
        // Another Event: its opener is unknown (focus falls back on close).
        opener = null;
        void open(id, null, false);
      }
      return;
    }
    pushed = false;
    if (openId !== null) close(false, true);
    doc.title = baseTitle;
  });

  // `?event={id}`: open it (a known id only), and bring its marker into the chart's range.
  const params = new URLSearchParams(location.search);
  const requested = params.get("event");
  const entry = requested === null ? undefined : slice.get(requested);
  if (entry) {
    // Only the `event` parameter goes: the rest of the query and the hash stay.
    params.delete("event");
    const rest = params.toString();
    basePath = location.pathname + (rest === "" ? "" : `?${rest}`) + location.hash;
    history.replaceState(null, "", basePath);
    void open(entry.id, null, true);
    // After the chart controller (another module script) has wired its listener.
    const show = () => chart.dispatchEvent(new CustomEvent<ShowDateDetail>(SHOW_DATE_EVENT, { detail: { date: entry.rateDate, place: false } }));
    if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", show, { once: true });
    else win.setTimeout(show, 0);
  }
}
