/**
 * The Events list filters (Story 2.11, FR-37): pure helpers shared by the page and its browser
 * controller (src/lib/events-list-controller.ts). No `astro:` import and no Zod, so the controller
 * stays small.
 */
import { appliesToPair } from "./analytics/largeMoves";
import { quotedCurrencies } from "./currencies";
import { EVENT_TYPES, type EventTypeName } from "./content/event-types";

/** The parsed filters: each key is set only for a known value. */
export interface EventFilters {
  /** An Event type, verbatim. */
  readonly type?: EventTypeName;
  /** A lowercase Launch Currency code (`usd`). */
  readonly pair?: string;
}

/** The fields of an Event row the filters match on. */
export interface FilterableEvent {
  readonly type: string;
  readonly scope: "lira-wide" | "pairs";
  /** `CODE/TRY` pairs (only with `scope: "pairs"`). */
  readonly pairs?: readonly string[];
}

const isEventType = (value: string): value is EventTypeName => (EVENT_TYPES as readonly string[]).includes(value);

/** The lowercase codes of the Launch Currencies, the only pair filter values. */
export function pairFilterCodes(): string[] {
  return quotedCurrencies().map((c) => c.code.toLowerCase());
}

/**
 * The filters named by `params` (a query string's `type` and `pair`). Only a known Event type and a
 * lowercase Launch Currency code are kept; anything else (unknown, empty, wrong case) is undefined.
 */
export function parseEventFilters(params: URLSearchParams): EventFilters {
  const type = params.get("type") ?? "";
  const pair = params.get("pair") ?? "";
  return {
    ...(isEventType(type) ? { type } : {}),
    ...(pairFilterCodes().includes(pair) ? { pair } : {}),
  };
}

/**
 * True when `event` passes `filters`: same type (when set), then the pair (when set): a lira-wide
 * Event matches every pair, a `pairs` Event when it names `CODE/TRY`.
 */
export function matchesEventFilters(event: FilterableEvent, filters: EventFilters): boolean {
  if (filters.type !== undefined && event.type !== filters.type) return false;
  if (filters.pair === undefined) return true;
  return appliesToPair(event, `${filters.pair.toUpperCase()}/TRY`);
}

/** The ordering fields of a published Event. */
export interface OrderableEvent {
  readonly id: string;
  readonly meta: { readonly rateDate: string; readonly date: string };
}

const desc = (a: string, b: string): number => (a === b ? 0 : a < b ? 1 : -1);

/** Newest first: by Rate Date, then date, then id, all descending (a `sort` comparator). */
export function compareEventsNewestFirst(a: OrderableEvent, b: OrderableEvent): number {
  return desc(a.meta.rateDate, b.meta.rateDate) || desc(a.meta.date, b.meta.date) || desc(a.id, b.id);
}

/** The rows of `rows` that pass `filters`, in their order. */
export function filterEvents<E extends FilterableEvent>(rows: readonly E[], filters: EventFilters): E[] {
  return rows.filter((row) => matchesEventFilters(row, filters));
}
