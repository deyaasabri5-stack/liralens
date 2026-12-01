import { describe, expect, it, vi } from "vitest";

// Story 2.9: the History Chart's non-fatal Large Moves loader. The draw module may only be loaded
// with import() (scripts/lint.mjs, AD-9), here as in the browser.
const { loadLargeMoves } = await import("../../src/components/charts/rate-chart-draw");

const URL = "/data/derived/large-moves.json";
const FILE = [
  { pair: "USD/TRY", date: "2023-06-22", pctChange: 2.4561 },
  { pair: "USD/TRY", date: "2026-11-24", pctChange: 2.0815 },
  { pair: "EUR/TRY", date: "2026-11-23", pctChange: -1.8426 },
];

const respond = (body: string, status = 200) => vi.fn(async () => new Response(body, { status })) as unknown as typeof fetch;

describe("loadLargeMoves", () => {
  it("fetches the URL once and keeps the pair's rows", async () => {
    const fetchImpl = respond(JSON.stringify(FILE));
    await expect(loadLargeMoves(URL, "USD/TRY", fetchImpl)).resolves.toEqual([FILE[0], FILE[1]]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith(URL);
    await expect(loadLargeMoves(URL, "GBP/TRY", respond(JSON.stringify(FILE)))).resolves.toEqual([]);
    await expect(loadLargeMoves(URL, "USD/TRY", respond("[]"))).resolves.toEqual([]);
  });

  it("never throws: network error, non-OK status, bad JSON or schema failure ⇒ []", async () => {
    const offline = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    await expect(loadLargeMoves(URL, "USD/TRY", offline)).resolves.toEqual([]);
    await expect(loadLargeMoves(URL, "USD/TRY", respond(JSON.stringify(FILE), 500))).resolves.toEqual([]);
    await expect(loadLargeMoves(URL, "USD/TRY", respond(JSON.stringify(FILE), 404))).resolves.toEqual([]);
    await expect(loadLargeMoves(URL, "USD/TRY", respond("{not json"))).resolves.toEqual([]);
    await expect(loadLargeMoves(URL, "USD/TRY", respond(JSON.stringify({ pair: "USD/TRY" })))).resolves.toEqual([]);
    const extraField = [{ ...FILE[0], cause: "guessed" }];
    await expect(loadLargeMoves(URL, "USD/TRY", respond(JSON.stringify(extraField)))).resolves.toEqual([]);
  });
});
