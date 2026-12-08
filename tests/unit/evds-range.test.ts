import { describe, expect, it } from "vitest";
import { EVDS_CHUNK_DAYS, EVDS_MAX_ROWS, EvdsHttpError, EvdsTruncatedError, dateChunks, getEvdsRange, parseSeriesItems, toEvdsDate } from "../../pipeline/evds";

// The EVDS3 row cap (checked live 2026-12-08): a data request returns at most 1000 rows, the LAST
// 1000 of the range, with totalCount 1000. These tests simulate it.

const KEY = "TESTKEY123";
const DAY = 86_400_000;
const plus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const span = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / DAY + 1;
const rangeOf = (url: string) => {
  const iso = (m: RegExpExecArray) => `${m[3]}-${m[2]}-${m[1]}`;
  return [iso(/startDate=(\d{2})-(\d{2})-(\d{4})/.exec(url)!), iso(/endDate=(\d{2})-(\d{2})-(\d{4})/.exec(url)!)] as const;
};

/** A fake EVDS: one daily row per calendar day of the range, capped like EVDS3 at `cap` rows (the last ones). */
function cappedEvds(cap = EVDS_MAX_ROWS) {
  const urls: string[] = [];
  const fn = (async (input: string | URL | Request) => {
    const url = String(input);
    urls.push(url);
    const [start, end] = rangeOf(url);
    const items: Record<string, unknown>[] = [];
    for (let d = start; d <= end; d = plus(d, 1)) items.push({ Tarih: toEvdsDate(d), TP_X: "1" });
    const kept = items.slice(-cap);
    return Response.json({ totalCount: kept.length, items: kept });
  }) as typeof fetch;
  return { fn, urls };
}

describe("dateChunks", () => {
  it("splits a range into consecutive, non-overlapping ranges of at most 900 days, oldest first", () => {
    const chunks = dateChunks("2005-01-01", "2026-12-08");
    expect(EVDS_CHUNK_DAYS).toBe(900);
    expect(chunks[0]![0]).toBe("2005-01-01");
    expect(chunks.at(-1)![1]).toBe("2026-12-08");
    for (const [a, b] of chunks) expect(span(a, b)).toBeLessThanOrEqual(900);
    for (let i = 1; i < chunks.length; i++) expect(chunks[i]![0]).toBe(plus(chunks[i - 1]![1], 1));
    expect(chunks.reduce((n, [a, b]) => n + span(a, b), 0)).toBe(span("2005-01-01", "2026-12-08"));
  });

  it("gives one range for a short span, a one-day range, nothing for an empty span; rejects a bad size", () => {
    expect(dateChunks("2026-11-01", "2026-11-30")).toEqual([["2026-11-01", "2026-11-30"]]);
    expect(dateChunks("2026-11-30", "2026-11-30")).toEqual([["2026-11-30", "2026-11-30"]]);
    expect(dateChunks("2026-12-01", "2026-11-30")).toEqual([]);
    expect(dateChunks("2026-01-01", "2026-01-05", 2)).toEqual([
      ["2026-01-01", "2026-01-02"],
      ["2026-01-03", "2026-01-04"],
      ["2026-01-05", "2026-01-05"],
    ]);
    expect(() => dateChunks("2026-01-01", "2026-01-05", 0)).toThrow(/positive integer/);
  });
});

describe("getEvdsRange", () => {
  it("loses nothing to the cap: every calendar day once, in order, from ranges under it", async () => {
    const evds = cappedEvds();
    const body = (await getEvdsRange("TP.X", "2005-01-01", "2026-12-08", KEY, evds.fn)) as { totalCount: number; items: { Tarih: string }[] };
    const days = span("2005-01-01", "2026-12-08");
    expect(body.items).toHaveLength(days);
    expect(body.totalCount).toBe(days);
    expect(body.items[0]!.Tarih).toBe("01-01-2005");
    expect(body.items.at(-1)!.Tarih).toBe("08-12-2026");
    expect(new Set(body.items.map((i) => i.Tarih)).size).toBe(days);
    for (const url of evds.urls) expect(span(...rangeOf(url))).toBeLessThanOrEqual(EVDS_CHUNK_DAYS);
  });

  it("a single request for the whole range would have lost the early years (the bug it fixes)", async () => {
    const evds = cappedEvds();
    const body = (await getEvdsRange("TP.X", "2005-01-01", "2026-12-08", KEY, evds.fn, { chunkDays: 100_000 })) as { items: { Tarih: string }[] };
    // One 8,000-day request comes back with 1000 rows; the reply is split until no range is capped.
    expect(body.items).toHaveLength(span("2005-01-01", "2026-12-08"));
    expect(evds.urls.length).toBeGreaterThan(1);
  });

  it("splits a range again when its reply holds exactly 1000 rows (a 1000-day range is ambiguous)", async () => {
    // Live 2026-12-08: 1000 calendar days came back as 1000 rows with totalCount 1000, the same answer
    // as a capped range, so a reply at the cap is never trusted.
    const evds = cappedEvds();
    const body = (await getEvdsRange("TP.X", "2020-01-01", "2022-09-26", KEY, evds.fn, { chunkDays: 1000 })) as { items: unknown[] };
    expect(span("2020-01-01", "2022-09-26")).toBe(1000);
    expect(body.items).toHaveLength(1000);
    expect(evds.urls).toHaveLength(3); // the 1000-row reply, then its two halves
  });

  it("fails rather than lose data when a one-day range still claims 1000 or more rows", async () => {
    const huge = (async () => Response.json({ totalCount: 1000, items: Array.from({ length: 1000 }, () => ({ Tarih: "01-01-2026", TP_X: "1" })) })) as typeof fetch;
    await expect(getEvdsRange("TP.X", "2026-01-01", "2026-01-02", KEY, huge)).rejects.toThrow(EvdsTruncatedError);
    await expect(getEvdsRange("TP.X", "2026-01-01", "2026-01-02", KEY, huge)).rejects.toThrow(/truncated response \(1000 or more rows for 2026-01-01\.\.2026-01-01\)/);
    const claims = (async () => Response.json({ totalCount: 1200, items: [{ Tarih: "01-01-2026", TP_X: "1" }] })) as typeof fetch;
    await expect(getEvdsRange("TP.X", "2026-01-01", "2026-01-01", KEY, claims)).rejects.toThrow(/truncated response/);
  });

  it("is a truncation error when a reply says it has more items than it carries", async () => {
    const short = (async () => Response.json({ totalCount: 3, items: [{ Tarih: "01-01-2026", TP_X: "1" }] })) as typeof fetch;
    await expect(getEvdsRange("TP.X", "2026-01-01", "2026-01-31", KEY, short)).rejects.toThrow(/totalCount above items received/);
  });

  it("keeps a monthly row once when EVDS repeats it at a range edge, and keeps repeats inside one reply", async () => {
    // Live 2026-12-08: a monthly series asked for ..19-06-2007 and 20-06-2007.. returns 2007-6 in both.
    const monthly = (async (input: string | URL | Request) => {
      const [start, end] = rangeOf(String(input));
      const items: Record<string, unknown>[] = [];
      for (let y = Number(start.slice(0, 4)), m = Number(start.slice(5, 7)); `${y}-${String(m).padStart(2, "0")}` <= end.slice(0, 7); m === 12 ? (y++, (m = 1)) : m++) {
        items.push({ Tarih: `${y}-${m}`, TP_X: String(m) });
      }
      if (start === "2007-01-01") items.push({ Tarih: "2007-3", TP_X: "dup" });
      return Response.json({ totalCount: items.length, items });
    }) as typeof fetch;
    const body = await getEvdsRange("TP.X", "2007-01-01", "2007-12-31", KEY, monthly, { chunkDays: 170 });
    const tarih = (body as { items: { Tarih: string }[] }).items.map((i) => i.Tarih);
    expect(tarih.filter((t) => t === "2007-6")).toHaveLength(1);
    expect(tarih.filter((t) => t === "2007-3")).toHaveLength(2); // repeated inside one reply: validation reports it
    expect(new Set(tarih).size).toBe(12);
  });

  it("returns a reply without an items array as it came, and passes HTTP errors through", async () => {
    const odd = (async () => Response.json({ error: "x" })) as typeof fetch;
    const body = await getEvdsRange("TP.X", "2005-01-01", "2026-12-08", KEY, odd);
    expect(body).toEqual({ error: "x" });
    expect(parseSeriesItems(body, "TP.X")).toBeNull();
    const down = (async () => new Response("no", { status: 403 })) as typeof fetch;
    await expect(getEvdsRange("TP.X", "2005-01-01", "2026-12-08", KEY, down)).rejects.toBeInstanceOf(EvdsHttpError);
  });

  it("builds each request with `url` when given (the official series add frequency and formulas)", async () => {
    const urls: string[] = [];
    const f = (async (input: string | URL | Request) => {
      urls.push(String(input));
      return Response.json({ totalCount: 0, items: [] });
    }) as typeof fetch;
    await getEvdsRange("TP.X", "2024-01-01", "2026-12-08", KEY, f, { url: (a, b) => `https://x/${a}/${b}?frequency=5` });
    expect(urls).toEqual(dateChunks("2024-01-01", "2026-12-08").map(([a, b]) => `https://x/${a}/${b}?frequency=5`));
  });
});
