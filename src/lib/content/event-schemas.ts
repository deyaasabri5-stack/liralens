/**
 * Schemas and the entry-id rule for Events (Story 2.4): `src/content/events/{id}/meta.yaml` plus
 * `src/content/events/{id}/{lang}.md`. Used by src/content.config.ts (Astro) and by
 * scripts/check-events.ts (Node, type stripping), so every import carries its `.ts` extension.
 * Every schema is strict: an unknown key (an excerpt, an image, a quote) fails.
 */
import { z } from "astro/zod";
import { reviewedAgainstSchema } from "./schemas.ts";
import { LOCALES } from "../../i18n/locales.ts";
import { byCode } from "../currencies.ts";
import { IsoDate } from "../data/schemas.ts";
import { correctionMetaSchema, correctionTextSchema } from "./corrections.ts";
import { EVENT_TYPES } from "./event-types.ts";

export const EVENT_LANGS: readonly string[] = LOCALES.map((l) => l.code);

/** A kebab-case English Event id, e.g. `2018-08-currency-crisis`. Source ids use the same shape. */
export const KEBAB_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export { EVENT_TYPES };
export const EVENT_SCOPES = ["lira-wide", "pairs"] as const;
export const SOURCE_KINDS = ["official", "news", "data"] as const;
/** A BCP 47 language tag: a 2-3 letter primary subtag, then optional subtags (Story 7.9, D2). */
export const SOURCE_LANG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

const DATE_HINT = "Expected a quoted calendar date as \"YYYY-MM-DD\"";
/** An ISO date string. Quote it in YAML: an unquoted date is parsed as a timestamp and fails here. */
export const EventDate = z.string({ error: DATE_HINT }).pipe(IsoDate);

/** `CODE/TRY` where CODE is an upper-case registry code other than TRY. */
export const EventPair = z.string().refine(
  (p) => {
    const m = /^([A-Z]{3})\/TRY$/.exec(p);
    const code = m?.[1];
    return code !== undefined && code !== "TRY" && byCode(code)?.code === code;
  },
  { message: "Expected CODE/TRY with a currency code from src/lib/currencies.ts (not TRY)" },
);

const isHttpsUrl = (s: string): boolean => {
  try {
    return new URL(s).protocol === "https:";
  } catch {
    return false;
  }
};

export const eventSourceSchema = z
  .object({
    id: z.string().regex(KEBAB_ID, "Expected a kebab-case source id"),
    kind: z.enum(SOURCE_KINDS),
    title: z.string().trim().min(1),
    outlet: z.string().trim().min(1).optional(),
    /**
     * The language of `title` (and `outlet`), a BCP 47 code such as `en` or `tr` (Story 7.9, D2). A
     * page in another language marks the source's title and outlet with it, so screen readers read
     * them in the right language. Optional in the schema; every real Event and Upcoming source has it.
     */
    lang: z.string().regex(SOURCE_LANG, "Expected a BCP 47 language code such as en or tr").optional(),
    url: z.string().refine(isHttpsUrl, { message: "Expected an https:// URL" }),
    accessed: EventDate,
  })
  .strict();
export type EventSource = z.infer<typeof eventSourceSchema>;

/** `src/content/events/{id}/meta.yaml`. */
export const eventMetaSchema = z
  .object({
    type: z.enum(EVENT_TYPES),
    scope: z.enum(EVENT_SCOPES),
    pairs: z.array(EventPair).optional(),
    date: EventDate,
    /** Istanbul wall-clock time of the Event, `HH:MM`; quote it in YAML. */
    time: z
      .string()
      .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Expected a quoted Istanbul time as \"HH:MM\"")
      .optional(),
    rateDate: EventDate,
    causeUnclear: z.boolean(),
    sources: z.array(eventSourceSchema).min(1),
    /** Dated corrections (Story 3.8): `[{id, date}]`, the notes live in each `{lang}.md`. */
    corrections: correctionMetaSchema,
  })
  .strict()
  .superRefine((meta, ctx) => {
    if (meta.scope === "pairs" && (meta.pairs === undefined || meta.pairs.length === 0)) {
      ctx.addIssue({ code: "custom", path: ["pairs"], message: 'scope "pairs" needs a non-empty pairs list' });
    }
    if (meta.scope !== "pairs" && meta.pairs !== undefined) {
      ctx.addIssue({ code: "custom", path: ["pairs"], message: 'pairs is allowed only with scope "pairs"' });
    }
    const pairs = new Set<string>();
    meta.pairs?.forEach((p, i) => {
      if (pairs.has(p)) ctx.addIssue({ code: "custom", path: ["pairs", i], message: `Duplicate pair ${p}` });
      pairs.add(p);
    });
    const ids = new Set<string>();
    meta.sources.forEach((s, i) => {
      if (ids.has(s.id)) ctx.addIssue({ code: "custom", path: ["sources", i, "id"], message: `Duplicate source id "${s.id}"` });
      ids.add(s.id);
    });
  });
export type EventMeta = z.infer<typeof eventMetaSchema>;

/** Frontmatter of `src/content/events/{id}/{lang}.md`. The body (checked by the script) must not be empty. */
export const eventTextSchema = z
  .object({
    title: z.string().trim().min(1),
    factChecked: z.boolean(),
    languageReviewed: z.boolean(),
    /** What each correction in meta.yaml changed, in this language (Story 3.8): `[{id, note}]`. */
    corrections: correctionTextSchema,
    /** The source a translation was reviewed against (Story 7.8, D2). */
    reviewedAgainst: reviewedAgainstSchema,
  })
  .strict();
export type EventText = z.infer<typeof eventTextSchema>;

/** Throws unless `id` is a kebab-case Event id. */
function assertEventId(id: string, entry: string): void {
  if (!KEBAB_ID.test(id)) {
    throw new Error(`src/content/events/${entry}: Event id "${id}" is not kebab-case (e.g. 2018-08-currency-crisis)`);
  }
}

/** `{id}/{lang}.md` → `{id}/{lang}`; throws (failing the build) for a bad id or a language the table lacks. */
export function eventTextId({ entry }: { entry: string }): string {
  const match = /^([^/]+)\/([^/]+)\.md$/.exec(entry);
  if (!match) throw new Error(`src/content/events/${entry}: expected {id}/{lang}.md`);
  const [, id = "", lang = ""] = match;
  assertEventId(id, entry);
  if (!EVENT_LANGS.includes(lang)) {
    throw new Error(
      `src/content/events/${entry}: "${lang}" is not a content language; name the file one of ${EVENT_LANGS.join(", ")}`,
    );
  }
  return `${id}/${lang}`;
}

/** `{id}/meta.yaml` → `{id}`; throws for an id that is not kebab-case. */
export function eventMetaId({ entry }: { entry: string }): string {
  const id = entry.replace(/\/meta\.yaml$/, "");
  assertEventId(id, entry);
  return id;
}
