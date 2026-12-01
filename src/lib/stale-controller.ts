/**
 * The Stale banner's browser re-judge (Story 1.16, AD-10). On load it judges the displayed pairs
 * with the page's inline slice (meta + both holiday calendars) and the current time, using the
 * same `staleBannerDate()` as the build, then shows, updates or hides the banner. On Home
 * (`data-follow="converter"`) the displayed pairs are the Converter's current pair plus any fixed
 * pairs (`data-fixed-pairs`: Home's USD/TRY Rate header, Story 1.17): judged once the Converter is
 * ready (`data-ready`, after it restored the remembered pair) and re-judged on every
 * `ll:converter-pair` event. A page restored from the back/forward cache is judged again.
 * If the judge cannot run (no meta, no calendars) or throws (e.g. a year
 * with no calendar entry), the build-time state stays.
 *
 * Imports only the finance core and the page-slice reader (DOM only): never Plot, never fetch.
 */
import { staleBannerDate } from "./analytics/freshness";
import { readPageSlice } from "./data/slice";

/** The event the Converter dispatches (bubbling, on its root) after its pair changes. */
export const CONVERTER_PAIR_EVENT = "ll:converter-pair";

/** The `CODE/TRY` pairs the Converter at `converter` shows now (its non-TRY sides). */
export function converterPairs(converter: HTMLElement): string[] {
  const codes = [converter.dataset.from ?? "", converter.dataset.to ?? ""];
  return [...new Set(codes.filter((c) => c !== "" && c !== "TRY").map((c) => `${c}/TRY`))];
}

function readTexts(root: HTMLElement): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(root.dataset.texts ?? "");
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** Sets up every Stale banner in `doc`. `now` is read on each judge (tests fix the page clock). */
export function setUpStaleBanners(doc: Document, now: () => Date = () => new Date()): void {
  for (const root of doc.querySelectorAll<HTMLElement>("[data-stale-banner]")) setUp(doc, root, now);
}

function setUp(doc: Document, root: HTMLElement, now: () => Date): void {
  const slice = readPageSlice(doc);
  const texts = readTexts(root);
  const template = root.querySelector<HTMLTemplateElement>("template[data-stale-template]");
  const follow = root.dataset.follow === "converter";
  const converter = follow ? doc.querySelector<HTMLElement>("[data-converter]") : null;

  const listed = (value: string | undefined): string[] => (value ?? "").split(" ").filter((p) => p !== "");
  const fixedPairs = listed(root.dataset.fixedPairs);
  const displayedPairs = (): string[] =>
    [...new Set([...fixedPairs, ...(converter ? converterPairs(converter) : listed(root.dataset.pairs))])];

  function render(date: string | null): void {
    const banner = root.querySelector<HTMLElement>(":scope > .stale-banner");
    if (date === null) {
      banner?.remove();
      return;
    }
    const text = Object.hasOwn(texts, date) ? texts[date] : undefined;
    if (text === undefined) return; // No text for that date: keep what the page shows.
    if (banner) {
      if (banner.dataset.staleDate !== date) {
        banner.dataset.staleDate = date;
        const span = banner.querySelector<HTMLElement>("[data-stale-text]");
        if (span) span.textContent = text;
      }
      return;
    }
    const node = template?.content.firstElementChild?.cloneNode(true);
    if (!(node instanceof HTMLElement)) return;
    node.dataset.staleDate = date;
    const span = node.querySelector<HTMLElement>("[data-stale-text]");
    if (span) span.textContent = text;
    root.append(node);
  }

  function judge(): void {
    const { meta, calendars } = slice;
    if (meta === null || calendars === null) return;
    const metaPairs = meta.pairs;
    let date: string | null;
    try {
      const metas = displayedPairs().map((p) => (Object.hasOwn(metaPairs, p) ? metaPairs[p] : undefined));
      date = staleBannerDate(metas, calendars, now());
    } catch {
      return; // Keep the build-time state.
    }
    render(date);
  }

  if (follow) {
    // Judge the Converter's pair only once it has restored the remembered pair (data-ready);
    // until then wait for its pair event, so no warning is ever given for a pair never shown.
    doc.addEventListener(CONVERTER_PAIR_EVENT, judge);
    if (!converter || converter.dataset.ready === "true") judge();
  } else {
    judge();
  }
  // A page restored from the back/forward cache days later is judged again.
  doc.defaultView?.addEventListener("pageshow", (e) => {
    if (e.persisted) judge();
  });
}
