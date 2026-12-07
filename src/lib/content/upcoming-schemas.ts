/**
 * Schemas and the entry-id rule for Upcoming Event notes (Story 4.2): the "why it matters" texts in
 * `src/content/upcoming/{id}/meta.yaml` plus `src/content/upcoming/{id}/{lang}.md`, where `{id}` is
 * a calendar id from `data/calendar/events.json` (e.g. `tcmb-decision-2026-12-10`). Used by
 * src/content.config.ts (Astro) and by scripts/check-upcoming.ts (Node, type stripping), so every
 * import carries its `.ts` extension. Every schema is strict. A note never carries a date: the one
 * place a date lives is the calendar file, so a `date` key fails with a message saying so.
 */
import { z } from "astro/zod";
import { reviewedAgainstSchema } from "./schemas.ts";
import { EVENT_LANGS, KEBAB_ID, eventSourceSchema } from "./event-schemas.ts";

export const UPCOMING_LANGS: readonly string[] = EVENT_LANGS;

/** The message for a `date` key in a note's meta.yaml or frontmatter. */
export const NO_DATE_MESSAGE =
  "notes never carry a date: dates come only from data/calendar/events.json (remove the date key)";

/** Rejects any value with {@link NO_DATE_MESSAGE}; optional, so only a present `date` key fails. */
const noDate = z.never({ error: NO_DATE_MESSAGE }).optional();

/** `src/content/upcoming/{id}/meta.yaml`: the note's sources (official first, checked by the script). */
export const upcomingMetaSchema = z
  .object({
    sources: z.array(eventSourceSchema).min(1),
    date: noDate,
  })
  .strict()
  .superRefine((meta, ctx) => {
    const ids = new Set<string>();
    meta.sources.forEach((s, i) => {
      if (ids.has(s.id)) ctx.addIssue({ code: "custom", path: ["sources", i, "id"], message: `Duplicate source id "${s.id}"` });
      ids.add(s.id);
    });
  });
export type UpcomingMeta = z.infer<typeof upcomingMetaSchema>;

/** Frontmatter of `src/content/upcoming/{id}/{lang}.md`. The body is checked by the script. */
export const upcomingTextSchema = z
  .object({
    title: z.string().trim().min(1),
    factChecked: z.boolean(),
    languageReviewed: z.boolean(),
    date: noDate,
    /** The source a translation was reviewed against (Story 7.8, D2). */
    reviewedAgainst: reviewedAgainstSchema,
  })
  .strict();
export type UpcomingText = z.infer<typeof upcomingTextSchema>;

/** Throws unless `id` is a kebab-case calendar id. */
function assertUpcomingId(id: string, entry: string): void {
  if (!KEBAB_ID.test(id)) {
    throw new Error(`src/content/upcoming/${entry}: note id "${id}" is not a kebab-case calendar id (e.g. tcmb-decision-2026-12-10)`);
  }
}

/** `{id}/{lang}.md` → `{id}/{lang}`; throws (failing the build) for a bad id or a language the table lacks. */
export function upcomingTextId({ entry }: { entry: string }): string {
  const match = /^([^/]+)\/([^/]+)\.md$/.exec(entry);
  if (!match) throw new Error(`src/content/upcoming/${entry}: expected {id}/{lang}.md`);
  const [, id = "", lang = ""] = match;
  assertUpcomingId(id, entry);
  if (!UPCOMING_LANGS.includes(lang)) {
    throw new Error(
      `src/content/upcoming/${entry}: "${lang}" is not a content language; name the file one of ${UPCOMING_LANGS.join(", ")}`,
    );
  }
  return `${id}/${lang}`;
}

/** `{id}/meta.yaml` → `{id}`; throws for an id that is not kebab-case. */
export function upcomingMetaId({ entry }: { entry: string }): string {
  const id = entry.replace(/\/meta\.yaml$/, "");
  assertUpcomingId(id, entry);
  return id;
}
