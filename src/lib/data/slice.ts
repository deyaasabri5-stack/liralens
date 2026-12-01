/**
 * The inline data slice (Story 1.14): the only builder of the data a page inlines for its client
 * scripts. The Converter uses it now; the stale check (1.16) and Home (1.17) reuse it. It keeps only
 * the latest Rate per requested pair (no previous Rate, no history) and the meta for those pairs,
 * so it stays well under the 20 KB gzip inline-data budget.
 *
 * Input is the validated build data from `loadSiteData()`; the client reads the result with
 * `JSON.parse` and no schema library.
 */
import type { SiteData } from "./load";
import type { MetaFile, Rate } from "./schemas";

export interface InlineSlice {
  /** The latest Rate per `CODE/TRY` pair, for the requested codes that have one. */
  readonly latest: Record<string, Rate>;
  /** `meta.json` reduced to the same pairs (`generatedAt` kept); `null` when there is no meta. */
  readonly meta: MetaFile | null;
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
  if (data.meta === null) return { latest, meta: null };
  const metaPairs: MetaFile["pairs"] = {};
  for (const pair of pairs) {
    const entry = Object.hasOwn(data.meta.pairs, pair) ? data.meta.pairs[pair] : undefined;
    if (entry) metaPairs[pair] = entry;
  }
  return { latest, meta: { generatedAt: data.meta.generatedAt, pairs: metaPairs } };
}

/**
 * `slice` as the text of a `<script type="application/json">` element: JSON with every `<` escaped,
 * so no value can close the element early.
 */
export function sliceJson(slice: InlineSlice): string {
  return JSON.stringify(slice).replace(/</g, "\\u003c");
}
