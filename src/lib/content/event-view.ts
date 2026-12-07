/**
 * Pure view helpers of the Event Summary (Story 2.6), shared by src/components/events/EventSummary.astro
 * and the standalone Event page (Story 2.10 reuses them): the order the sources are listed in, the
 * pair of the small chart, and the languages an Event is published in natively. No `astro:` import,
 * so they are unit-tested directly (tests/unit/event-view.test.ts).
 */
import { LOCALES, localeInfo, type Dir } from "../../i18n/locales.ts";
import { byCode } from "../currencies.ts";
import type { EventMeta, EventSource } from "./event-schemas.ts";
import type { ContentLang, TranslationItem } from "./translation.ts";

/** The listing order of source kinds: official first, then news, then data. */
export const SOURCE_KIND_ORDER: readonly EventSource["kind"][] = ["official", "news", "data"];

/** `sources` ordered official → news → data, keeping their file order within a kind. */
export function orderedSources(sources: readonly EventSource[]): EventSource[] {
  return SOURCE_KIND_ORDER.flatMap((kind) => sources.filter((s) => s.kind === kind));
}

/** The `lang`/`dir` attributes of a source's title and outlet (Story 7.9, D2). */
export interface SourceLangAttrs {
  readonly lang?: string;
  readonly dir?: Dir;
}

/** Right-to-left primary subtags outside the locale table (Persian, Hebrew, Urdu, Pashto, Sorani, Yiddish, Dhivehi). */
const RTL_SUBTAGS: ReadonlySet<string> = new Set(["fa", "he", "ur", "ps", "ckb", "yi", "dv"]);

/**
 * Writing direction of a language code: the locale table's, else its primary subtag's in the table,
 * else `rtl` for a known right-to-left primary subtag, else `ltr`.
 */
function dirOfCode(code: string): Dir {
  const primary = code.split("-")[0] ?? "";
  const info = localeInfo(code) ?? localeInfo(primary);
  if (info) return info.dir;
  return RTL_SUBTAGS.has(primary) ? "rtl" : "ltr";
}

/**
 * The attributes a source's title and outlet carry on a page in `pageLang` (Story 7.9, D2): none when
 * the source has no `lang` or it is the page's language; else its `lang`, plus its `dir` when that
 * direction differs from the page's (an unknown code reads as `ltr`). So an English or Turkish title
 * on an Arabic page is announced in its own language and laid out left to right.
 */
export function sourceLangAttrs(sourceLang: string | undefined, pageLang: string): SourceLangAttrs {
  if (sourceLang === undefined || sourceLang === pageLang) return {};
  const dir = dirOfCode(sourceLang);
  return dir === dirOfCode(pageLang) ? { lang: sourceLang } : { lang: sourceLang, dir };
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
