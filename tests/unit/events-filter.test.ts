import { describe, expect, it } from "vitest";
import { compareEventsNewestFirst, filterEvents, matchesEventFilters, pairFilterCodes, parseEventFilters, type FilterableEvent } from "../../src/lib/events-filter";
import { quotedCurrencies } from "../../src/lib/currencies";

// Story 2.11: the Events list filters. Rows mirror the fixture Events (tests/fixtures/site-events).

type Row = FilterableEvent & { id: string };
const ROWS: Row[] = [
  { id: "2025-03-fixture-other", type: "other", scope: "pairs", pairs: ["USD/TRY"] },
  { id: "2025-03-fixture-cpi-release", type: "cpi-release", scope: "pairs", pairs: ["USD/TRY"] },
  { id: "2025-03-fixture-rate-decision", type: "tcmb-decision", scope: "pairs", pairs: ["USD/TRY"] },
  { id: "2024-08-fixture-unclear-move", type: "large-move", scope: "lira-wide" },
  { id: "2023-06-fixture-rate-decision", type: "tcmb-decision", scope: "lira-wide" },
  { id: "2022-03-fixture-euro-move", type: "other", scope: "pairs", pairs: ["EUR/TRY"] },
];
const ids = (rows: readonly Row[]) => rows.map((r) => r.id);
const parse = (query: string) => parseEventFilters(new URLSearchParams(query));

describe("parseEventFilters", () => {
  it("keeps a known type verbatim and a lowercase Launch Currency code", () => {
    expect(parse("type=tcmb-decision")).toEqual({ type: "tcmb-decision" });
    expect(parse("pair=eur")).toEqual({ pair: "eur" });
    expect(parse("?type=other&pair=usd")).toEqual({ type: "other", pair: "usd" });
    expect(parse("")).toEqual({});
  });

  it("ignores unknown, empty and wrongly cased values", () => {
    expect(parse("type=foo&pair=xyz")).toEqual({});
    expect(parse("type=&pair=")).toEqual({});
    expect(parse("type=TCMB-DECISION&pair=USD")).toEqual({});
    // TRY is the base, not a filter; a Phase-2 currency is not a Launch Currency.
    expect(parse("pair=try")).toEqual({});
    expect(parse("pair=gel")).toEqual({});
    expect(parse("type=crisis&pair=xyz")).toEqual({ type: "crisis" });
  });

  it("offers every Launch Currency, lowercase, in display order", () => {
    expect(pairFilterCodes()).toEqual(quotedCurrencies().map((c) => c.code.toLowerCase()));
  });
});

describe("filterEvents", () => {
  it("no filter: every row, in order", () => {
    expect(ids(filterEvents(ROWS, {}))).toEqual(ids(ROWS));
  });

  it("type only", () => {
    expect(ids(filterEvents(ROWS, { type: "tcmb-decision" }))).toEqual(["2025-03-fixture-rate-decision", "2023-06-fixture-rate-decision"]);
    expect(filterEvents(ROWS, { type: "crisis" })).toEqual([]);
  });

  it("pair only: the pair's own rows plus every lira-wide row", () => {
    expect(ids(filterEvents(ROWS, { pair: "eur" }))).toEqual([
      "2024-08-fixture-unclear-move",
      "2023-06-fixture-rate-decision",
      "2022-03-fixture-euro-move",
    ]);
    expect(ids(filterEvents(ROWS, { pair: "gbp" }))).toEqual(["2024-08-fixture-unclear-move", "2023-06-fixture-rate-decision"]);
  });

  it("type and pair", () => {
    expect(ids(filterEvents(ROWS, { type: "other", pair: "usd" }))).toEqual(["2025-03-fixture-other"]);
    expect(ids(filterEvents(ROWS, { type: "tcmb-decision", pair: "eur" }))).toEqual(["2023-06-fixture-rate-decision"]);
  });

  it("a lira-wide row matches any pair", () => {
    const liraWide: FilterableEvent = { type: "large-move", scope: "lira-wide" };
    for (const code of pairFilterCodes()) expect(matchesEventFilters(liraWide, { pair: code })).toBe(true);
  });

  it("unknown query values are ignored: the full list", () => {
    expect(ids(filterEvents(ROWS, parse("type=foo&pair=xyz")))).toEqual(ids(ROWS));
  });
});

describe("compareEventsNewestFirst", () => {
  const ev = (id: string, rateDate: string, date: string) => ({ id, meta: { rateDate, date } });
  const order = (events: ReturnType<typeof ev>[]) => [...events].sort(compareEventsNewestFirst).map((e) => e.id);

  it("orders by Rate Date, descending", () => {
    expect(order([ev("a", "2023-01-02", "2023-01-02"), ev("b", "2025-01-02", "2025-01-02")])).toEqual(["b", "a"]);
  });

  it("a Rate Date tie is broken by date, descending", () => {
    // Both moved the 2025-03-24 Rate; the weekend Event (date 03-23) is newer than the Friday one.
    expect(order([ev("z-fri", "2025-03-24", "2025-03-21"), ev("a-sun", "2025-03-24", "2025-03-23")])).toEqual(["a-sun", "z-fri"]);
  });

  it("a Rate Date and date tie is broken by id, descending", () => {
    expect(order([ev("2025-03-a", "2025-03-24", "2025-03-24"), ev("2025-03-b", "2025-03-24", "2025-03-24")])).toEqual([
      "2025-03-b",
      "2025-03-a",
    ]);
    expect(compareEventsNewestFirst(ev("x", "2025-03-24", "2025-03-24"), ev("x", "2025-03-24", "2025-03-24"))).toBe(0);
  });
});
