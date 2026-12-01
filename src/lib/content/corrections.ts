/**
 * Dated corrections (Story 3.8, FR-40, FR-11), shared by Events and (Story 6.1) Learn Articles.
 * The item's `meta.yaml` lists each correction's `{id, date}`; each `{lang}.md` frontmatter gives
 * the `{id, note}` that says what changed, in that language. `correctionErrors` is the cross-file
 * check (the build fails on any result); `sortedCorrections` joins the two lists, newest first.
 * Used by scripts/check-events.ts (Node, type stripping), so every import carries its `.ts` extension.
 */
import { z } from "astro/zod";
import { IsoDate } from "../data/schemas.ts";

/** Same shape as an Event id (src/lib/content/event-schemas.ts `KEBAB_ID`; repeated to avoid a cycle). */
const CORRECTION_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const CorrectionId = z.string().regex(CORRECTION_ID, "Expected a kebab-case correction id");
const DATE_HINT = 'Expected a quoted calendar date as "YYYY-MM-DD"';
const CorrectionDate = z.string({ error: DATE_HINT }).pipe(IsoDate);

/** Adds an issue for every repeated `id` in `list`. */
function uniqueIds(list: readonly { id: string }[], ctx: z.RefinementCtx): void {
  const seen = new Set<string>();
  list.forEach((c, i) => {
    if (seen.has(c.id)) ctx.addIssue({ code: "custom", path: [i, "id"], message: `Duplicate correction id "${c.id}"` });
    seen.add(c.id);
  });
}

/** `corrections` in an item's `meta.yaml`: when each correction was made. Defaults to `[]`. */
export const correctionMetaSchema = z
  .array(z.object({ id: CorrectionId, date: CorrectionDate }).strict())
  .superRefine(uniqueIds)
  .default([]);
export type CorrectionMeta = z.infer<typeof correctionMetaSchema>[number];

/** `corrections` in a `{lang}.md` frontmatter: what each correction changed, in that language. Defaults to `[]`. */
export const correctionTextSchema = z
  .array(z.object({ id: CorrectionId, note: z.string().trim().min(1) }).strict())
  .superRefine(uniqueIds)
  .default([]);
export type CorrectionText = z.infer<typeof correctionTextSchema>[number];

/** One correction as shown: its date (ISO) and the note in the shown language. */
export interface Correction {
  readonly id: string;
  readonly date: string;
  readonly note: string;
}

export interface CorrectionCheckInput {
  readonly meta: readonly CorrectionMeta[];
  readonly text: readonly CorrectionText[];
  /** True when the language file passed review: only then must every correction have a note. */
  readonly publishable: boolean;
  /** Today in Istanbul, `YYYY-MM-DD` (`todayIstanbul(buildNow())`). */
  readonly today: string;
}

/**
 * The cross-file problems of one language file's corrections, each naming the correction id:
 * a date after `today` ("future"), a note whose id is not in meta ("unknown"), and, for a
 * publishable file only, a meta correction with no note ("missing note"). Empty when all is well.
 */
export function correctionErrors({ meta, text, publishable, today }: CorrectionCheckInput): string[] {
  const errors: string[] = [];
  for (const c of meta) {
    if (c.date > today) errors.push(`correction "${c.id}": date ${c.date} is in the future (today is ${today})`);
  }
  const metaIds = new Set(meta.map((c) => c.id));
  for (const n of text) {
    if (!metaIds.has(n.id)) errors.push(`correction "${n.id}": unknown correction id (not in meta.yaml)`);
  }
  if (publishable) {
    const noteIds = new Set(text.map((n) => n.id));
    for (const c of meta) {
      if (!noteIds.has(c.id)) errors.push(`correction "${c.id}": missing note in this published language file`);
    }
  }
  return errors;
}

/**
 * The corrections that have a note, newest first (date descending; on the same date the one listed
 * later in meta comes first).
 */
export function sortedCorrections(meta: readonly CorrectionMeta[], text: readonly CorrectionText[]): Correction[] {
  const notes = new Map(text.map((n) => [n.id, n.note]));
  return meta
    .map((c, index) => ({ c, index, note: notes.get(c.id) }))
    .filter((x): x is { c: CorrectionMeta; index: number; note: string } => x.note !== undefined)
    .sort((a, b) => (a.c.date === b.c.date ? b.index - a.index : a.c.date < b.c.date ? 1 : -1))
    .map(({ c, note }) => ({ id: c.id, date: c.date, note }));
}
