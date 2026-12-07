/**
 * Schemas and the entry-id rule for Learn Articles (Story 6.1): `src/content/learn/{id}/meta.yaml`
 * plus `src/content/learn/{id}/{lang}.md`. Modelled on event-schemas.ts and reusing its source
 * shape. Used by src/content.config.ts (Astro) and by scripts/check-learn.ts (Node, type stripping),
 * so every import carries its `.ts` extension. Every schema is strict: an unknown key fails.
 */
import { z } from "astro/zod";
import { LOCALES } from "../../i18n/locales.ts";
import { SeriesId } from "../data/schemas.ts";
import { correctionMetaSchema, correctionTextSchema } from "./corrections.ts";
import { KEBAB_ID, eventSourceSchema } from "./event-schemas.ts";

export const LEARN_LANGS: readonly string[] = LOCALES.map((l) => l.code);
export { KEBAB_ID };

/** The ranges a Learn chart may open on (rendered from Story 6.5; validated only here). */
export const LEARN_CHART_RANGES = ["1m", "1y", "5y", "all"] as const;

/** One source of an Article: the Event source shape (`{id, kind, title, outlet?, url, accessed}`). */
export const learnSourceSchema = eventSourceSchema;
export type LearnSource = z.infer<typeof learnSourceSchema>;

export const learnChartSchema = z
  .object({
    series: SeriesId,
    range: z.enum(LEARN_CHART_RANGES),
  })
  .strict();
export type LearnChart = z.infer<typeof learnChartSchema>;

/** `src/content/learn/{id}/meta.yaml`. */
export const learnMetaSchema = z
  .object({
    /** The Article's place in the Learn index (Story 6.2), from 1. */
    order: z.number().int().min(1),
    sources: z.array(learnSourceSchema).min(1, "An Article needs at least one source"),
    /** Charts the layout renders from Story 6.5 on; validated only in Story 6.1. */
    charts: z.array(learnChartSchema).optional(),
    /** True for an Article that publishes nothing until `legalReviewed` is true (Story 6.8). */
    requiresLegal: z.boolean().default(false),
    /** Set only by a human after the legal check; never by an agent. */
    legalReviewed: z.boolean().default(false),
    /** Dated corrections (Story 3.8 format): `[{id, date}]`, the notes live in each `{lang}.md`. */
    corrections: correctionMetaSchema,
  })
  .strict()
  .superRefine((meta, ctx) => {
    const ids = new Set<string>();
    meta.sources.forEach((s, i) => {
      if (ids.has(s.id)) ctx.addIssue({ code: "custom", path: ["sources", i, "id"], message: `Duplicate source id "${s.id}"` });
      ids.add(s.id);
    });
  });
export type LearnMeta = z.infer<typeof learnMetaSchema>;

/** Frontmatter of `src/content/learn/{id}/{lang}.md`. */
export const learnTextSchema = z
  .object({
    title: z.string().trim().min(1),
    description: z.string().trim().min(1),
    factChecked: z.boolean(),
    languageReviewed: z.boolean(),
    /** What each correction in meta.yaml changed, in this language: `[{id, note}]`. */
    corrections: correctionTextSchema,
  })
  .strict();
export type LearnText = z.infer<typeof learnTextSchema>;

/** Throws unless `id` is a kebab-case Article id. */
function assertLearnId(id: string, entry: string): void {
  if (!KEBAB_ID.test(id)) {
    throw new Error(`src/content/learn/${entry}: Article id "${id}" is not kebab-case (e.g. what-moves-a-currency)`);
  }
}

/** `{id}/{lang}.md` → `{id}/{lang}`; throws (failing the build) for a bad id or a language the table lacks. */
export function learnTextId({ entry }: { entry: string }): string {
  const match = /^([^/]+)\/([^/]+)\.md$/.exec(entry);
  if (!match) throw new Error(`src/content/learn/${entry}: expected {id}/{lang}.md`);
  const [, id = "", lang = ""] = match;
  assertLearnId(id, entry);
  if (!LEARN_LANGS.includes(lang)) {
    throw new Error(
      `src/content/learn/${entry}: "${lang}" is not a content language; name the file one of ${LEARN_LANGS.join(", ")}`,
    );
  }
  return `${id}/${lang}`;
}

/** `{id}/meta.yaml` → `{id}`; throws for an id that is not kebab-case. */
export function learnMetaId({ entry }: { entry: string }): string {
  const id = entry.replace(/\/meta\.yaml$/, "");
  assertLearnId(id, entry);
  return id;
}
