import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { loadReviewedMoves, moveKey, reviewedMoveKeys } from "../../pipeline/reviewed-moves";
import { formatError, validateSeries } from "../../pipeline/validate";

const rate = (date: string, value: number, pair = "USD/TRY") => ({
  pair,
  date,
  value,
  source: "TCMB_EVDS",
  method: "direct",
  series: "TP.DK.USD.A",
});

describe("validateSeries", () => {
  it("accepts a clean ascending series", () => {
    expect(validateSeries("USD/TRY", [rate("2026-11-26", 50), rate("2026-11-27", 59.9), rate("2026-11-30", 50)])).toEqual([]);
  });

  it("rejects a day-over-day jump above 20% (50 → 61), naming pair, date and reason", () => {
    const errors = validateSeries("USD/TRY", [rate("2026-11-26", 50), rate("2026-11-27", 61)]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatchObject({ pair: "USD/TRY", date: "2026-11-27" });
    expect(errors[0]!.reason).toMatch(/22\.0% exceeds 20%/);
    expect(formatError(errors[0]!)).toMatch(/^USD\/TRY 2026-11-27: day-over-day change/);
  });

  it("rejects a fall above 20% too", () => {
    expect(validateSeries("USD/TRY", [rate("2026-11-26", 50), rate("2026-11-27", 39)])).toHaveLength(1);
  });

  it("rejects duplicate and out-of-order dates", () => {
    expect(validateSeries("USD/TRY", [rate("2026-11-26", 50), rate("2026-11-26", 50)])).toEqual([
      { pair: "USD/TRY", date: "2026-11-26", reason: "duplicate date" },
    ]);
    const ooo = validateSeries("USD/TRY", [rate("2026-11-27", 50), rate("2026-11-26", 50)]);
    expect(ooo).toEqual([{ pair: "USD/TRY", date: "2026-11-26", reason: "out of order (after 2026-11-27)" }]);
  });

  it("rejects values ≤ 0 and non-numbers", () => {
    const errors = validateSeries("USD/TRY", [rate("2026-11-26", 0), rate("2026-11-27", -1), rate("2026-11-30", Number.NaN)]);
    expect(errors.map((e) => [e.date, e.reason.split(",")[0]])).toEqual([
      ["2026-11-26", "value must be > 0"],
      ["2026-11-27", "value must be > 0"],
      ["2026-11-30", expect.stringMatching(/^schema: value/)],
    ]);
  });

  it("rejects schema failures: bad dates, wrong pair, unknown source, extra keys", () => {
    expect(validateSeries("USD/TRY", [rate("2026-02-30", 50)])[0]).toMatchObject({ date: "2026-02-30", reason: expect.stringMatching(/^schema: date/) });
    expect(validateSeries("USD/TRY", [rate("2026-11-26", 50, "EUR/TRY")])[0]!.reason).toMatch(/does not match/);
    expect(validateSeries("USD/TRY", [{ ...rate("2026-11-26", 50), source: "XE" }])[0]!.reason).toMatch(/^schema: source/);
    expect(validateSeries("USD/TRY", [{ ...rate("2026-11-26", 50), extra: 1 }])[0]!.reason).toMatch(/^schema/);
  });

  it("rejects an empty series", () => {
    expect(validateSeries("USD/TRY", [])).toEqual([{ pair: "USD/TRY", date: "-", reason: "no records" }]);
  });
});

describe("reviewed moves", () => {
  const jump = [rate("2021-12-20", 50), rate("2021-12-21", 39)];
  const move = { pair: "USD/TRY", date: "2021-12-21", reason: "Real move after the policy announcement.", source: "https://example.org/citation" };

  it("lets a listed (pair, date) pass the 20% rule", () => {
    expect(validateSeries("USD/TRY", jump, reviewedMoveKeys([move]))).toEqual([]);
  });

  it("still rejects an unlisted jump, including the same date on another pair", () => {
    const reviewed = reviewedMoveKeys([move]);
    expect(validateSeries("USD/TRY", [rate("2021-12-20", 50), rate("2021-12-22", 39)], reviewed)).toHaveLength(1);
    const eur = [rate("2021-12-20", 50, "EUR/TRY"), rate("2021-12-21", 39, "EUR/TRY")];
    expect(validateSeries("EUR/TRY", eur, reviewed)[0]!.reason).toMatch(/exceeds 20%/);
  });

  it("does not excuse other failures on a reviewed date", () => {
    const dup = [rate("2021-12-21", 50), rate("2021-12-21", 50)];
    expect(validateSeries("USD/TRY", dup, reviewedMoveKeys([move]))[0]!.reason).toBe("duplicate date");
  });

  it("validates the file by schema", () => {
    expect(() => reviewedMoveKeys([{ ...move, source: "" }])).toThrow(/reviewed-moves.json is invalid: 0.source/);
    expect(() => reviewedMoveKeys([{ ...move, pair: "XXX/TRY" }])).toThrow(/invalid/);
    expect(() => reviewedMoveKeys([{ ...move, date: "21-12-2021" }])).toThrow(/invalid/);
    expect(() => reviewedMoveKeys([{ ...move, extra: 1 }])).toThrow(/invalid/);
    expect(() => reviewedMoveKeys([move, move])).toThrow(/Duplicate reviewed move USD\/TRY 2021-12-21/);
    expect(() => reviewedMoveKeys({})).toThrow(/invalid/);
  });

  it("ships a valid pipeline/reviewed-moves.json: only the researched 2021-12-21 rally (bulletin date; first backfill, 2026-12-08)", () => {
    const raw = readFileSync(new URL("../../pipeline/reviewed-moves.json", import.meta.url), "utf8");
    const moves = JSON.parse(raw) as { pair: string; date: string }[];
    expect(moves.map((m) => m.date)).toEqual(Array(11).fill("2021-12-21"));
    expect(moves.map((m) => m.pair)).toEqual(["USD", "EUR", "GBP", "RUB", "SAR", "AED", "QAR", "KWD", "JOD", "BHD", "OMR"].map((c) => `${c}/TRY`));
    expect(loadReviewedMoves().size).toBe(11);
    expect(moveKey("USD/TRY", "2021-12-21")).toBe("USD/TRY 2021-12-21");
  });
});
