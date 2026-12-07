/**
 * Home's "Coming up" card in the browser (Story 4.6, FR-36). Run once on load: re-picks the next
 * Upcoming Event from the page's `<script type="application/json" data-upcoming-slice>` (the What's
 * Ahead rows as `{id, type, date, title, titleLang?}`) with the browser clock (`todayIstanbul()`), so a
 * Home built days ago never shows a passed date. When the pick differs from the build-time card, it
 * rewrites the title (and its `lang`), the date, the source name, the href and the accessible name;
 * when nothing is left, it shows the empty-state text and links to What's Ahead without a fragment.
 * The strings it needs (label, empty text, per-type source names, page language, What's Ahead path)
 * are rendered on the card as `data-*` by HomeTeaser.astro. No timer, no focus moves, no live region.
 * Any throw leaves the build-time card.
 *
 * Imports only the pure pick (and through it the Istanbul clock) and the date formatter: never Plot,
 * never fetch.
 */
import { isolateFor } from "../i18n/bidi";
import { formatRateDate } from "../i18n/format";
import type { LocaleCode } from "../i18n/locales";
import { UPCOMING_EVENT_TYPES } from "./calendars";
import { pickNextUpcoming, upcomingRowId, type UpcomingKey } from "./upcoming-filter";

/** The selector of Home's upcoming slice element. */
export const UPCOMING_SLICE_SELECTOR = "script[data-upcoming-slice]";

/** One inlined row, as the browser reads it. */
interface SliceItem extends UpcomingKey {
  readonly title: string;
  readonly titleLang?: string;
}

/**
 * The card's one accessible name, starting with its visible label and containing all its visible
 * text in order (WCAG 2.5.3; axe label-content-name-mismatch): "{label}: {title}, {date} · {source}",
 * or "{label}: {text}" for the empty state (no caption).
 */
export function comingUpAccessibleName(
  label: string,
  title: string,
  caption?: { readonly date: string; readonly source: string; readonly lang: string },
): string {
  if (caption === undefined) return `${label}: ${title}`;
  // Story 7.6: in Arabic the date and source name are bidi-isolated (the page language is required).
  const iso = (s: string) => isolateFor(caption.lang, s);
  return `${label}: ${title}, ${iso(caption.date)} · ${iso(caption.source)}`;
}

/** The data attribute holding the source name of an Upcoming Event type on the card. */
export function sourceNameAttr(type: string): string {
  return `data-source-name-${type}`;
}

const isString = (v: unknown): v is string => typeof v === "string";

/** The slice's items that have the expected shape; `null` when the slice is missing or not a list. */
function readItems(doc: Document): SliceItem[] | null {
  const text = doc.querySelector(UPCOMING_SLICE_SELECTOR)?.textContent;
  if (text == null) return null;
  const parsed: unknown = JSON.parse(text);
  if (!Array.isArray(parsed)) return null;
  return parsed.filter(
    (v): v is SliceItem =>
      typeof v === "object" &&
      v !== null &&
      isString(v.id) &&
      (UPCOMING_EVENT_TYPES as readonly unknown[]).includes(v.type) &&
      isString(v.date) &&
      isString(v.title) &&
      (v.titleLang === undefined || isString(v.titleLang)),
  );
}

/** Updates Home's "Coming up" card in `doc`. `now` is injectable (tests fix the page clock). */
export function setUpHomeUpcoming(doc: Document, now: () => Date = () => new Date()): void {
  try {
    const card = doc.querySelector<HTMLAnchorElement>('a[data-teaser="upcoming"]');
    if (!card) return;
    const items = readItems(doc);
    if (items === null) return;
    const next = pickNextUpcoming(items, now());
    if ((next?.id ?? "") === (card.getAttribute("data-upcoming-id") ?? "")) return;

    const label = card.getAttribute("data-label");
    const emptyText = card.getAttribute("data-empty-text");
    const aheadHref = card.getAttribute("data-ahead-href");
    const title = card.querySelector<HTMLElement>(".home-teaser__title");
    if (label === null || emptyText === null || aheadHref === null || !title) return;
    const caption = card.querySelector<HTMLElement>(".home-teaser__caption");

    if (next === null) {
      title.textContent = emptyText;
      title.removeAttribute("lang");
      if (caption) caption.hidden = true;
      card.href = aheadHref;
      card.setAttribute("aria-label", comingUpAccessibleName(label, emptyText));
      card.setAttribute("data-upcoming-id", "");
      return;
    }

    // Everything is computed before the first write, so a throw leaves the build-time card whole.
    const lang = card.getAttribute("data-lang") as LocaleCode | null;
    const sourceName = card.getAttribute(sourceNameAttr(next.type));
    const time = caption?.querySelector<HTMLTimeElement>("time");
    const dateBdi = time?.querySelector("bdi");
    const sourceEl = caption?.querySelector<HTMLElement>("[data-teaser-source]");
    if (lang === null || sourceName === null || !caption || !time || !dateBdi || !sourceEl) return;
    const dateText = formatRateDate(next.date, lang);

    title.textContent = next.title;
    if (next.titleLang !== undefined && next.titleLang !== lang) title.setAttribute("lang", next.titleLang);
    else title.removeAttribute("lang");
    time.dateTime = next.date;
    dateBdi.textContent = dateText;
    sourceEl.textContent = sourceName;
    caption.hidden = false;
    card.href = `${aheadHref}#${upcomingRowId(next.id)}`;
    card.setAttribute("aria-label", comingUpAccessibleName(label, next.title, { date: dateText, source: sourceName, lang }));
    card.setAttribute("data-upcoming-id", next.id);
  } catch {
    // Keep the build-time card.
  }
}
