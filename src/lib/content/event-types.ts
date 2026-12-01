/**
 * The Event types (Story 2.4), in a module with no dependencies so browser code (the Events list
 * filter, Story 2.11) can use the list without pulling in the Zod schemas of event-schemas.ts.
 */
export const EVENT_TYPES = ["tcmb-decision", "cpi-release", "crisis", "large-move", "other"] as const;

export type EventTypeName = (typeof EVENT_TYPES)[number];
