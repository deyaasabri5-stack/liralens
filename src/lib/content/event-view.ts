/**
 * Pure view helpers of the Event Summary (Story 2.6), shared by src/components/events/EventSummary.astro
 * and the standalone Event page (Story 2.10 reuses them): the order the sources are listed in, the
 * pair of the small chart, and the languages an Event is published in natively. No `astro:` import,
 * so they are unit-tested directly (tests/unit/event-view.test.ts).
 */
import { LOCALES } from "../../i18n/locales.ts";
import { byCode } from "../currencies.ts";
import type { EventMeta, EventSource } from "./event-schemas.ts";
import type { ContentLang, TranslationItem } from "./translation.ts";

/** The listing order of source kinds: official first, then news, then data. */
export const SOURCE_KIND_ORDER: readonly EventSource["kind"][] = ["official", "news", "data"];

/** `sources` ordered official → news → data, keeping their file order within a kind. */
export function orderedSources(sources: readonly EventSource[]): EventSource[] {
  return SOURCE_KIND_ORDER.flatMap((kind) => sources.filter((s) => s.kind === kind));
}

export interface ChartPair {
  /** The registry currency code ("USD"). */
  readonly code: string;
  /** The pair ("USD/TRY"). */
  readonly pair: string;
}

/** The pair of an Event's small chart: USD/TRY for a lira-wide Event, else its first listed pair. */
export function chartPairOf(meta: Pick<EventMeta, "scope" | "pairs">): ChartPair {
  const pair = meta.scope === "lira-wide" ? "USD/TRY" : meta.pairs?.[0];
  const code = pair?.split("/")[0];
  if (pair === undefined || code === undefined || byCode(code) === undefined) {
    throw new Error(`chartPairOf: no chart pair for scope ${JSON.stringify(meta.scope)} and pairs ${JSON.stringify(meta.pairs)}`);
  }
  return { code, pair };
}

/** The languages an Event is published in natively (`publishable === true`), in locale-table order. */
export function nativeLanguages(item: TranslationItem): ContentLang[] {
  return LOCALES.map((l) => l.code).filter((lang) => Object.hasOwn(item, lang) && item[lang]?.publishable === true);
}
