import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { pctChange, previousRateDate } from "../../src/lib/analytics/change";
import { appliesToPair, dailyChanges, explainingEvent, largeMoveThreshold, largeMoves } from "../../src/lib/analytics/largeMoves";
import type { Rate } from "../../src/lib/data/schemas";

// Story 2.5: Large Moves (FR-12, AD-18) and the single explainingEvent matcher.

const FIXTURE = JSON.parse(readFileSync(new URL("../fixtures/large-moves/usd-40-changes.json", import.meta.url), "utf8")) as {
  rates: Rate[];
};
const series: Rate[] = FIXTURE.rates;

const ecb = (r: Rate): Rate => ({ ...r, source: "ECB", method: "derived", inputs: ["ECB:EUR/TRY", "ECB:EUR/USD"] });
const nextDate = (date: string) => series[series.findIndex((r) => r.date === date) + 1]!.date;

describe("dailyChanges", () => {
  it("gives one counted change per record after the first, equal to pctChange against previousRateDate", () => {
    const changes = dailyChanges(series);
    expect(changes).toHaveLength(40);
    for (const c of changes) {
      const prevDate = previousRateDate(series, c.date)!;
      const prev = series.find((r) => r.date === prevDate)!;
      const curr = series.find((r) => r.date === c.date)!;
      expect(c).toEqual({ pair: "USD/TRY", date: c.date, pctChange: pctChange(prev.value, curr.value) });
    }
  });

  it("does not depend on the input order", () => {
    expect(dailyChanges([...series].reverse())).toEqual(dailyChanges(series));
  });

  it("excludes the change on an ECB day and on the day after it (both sides)", () => {
    const d = "2026-02-05";
    const withEcb = series.map((r) => (r.date === d ? ecb(r) : r));
    const dates = dailyChanges(withEcb).map((c) => c.date);
    expect(dates).toHaveLength(38);
    expect(dates).not.toContain(d);
    expect(dates).not.toContain(nextDate(d));
  });

  it("skips a null pctChange", () => {
    const zero = series.map((r, i) => (i === 10 ? { ...r, value: 0 } : r));
    const dates = dailyChanges(zero).map((c) => c.date);
    expect(dates).not.toContain(series[11]!.date);
    expect(dates).toContain(series[10]!.date);
  });

  it("counts pegs derived from EVDS USD (source TCMB_EVDS, method derived)", () => {
    const jod = series.map((r) => ({ ...r, pair: "JOD/TRY", value: r.value / 0.709, method: "derived" as const, inputs: ["USD/TRY", "peg:JOD"] }));
    expect(dailyChanges(jod)).toHaveLength(40);
  });
});

describe("largeMoveThreshold and largeMoves", () => {
  it("fixed 40-change series: threshold is the nearest-rank P95 (3.8) and exactly the 3.9 and 4.0 % days are moves", () => {
    const threshold = largeMoveThreshold(dailyChanges(series));
    expect(threshold).toBeCloseTo(3.8, 4);
    const moves = largeMoves(series);
    expect(moves.map((m) => m.date)).toEqual(["2026-02-05", "2026-02-13"]);
    expect(moves[0]!.pctChange).toBeCloseTo(3.9, 4);
    expect(moves[1]!.pctChange).toBeCloseTo(-4.0, 4);
    expect(moves.every((m) => m.pair === "USD/TRY")).toBe(true);
  });

  it("uses sorted[ceil(0.95·n)−1] of the absolute changes", () => {
    const changes = (abs: number[]) => abs.map((a, i) => ({ pctChange: i % 2 === 0 ? a : -a }));
    // n = 20 → index 18 (the 19th smallest).
    expect(largeMoveThreshold(changes(Array.from({ length: 20 }, (_, i) => i + 1)))).toBe(19);
    // n = 21 → ceil(19.95) − 1 = 19 (the 20th smallest).
    expect(largeMoveThreshold(changes(Array.from({ length: 21 }, (_, i) => i + 1)))).toBe(20);
  });

  it("needs at least 20 counted changes", () => {
    expect(largeMoveThreshold(Array.from({ length: 19 }, () => ({ pctChange: 1 })))).toBeNull();
    expect(largeMoves(series.slice(0, 20))).toEqual([]); // 19 changes
    expect(largeMoveThreshold(dailyChanges(series.slice(0, 21)))).not.toBeNull();
    expect(largeMoves([])).toEqual([]);
  });

  it("is strict: a change equal to the threshold is not a move", () => {
    // 20 changes: 19 of 1 % and one of 5 %; P95 (index 18) is 1 → only the 5 % day is a move.
    const values = [100];
    for (let i = 0; i < 19; i++) values.push(values.at(-1)! * 1.01);
    values.push(values.at(-1)! * 1.05);
    const s: Rate[] = values.map((value, i) => ({
      pair: "EUR/TRY",
      date: `2026-03-${String(i + 1).padStart(2, "0")}`,
      value,
      source: "TCMB_EVDS",
      method: "direct",
    }));
    const moves = largeMoves(s);
    expect(moves.map((m) => m.date)).toEqual(["2026-03-21"]);
    // The threshold is itself the largest 1 % change, so no 1 % day is strictly above it.
    expect(largeMoveThreshold(dailyChanges(s))).toBeCloseTo(1, 9);
  });

  it("ECB excluded: an ECB day and the day after it are neither in the threshold nor moves", () => {
    const d = "2026-02-05"; // the +3.9 % move
    const withEcb = series.map((r) => (r.date === d ? ecb(r) : r));
    const counted = dailyChanges(withEcb);
    const abs = counted.map((c) => Math.abs(c.pctChange)).sort((a, b) => a - b);
    expect(largeMoveThreshold(counted)).toBe(abs[Math.ceil(0.95 * abs.length) - 1]);
    const dates = largeMoves(withEcb).map((m) => m.date);
    expect(dates).not.toContain(d);
    expect(dates).not.toContain(nextDate(d));
    expect(dates).toContain("2026-02-13");
    // An ECB record as the previous day of a move also excludes it.
    const prevEcb = series.map((r) => (r.date === previousRateDate(series, "2026-02-13") ? ecb(r) : r));
    expect(largeMoves(prevEcb).map((m) => m.date)).not.toContain("2026-02-13");
  });
});

describe("explainingEvent", () => {
  const move = { pair: "USD/TRY", date: "2026-02-13", pctChange: -4 };
  const eurMove = { ...move, pair: "EUR/TRY" };

  it("lira-wide on the Rate Date explains every pair", () => {
    const e = { id: "crisis", rateDate: "2026-02-13", scope: "lira-wide" };
    expect(explainingEvent(move, [e])).toBe(e);
    expect(explainingEvent(eurMove, [e])).toBe(e);
    expect(explainingEvent({ ...move, pair: "JOD/TRY" }, [e])).toBe(e);
  });

  it("pair-scoped explains only its pairs", () => {
    const e = { id: "eur-only", rateDate: "2026-02-13", scope: "pairs", pairs: ["EUR/TRY"] };
    expect(explainingEvent(eurMove, [e])).toBe(e);
    expect(explainingEvent(move, [e])).toBeNull();
  });

  it("another rateDate or another pair does not explain", () => {
    const other = [
      { id: "day-before", rateDate: "2026-02-12", scope: "lira-wide" },
      { id: "gbp", rateDate: "2026-02-13", scope: "pairs", pairs: ["GBP/TRY"] },
      { id: "pairs-without-list", rateDate: "2026-02-13", scope: "pairs" },
    ];
    expect(explainingEvent(move, other)).toBeNull();
    expect(explainingEvent(move, [])).toBeNull();
  });

  it("returns the first matching Event", () => {
    const a = { id: "a", rateDate: "2026-02-13", scope: "pairs", pairs: ["USD/TRY"] };
    const b = { id: "b", rateDate: "2026-02-13", scope: "lira-wide" };
    expect(explainingEvent(move, [{ id: "x", rateDate: "2026-01-01", scope: "lira-wide" }, a, b])).toBe(a);
  });
});

describe("appliesToPair", () => {
  it("lira-wide applies to every pair; pair-scoped only to its listed pairs", () => {
    expect(appliesToPair({ scope: "lira-wide" }, "USD/TRY")).toBe(true);
    expect(appliesToPair({ scope: "lira-wide" }, "JOD/TRY")).toBe(true);
    expect(appliesToPair({ scope: "pairs", pairs: ["EUR/TRY"] }, "EUR/TRY")).toBe(true);
    expect(appliesToPair({ scope: "pairs", pairs: ["EUR/TRY"] }, "USD/TRY")).toBe(false);
    expect(appliesToPair({ scope: "pairs" }, "USD/TRY")).toBe(false);
  });
});
