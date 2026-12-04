import { describe, expect, it } from "vitest";
import { staleHashTarget } from "../../src/lib/ahead-controller";

// Story 4.6 (the Story 4.4 deferral): a What's Ahead address naming a row the filter hid lands on the
// first shown row, else the empty state.

const row = (id: string) => ({ id }) as HTMLElement;
const doc = (hash: string) => ({ location: { hash } }) as unknown as Document;
const ROWS = [row("upcoming-a"), row("upcoming-b"), row("upcoming-c")];
const EMPTY = { id: "" } as HTMLElement;

describe("staleHashTarget", () => {
  it("a hidden row's fragment → the first shown row", () => {
    expect(staleHashTarget(doc("#upcoming-a"), ROWS, [true, false, false], null)).toBe(ROWS[1]);
    expect(staleHashTarget(doc("#upcoming-b"), ROWS, [true, true, false], null)).toBe(ROWS[2]);
  });

  it("every row hidden → the empty state", () => {
    expect(staleHashTarget(doc("#upcoming-c"), ROWS, [true, true, true], EMPTY)).toBe(EMPTY);
  });

  it("no scroll for a shown row, another fragment, or none", () => {
    expect(staleHashTarget(doc("#upcoming-b"), ROWS, [true, false, false], null)).toBeNull();
    expect(staleHashTarget(doc("#main"), ROWS, [true, false, false], null)).toBeNull();
    expect(staleHashTarget(doc(""), ROWS, [true, false, false], null)).toBeNull();
    expect(staleHashTarget(doc("#"), ROWS, [true, false, false], null)).toBeNull();
  });

  it("a percent-encoded fragment is decoded; a malformed one is used as is", () => {
    expect(staleHashTarget(doc("#upcoming-%61"), ROWS, [true, false, false], null)).toBe(ROWS[1]);
    expect(staleHashTarget(doc("#upcoming-%"), [row("upcoming-%"), ROWS[1]!], [true, false], null)).toBe(ROWS[1]);
  });
});
