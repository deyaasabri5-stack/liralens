/**
 * The inline data slice (Story 1.14): the only builder of the data a page inlines for its client
 * scripts. The Converter and the Stale banner (1.16) read it, and Home (1.17) reuses it. It keeps only
 * the latest Rate per requested pair (no previous Rate, no history), the meta for those pairs and
 * both holiday calendars, so it stays well under the 20 KB gzip inline-data budget.
 *
 * A page inlines one copy, in one `<script type="application/json" data-inline-slice>` element
 * (src/components/InlineSlice.astro); every client script reads that copy with `readPageSlice()`.
 *
 * Input is the validated build data from `loadSiteData()`; the client reads the result with
 * `JSON.parse` and no schema library.
 */
import type { Calendars } from "../analytics/freshness";
import type { SiteData } from "./load";
import type { MetaFile, Rate } from "./schemas";

export interface InlineSlice {
  /** The latest Rate per `CODE/TRY` pair, for the requested codes that have one. */
  readonly latest: Record<string, Rate>;
  /** `meta.json` reduced to the same pairs (`generatedAt` kept); `null` when there is no meta. */
  readonly meta: MetaFile | null;
  /** Both holiday calendars for the browser's freshness re-judge; `null` when either is missing. */
  readonly calendars: Calendars | null;
}

/**
 * The slice of `data` for `codes` (registry codes; a code with no `CODE/TRY` pair, such as TRY,
 * adds nothing). Pairs come out in the order of `codes`.
 */
export function inlineSlice(data: SiteData, codes: Iterable<string>): InlineSlice {
  const pairs = [...new Set([...codes].map((c) => `${c}/TRY`))];
  const latest: Record<string, Rate> = {};
  for (const pair of pairs) {
    const entry = Object.hasOwn(data.latest, pair) ? data.latest[pair] : undefined;
    if (entry) latest[pair] = entry.latest;
  }
  const calendars = data.calendars;
  if (data.meta === null) return { latest, meta: null, calendars };
  const metaPairs: MetaFile["pairs"] = {};
  for (const pair of pairs) {
    const entry = Object.hasOwn(data.meta.pairs, pair) ? data.meta.pairs[pair] : undefined;
    if (entry) metaPairs[pair] = entry;
  }
  return { latest, meta: { generatedAt: data.meta.generatedAt, pairs: metaPairs }, calendars };
}

/**
 * `slice` as the text of a `<script type="application/json">` element: JSON with every `<` escaped,
 * so no value can close the element early.
 */
export function sliceJson(slice: InlineSlice): string {
  return inlineJson(slice);
}

/**
 * Any JSON value as the text of a `<script type="application/json">` element, with every `<`
 * escaped (the `sliceJson` rule; Story 4.6 reuses it for Home's upcoming slice).
 */
export function inlineJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

/** The selector of the page's one inline slice element. */
export const PAGE_SLICE_SELECTOR = "script[data-inline-slice]";

/**
 * In the browser: the page's inline slice, parsed without a schema library. Whatever is missing
 * or malformed comes back empty (`{}` / `null`), so a client script never throws on it.
 */
export function readPageSlice(doc: Document = document): InlineSlice {
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(doc.querySelector(PAGE_SLICE_SELECTOR)?.textContent ?? "");
  } catch {
    parsed = null;
  }
  const obj = (parsed && typeof parsed === "object" ? parsed : {}) as Partial<Record<keyof InlineSlice, unknown>>;
  const isObject = (v: unknown): v is object => v !== null && typeof v === "object" && !Array.isArray(v);
  return {
    latest: isObject(obj.latest) ? (obj.latest as InlineSlice["latest"]) : {},
    meta: isObject(obj.meta) && isObject((obj.meta as { pairs?: unknown }).pairs) ? (obj.meta as MetaFile) : null,
    calendars: isObject(obj.calendars) ? (obj.calendars as Calendars) : null,
  };
}
