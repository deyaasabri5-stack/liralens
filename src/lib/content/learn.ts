/**
 * Learn Articles (Story 6.1), the Astro side: loads the `learn` and `learnMeta` collections, applies
 * the review gate (factChecked && languageReviewed, and the legal review for an Article with
 * `requiresLegal: true`) and the translation fallback. Mirrors events.ts: an Article with no
 * publishable language is absent from every list here. The join is pure (`buildLearnItems`).
 */
import { getCollection } from "astro:content";
import { LOCALES } from "../../i18n/locales";
import type { Locale } from "../../../site.config";
import { todayIstanbul } from "../analytics/freshness";
import { buildNow } from "../data/load";
import type { LearnPageHrefs } from "../learn-citations";
import { outlookPagesBuilt } from "../outlook-links";
import { aheadPath, currencyPath, eventPath, eventsPath, outlookPath, sourcesPath } from "../routes";
import { getPublishedEvents } from "./events";
import { correctionErrors, sortedCorrections, type Correction } from "./corrections";
import { assertOwnLegalFlag, isPublishable } from "./gate";
import { legalRequirementError } from "./learn-checks";
import type { LearnMeta, LearnText } from "./learn-schemas";
import { getPage } from "./pages";
import { getAheadPage } from "./upcoming-load";
import { hasPublishableBase, resolveTranslation, type ContentLang, type ResolvedTranslation, type TranslationItem } from "./translation";

/** One language of an Article. */
export interface LearnTextPayload {
  readonly lang: ContentLang;
  readonly title: string;
  readonly description: string;
  /** The Markdown body rendered to HTML at build time, citations not yet rewritten (learn-citations.ts). */
  readonly html: string;
  /** This language's dated corrections, newest first; `[]` when there are none. */
  readonly corrections: readonly Correction[];
}

export interface LearnItem {
  readonly id: string;
  readonly meta: LearnMeta;
  readonly item: TranslationItem<LearnTextPayload>;
}

/** An Article resolved for one requested language. `resolved.fallback` drives the Translation notice. */
export interface ResolvedLearn {
  readonly id: string;
  readonly meta: LearnMeta;
  readonly resolved: ResolvedTranslation<LearnTextPayload>;
}

export interface RawLearnMeta {
  readonly id: string;
  readonly data: LearnMeta;
}

export interface RawLearnText {
  /** `{id}/{lang}`. */
  readonly id: string;
  readonly data: LearnText;
  readonly body?: string;
  readonly rendered?: { readonly html: string };
}

const isContentLang = (code: string): code is ContentLang => LOCALES.some((l) => l.code === code);

/**
 * Joins texts to their meta, gating each language (`isPublishable` with the meta's legal flags and the
 * file's own, Story 7.11 D3). Throws, naming the id, for an Article breaking the legal gate's id rule
 * (Story 6.8), an ar/ru file of a legal Article without its own `requiresLegal: true` (Story 7.11,
 * D3), a text with no meta.yaml, an empty or unrendered body, and any
 * correction problem, so the build fails. `today` is the Istanbul date of the build's clock.
 */
export function buildLearnItems(
  metas: readonly RawLearnMeta[],
  texts: readonly RawLearnText[],
  today: string = todayIstanbul(buildNow()),
): LearnItem[] {
  const items = new Map<string, { id: string; meta: LearnMeta; item: Record<string, unknown> }>();
  for (const m of metas) {
    // The legal gate's id rule (Story 6.8): also enforced here, so `astro build` alone fails.
    const legal = legalRequirementError(m.id, m.data);
    if (legal !== null) throw new Error(`src/content/learn/${m.id}/meta.yaml: ${legal}`);
    items.set(m.id, { id: m.id, meta: m.data, item: {} });
  }
  for (const text of texts) {
    const [id = "", lang = ""] = text.id.split("/");
    const owner = items.get(id);
    if (!owner) throw new Error(`Learn text "${text.id}" has no src/content/learn/${id}/meta.yaml`);
    if (!isContentLang(lang)) throw new Error(`Learn text "${text.id}": "${lang}" is not a content language`);
    if (text.body !== undefined && text.body.trim() === "") throw new Error(`Learn text "${text.id}" has an empty body`);
    const html = text.rendered?.html;
    if (html === undefined) throw new Error(`Learn text "${text.id}" has no rendered body`);
    // Story 7.11 (D3): an ar/ru file of a legal Article declares its own requiresLegal, and its own
    // legalReviewed gates it too (a lawyer's review of TR/EN never publishes a translation).
    assertOwnLegalFlag(`src/content/learn/${id}/${lang}.md`, lang, text.data, owner.meta);
    const publishable = isPublishable(text.data, owner.meta);
    const meta = owner.meta.corrections;
    const notes = text.data.corrections;
    const problems = correctionErrors({ meta, text: notes, publishable, today });
    if (problems.length > 0) throw new Error(`Learn text "${text.id}": ${problems.join("; ")}`);
    const corrections = sortedCorrections(meta, notes);
    owner.item[lang] = {
      publishable,
      lang,
      title: text.data.title,
      description: text.data.description,
      html,
      corrections,
    };
  }
  return [...items.values()] as LearnItem[];
}

/** True when `item` may be shown: its English or Turkish passed review (Story 7.4). */
const hasPublishedLanguage = (item: TranslationItem): boolean => hasPublishableBase(item);

/** Only the Articles with a publishable English or Turkish text, by `order` then id. */
export function publishedLearn(items: readonly LearnItem[]): LearnItem[] {
  return items
    .filter((a) => hasPublishedLanguage(a.item))
    .sort((a, b) => (a.meta.order === b.meta.order ? (a.id < b.id ? -1 : 1) : a.meta.order - b.meta.order));
}

/** Every published Article. Not cached: the dev server must see edited files. */
export async function loadLearn(): Promise<LearnItem[]> {
  const [texts, metas] = await Promise.all([getCollection("learn"), getCollection("learnMeta")]);
  return publishedLearn(buildLearnItems(metas, texts));
}

/** `a` for `lang` through the fallback, or `null` when nothing along `lang`'s chain is publishable. */
function resolveLearn(a: LearnItem, lang: ContentLang): ResolvedLearn | null {
  const resolved = resolveTranslation(a.item, lang);
  return resolved === null ? null : { id: a.id, meta: a.meta, resolved };
}

/** Every published Article that resolves for `lang`, in `order`. */
export async function getPublishedLearn(lang: ContentLang): Promise<ResolvedLearn[]> {
  return (await loadLearn()).flatMap((a) => resolveLearn(a, lang) ?? []);
}

/**
 * True when the Learn index for `lang` lists at least one Article (Story 6.2): the gate of the
 * nav's Learn item and Home's Learn link, so neither advertises an empty index.
 */
export async function learnIndexHasArticles(lang: ContentLang): Promise<boolean> {
  return (await getPublishedLearn(lang)).length > 0;
}

/**
 * Where each `[text](#page-{key})` of a Learn Article body points on `lang`'s pages (Story 6.3), from
 * routes.ts only, or `null` while the target page is not built (the link then renders as plain text):
 * `outlook-usd-try` is the USD/TRY Outlook (always USD, whatever the Home pair) while
 * `outlookPagesBuilt(lang)`, `sources` is Sources & Method while `getPage("sources", lang)` resolves,
 * `events-tcmb-decision` is the Events list filtered to TCMB decisions while at least one published
 * Event in `lang` has type `tcmb-decision` (so the link never opens an empty list; Story 6.6),
 * `ahead` is What's Ahead while `getAheadPage(lang)` is not `null` (Story 6.6), `currency-usd` is the
 * USD/TRY Currency page (always built; Story 6.7), and `events[id]` (key `event-{id}`) is that Event
 * Summary for every Event that resolves for `lang` (published in `lang` or its fallback, as
 * `getEvent(id, lang) !== null`; Story 6.7). `lang` is the
 * requested page's language, also when the Article text is shown through the fallback.
 */
export async function learnPageHrefs(lang: Locale): Promise<LearnPageHrefs> {
  const [outlook, sources, ahead, events] = await Promise.all([
    outlookPagesBuilt(lang),
    getPage("sources", lang),
    getAheadPage(lang),
    getPublishedEvents(lang),
  ]);
  const tcmbDecisions = events.some((e) => e.meta.type === "tcmb-decision");
  return {
    "outlook-usd-try": outlook ? outlookPath(lang, "USD") : null,
    sources: sources === null ? null : sourcesPath(lang),
    "events-tcmb-decision": tcmbDecisions ? eventsPath(lang, { type: "tcmb-decision" }) : null,
    ahead: ahead === null ? null : aheadPath(lang),
    "currency-usd": currencyPath(lang, "USD"),
    events: Object.fromEntries(events.map((e) => [e.id, eventPath(lang, e.id)])),
  };
}
