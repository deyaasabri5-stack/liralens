/**
 * Reviewed exceptions to the 20% day-over-day rule (Story 1.4 decision).
 *
 * `reviewed-moves.json` lists real historic moves above 20% that a human has checked against a cited
 * source. A listed (pair, date) passes the 20% rule; every other jump still stops the run.
 * The file starts empty; add entries only after review (see pipeline/README.md).
 *
 * Plain, erasable TypeScript only: Node runs pipeline files with built-in type stripping.
 */
import { readFileSync } from "node:fs";
import { z } from "astro/zod";
import { IsoDate, Pair } from "../src/lib/data/schemas.ts";

export const REVIEWED_MOVES_PATH = new URL("./reviewed-moves.json", import.meta.url);

export const ReviewedMove = z
  .object({
    pair: Pair,
    date: IsoDate,
    /** Why the move is real, in one sentence. */
    reason: z.string().trim().min(1),
    /** Where it was checked (a URL or a citation). */
    source: z.string().trim().min(1),
  })
  .strict();
export type ReviewedMove = z.infer<typeof ReviewedMove>;

export const ReviewedMovesFile = z.array(ReviewedMove).superRefine((moves, ctx) => {
  const seen = new Set<string>();
  moves.forEach((m, i) => {
    const id = moveKey(m.pair, m.date);
    if (seen.has(id)) ctx.addIssue({ code: "custom", path: [i], message: `Duplicate reviewed move ${id}` });
    seen.add(id);
  });
});

/** The lookup key for a (pair, date). */
export function moveKey(pair: string, date: string): string {
  return `${pair} ${date}`;
}

/** Parses reviewed moves (throws with the schema issues when invalid) and returns their keys. */
export function reviewedMoveKeys(moves: unknown): ReadonlySet<string> {
  const parsed = ReviewedMovesFile.safeParse(moves);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "file"}: ${i.message}`).join("; ");
    throw new Error(`reviewed-moves.json is invalid: ${issues}`);
  }
  return new Set(parsed.data.map((m) => moveKey(m.pair, m.date)));
}

/** Reads and validates `pipeline/reviewed-moves.json`. */
export function loadReviewedMoves(path: URL | string = REVIEWED_MOVES_PATH): ReadonlySet<string> {
  return reviewedMoveKeys(JSON.parse(readFileSync(path, "utf8")));
}
