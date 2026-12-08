/**
 * The Ad slot positions (Story 8.3, D3): the one list of places an <AdSlot> may render. Each sits
 * between content blocks, never inside a data component or the Disclaimer and never directly before
 * it; scripts/check-dist.mjs enforces that on every built page while `siteConfig.ads` is on.
 * - `home-after-teasers`: Home, between the teaser cards ([data-home-teasers]) and the section links.
 * - `learn-after-body`: a Learn Article, after its body ([data-learn-body]) and before Sources.
 *
 * Plain, erasable TypeScript only: scripts/check-dist.mjs imports this file with Node's type stripping.
 */
export const AD_SLOT_POSITIONS = ["home-after-teasers", "learn-after-body"] as const;

/** A named Ad slot position. */
export type AdSlotName = (typeof AD_SLOT_POSITIONS)[number];

/** Whether `name` is one of AD_SLOT_POSITIONS. */
export function isAdSlotName(name: unknown): name is AdSlotName {
  return typeof name === "string" && (AD_SLOT_POSITIONS as readonly string[]).includes(name);
}
