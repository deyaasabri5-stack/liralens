/**
 * Pure helpers of the Event sheet and side panel (Story 2.10, FR-9, UX-DR30/31/32). No DOM globals at
 * import and no dependencies, so they are unit-tested directly (tests/unit/event-sheet.test.ts) and
 * cost almost nothing in a Currency page's initial JS. The browser wiring is event-sheet-controller.ts;
 * the chart controller uses `rangeForDate` for "View on chart" and `?event=`.
 */

/** The event the Event sheet dispatches on a chart root; the chart controller handles it (Story 2.10). */
export const SHOW_DATE_EVENT = "ll:show-date";
export interface ShowDateDetail {
  /** An ISO date (an Event's Rate Date). */
  readonly date: string;
  /** True: also place the crosshair on it and focus the plot. */
  readonly place: boolean;
}

/** The Range chips, smallest window first (range.ts RANGES; this file imports nothing). */
const RANGES = ["1M", "1Y", "5Y", "All"] as const;
export type SheetRange = (typeof RANGES)[number];
const RANGE_MONTHS: Readonly<Record<Exclude<SheetRange, "All">, number>> = { "1M": 1, "1Y": 12, "5Y": 60 };

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/** `iso` minus `months` calendar months, the day clamped to the month end (range.ts minusMonths). */
function minusMonths(iso: string, months: number): string {
  const m = ISO.exec(iso);
  if (!m) throw new RangeError(`Not a YYYY-MM-DD date: ${JSON.stringify(iso)}`);
  const index = Number(m[1]) * 12 + (Number(m[2]) - 1) - months;
  const y = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const last = new Date(Date.UTC(y, month, 0)).getUTCDate();
  return `${pad(y, 4)}-${pad(month)}-${pad(Math.min(Number(m[3]), last))}`;
}

/**
 * The smallest Range (1M, 1Y, 5Y, then All) whose window holds `date`, for records running from
 * `first` to `last` (ISO Rate Dates): each window ends at `last` and starts its months before it,
 * never before `first` (rangeWindow in range.ts). Null when `date` is outside the records.
 */
export function rangeForDate(date: string, first: string, last: string): SheetRange | null {
  if (!ISO.test(date) || date < first || date > last) return null;
  for (const range of RANGES) {
    if (range === "All") return range;
    const wanted = minusMonths(last, RANGE_MONTHS[range]);
    if (date >= (wanted < first ? first : wanted)) return range;
  }
  return null;
}

/**
 * The fetched Event page's summary block with every heading one level down (h1→h2, h2→h3, …, h5→h6),
 * so it sits under the Currency page's own h1. Works on the serialized HTML of the block.
 */
export function relevelHeadings(html: string): string {
  return html.replace(/<(\/?)h([1-5])(?=[\s/>])/gi, (_, slash: string, level: string) => `<${slash}h${Number(level) + 1}`);
}

/** What `extractEventContent` needs from a parsed document (a DOMParser `Document`). */
export interface ParsedPage {
  querySelector(selector: string): { readonly outerHTML: string; readonly textContent: string | null } | null;
}

export interface EventContent {
  /** The `[data-event-summary]` block, headings re-levelled (`relevelHeadings`). */
  readonly summary: string;
  /** The page's `[data-share]` block, or null when it has none. */
  readonly share: string | null;
  /**
   * The page's "Report an error" paragraph (`.report-error`, holding `a[data-report-error]`, Story 3.7),
   * or null when it has none: its link names the Event page's own address.
   */
  readonly reportError: string | null;
  /** The page's `<title>` text. */
  readonly title: string;
}

/** The Event page's "Report an error" paragraph (src/components/ReportErrorLink.astro). */
export const REPORT_ERROR_SELECTOR = "p.report-error";

const parseHtml = (html: string): ParsedPage => new DOMParser().parseFromString(html, "text/html");

/**
 * The parts of a fetched Event page the sheet shows: its summary block (re-levelled), its Share block,
 * its "Report an error" paragraph and its title. Null when the page has no summary block or no title, or (with `id`) when the
 * block is another Event's.
 */
export function extractEventContent(html: string, id?: string, parse: (html: string) => ParsedPage = parseHtml): EventContent | null {
  let page: ParsedPage;
  try {
    page = parse(html);
  } catch {
    return null;
  }
  const summary = page.querySelector(id === undefined ? "[data-event-summary]" : `[data-event-summary][data-event-id="${id}"]`);
  const title = page.querySelector("title")?.textContent?.trim() ?? "";
  if (!summary || title === "") return null;
  return {
    summary: relevelHeadings(summary.outerHTML),
    share: page.querySelector("[data-share]")?.outerHTML ?? null,
    reportError: page.querySelector(REPORT_ERROR_SELECTOR)?.outerHTML ?? null,
    title,
  };
}

/**
 * Where focus goes when the sheet closes: the opener while `usable` (still connected and visible),
 * else the cluster button whose list holds the Event, else the chart plot (null when none exists).
 */
export function nextFocusTarget<T>(opener: T | null, usable: (el: T) => boolean, cluster: T | null, plot: T | null): T | null {
  if (opener !== null && usable(opener)) return opener;
  if (cluster !== null && usable(cluster)) return cluster;
  return plot;
}
