/**
 * Schemas and the entry-id rule for Learn Articles (Story 6.1): `src/content/learn/{id}/meta.yaml`
 * plus `src/content/learn/{id}/{lang}.md`. Modelled on event-schemas.ts and reusing its source
 * shape. Used by src/content.config.ts (Astro) and by scripts/check-learn.ts (Node, type stripping),
 * so every import carries its `.ts` extension. Every schema is strict: an unknown key fails.
 */
import { z } from "astro/zod";
import { reviewedAgainstSchema } from "./schemas.ts";
import { LOCALES } from "../../i18n/locales.ts";
import { byCode, isStreetRestricted } from "../currencies.ts";
import { SeriesId } from "../data/schemas.ts";
import { correctionMetaSchema, correctionTextSchema } from "./corrections.ts";
import { EventDate, KEBAB_ID, eventSourceSchema } from "./event-schemas.ts";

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

/**
 * One declared street-rate premium (Story 6.8): how far a currency's street rate stood above its
 * official rate, in percent, on `date`, as reported by the `news` source `sourceId`, last checked on
 * `checkedOn`. Never for a currency the registry marks `streetFigures: "never"` (SYP, IRR).
 */
export const streetPremiumSchema = z
  .object({
    currency: z
      .string()
      .refine((c) => byCode(c)?.code === c, { message: "Expected an upper-case currency code from src/lib/currencies.ts" })
      .superRefine((c, ctx) => {
        if (byCode(c)?.kind === "base") {
          ctx.addIssue({ code: "custom", message: `${c}: the base currency has no street premium against itself` });
        }
        if (isStreetRestricted(c)) {
          ctx.addIssue({
            code: "custom",
            message: `${c}: Lira Lens never shows a street figure for this currency (streetFigures: "never" in src/lib/currencies.ts)`,
          });
        }
      }),
    /** The premium over the official rate, in percent (12.5 = 12.5 %), at least 0.1; finite (zod 4 numbers reject Infinity). */
    premium: z.number().min(0.1, "Expected a premium of at least 0.1 percent (it is shown with 1 decimal)"),
    date: EventDate,
    sourceId: z.string().regex(KEBAB_ID, "Expected a kebab-case source id"),
    /** When the premium was last checked against its source; never before the source's `accessed`. */
    checkedOn: EventDate,
  })
  .strict();
export type StreetPremium = z.infer<typeof streetPremiumSchema>;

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
    /** Declared street-rate premiums (Story 6.8), rendered after the body; none for SYP or IRR. */
    streetPremiums: z.array(streetPremiumSchema).optional(),
  })
  .strict()
  .superRefine((meta, ctx) => {
    const ids = new Set<string>();
    meta.sources.forEach((s, i) => {
      if (ids.has(s.id)) ctx.addIssue({ code: "custom", path: ["sources", i, "id"], message: `Duplicate source id "${s.id}"` });
      ids.add(s.id);
    });
    // A street premium is shown only behind the legal gate (Story 6.8).
    if ((meta.streetPremiums?.length ?? 0) > 0 && meta.requiresLegal !== true) {
      ctx.addIssue({
        code: "custom",
        path: ["streetPremiums"],
        message: "an Article with streetPremiums must set requiresLegal: true (street figures publish only after a legal review)",
      });
    }
    meta.streetPremiums?.forEach((p, i) => {
      const name = `street premium ${p.currency} ${p.date}`;
      if (p.date > p.checkedOn) {
        ctx.addIssue({
          code: "custom",
          path: ["streetPremiums", i, "date"],
          message: `${name}: date ${p.date} is after checkedOn ${p.checkedOn}`,
        });
      }
      const source = meta.sources.find((s) => s.id === p.sourceId);
      if (source === undefined) {
        ctx.addIssue({ code: "custom", path: ["streetPremiums", i, "sourceId"], message: `${name}: "${p.sourceId}" is not a listed source id` });
      } else if (source.kind !== "news") {
        ctx.addIssue({
          code: "custom",
          path: ["streetPremiums", i, "sourceId"],
          message: `${name}: source "${p.sourceId}" has kind "${source.kind}"; a street premium needs a news source`,
        });
      } else if (p.checkedOn < source.accessed) {
        ctx.addIssue({
          code: "custom",
          path: ["streetPremiums", i, "checkedOn"],
          message: `${name}: checkedOn ${p.checkedOn} is older than source "${p.sourceId}" accessed ${source.accessed}`,
        });
      }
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
    /**
     * The file's own legal gate (Story 7.11, D3, as fixed texts and trust pages, Story 7.7): an
     * `ar`/`ru` file of an Article whose meta.yaml has `requiresLegal: true` must declare
     * `requiresLegal: true` itself, so a lawyer's review of TR/EN never publishes it.
     */
    requiresLegal: z.boolean().default(false),
    /** Set only by a human after a lawyer reviewed this file; never by an agent. */
    legalReviewed: z.boolean().default(false),
    /** What each correction in meta.yaml changed, in this language: `[{id, note}]`. */
    corrections: correctionTextSchema,
    /** The source a translation was reviewed against (Story 7.8, D2). */
    reviewedAgainst: reviewedAgainstSchema,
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
