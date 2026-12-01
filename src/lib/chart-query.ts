/**
 * The Currency page address's chart query (Story 4.5, FR-14): `range` and `type`, as the
 * past-effects link builds them (`currencyPath` in routes.ts). Read in the browser from
 * `location.search` by the chart controller, so it is part of a Currency page's initial JS: tiny,
 * pure, and its only runtime import is the dependency-free calendars.ts.
 *
 * - `range` is one of `1m|1y|5y|all` (exact lowercase, as `CHART_RANGES`), mapped to its Range chip
 *   value; anything else is ignored (null).
 * - `type` is kept only when it is a calendar's past-effects type (`CALENDARS[*].pastEffectsType`,
 *   D1); anything else, including other Event types and other cases, is ignored (null).
 * - A repeated key: the first wins. Each key is read on its own.
 */
import { CALENDARS, UPCOMING_EVENT_TYPES, type UpcomingEventType } from "./calendars.ts";

/** The Range chips (range.ts RANGES; this file imports nothing from the chart). */
export type ChartQueryRange = "1M" | "1Y" | "5Y" | "All";

/** Each query value (`CHART_RANGES` in routes.ts) and its Range chip. */
const RANGE_OF: Readonly<Record<string, ChartQueryRange>> = { "1m": "1M", "1y": "1Y", "5y": "5Y", all: "All" };

export interface ChartQuery {
  readonly range: ChartQueryRange | null;
  readonly type: UpcomingEventType | null;
}

/** The chart query of `search` (a `location.search`, with or without the leading `?`). */
export function parseChartQuery(search: string): ChartQuery {
  const params = new URLSearchParams(search);
  const range = params.get("range");
  const type = params.get("type");
  return {
    range: range !== null && Object.hasOwn(RANGE_OF, range) ? RANGE_OF[range]! : null,
    type: type === null ? null : (UPCOMING_EVENT_TYPES.find((k) => CALENDARS[k].pastEffectsType === type) ?? null),
  };
}

/** The decoded key of one `key=value` query segment. */
function segmentKey(segment: string): string {
  const raw = segment.split("=", 1)[0]!.replace(/\+/g, " ");
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * `href` without its `type` query parameter(s) (D2, "Show all events"): every other parameter, in
 * order and as written, and the hash are kept; a query left empty is dropped with its `?`.
 */
export function withoutTypeParam(href: string): string {
  const hashAt = href.indexOf("#");
  const hash = hashAt === -1 ? "" : href.slice(hashAt);
  const rest = hashAt === -1 ? href : href.slice(0, hashAt);
  const queryAt = rest.indexOf("?");
  if (queryAt === -1) return href;
  const kept = rest
    .slice(queryAt + 1)
    .split("&")
    .filter((segment) => segment !== "" && segmentKey(segment) !== "type");
  return `${rest.slice(0, queryAt)}${kept.length > 0 ? `?${kept.join("&")}` : ""}${hash}`;
}
