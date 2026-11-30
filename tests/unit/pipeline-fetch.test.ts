import { beforeEach, describe, expect, it, vi } from "vitest";
import { EVDS_BASE_URL } from "../../pipeline/config";
import { dataUrl, fromEvdsDate, parseSeriesItems, toEvdsDate } from "../../pipeline/evds";
import { FIRST_DATE } from "../../pipeline/config";
import { fetchEvdsSeries, roundValue } from "../../pipeline/fetch-evds";
import { fixtureFetch } from "./pipeline-helpers";

const units = vi.hoisted(() => ({ overrides: {} as Record<string, number>, verified: true }));

vi.mock("../../src/lib/currencies.ts", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../../src/lib/currencies.ts")>();
  return {
    ...orig,
    assertVerifiedSeries: (code: string) => {
      const series = orig.byCode(code)?.evdsSeries;
      if (!series) throw new Error(`${code} has no EVDS series`);
      if (!units.verified) return orig.assertVerifiedSeries(code);
      return { ...series, verified: true, unit: units.overrides[code] ?? series.unit };
    },
  };
});

const KEY = "TESTKEY123";
const deps = (f: typeof fetch) => ({ fetch: f, key: KEY, today: "2026-11-30" });

beforeEach(() => {
  units.overrides = {};
  units.verified = true;
});

describe("EVDS helpers", () => {
  it("builds the data URL from ISO dates without the key", () => {
    expect(dataUrl("TP.DK.USD.A", "2005-01-01", "2026-11-30")).toBe(
      `${EVDS_BASE_URL}series=TP.DK.USD.A&startDate=01-01-2005&endDate=30-11-2026&type=json`,
    );
    expect(toEvdsDate("2026-11-30")).toBe("30-11-2026");
    expect(fromEvdsDate("30-11-2026")).toBe("2026-11-30");
  });

  it("parses string, number, null and junk values", () => {
    const body = {
      items: [
        { Tarih: "03-01-2005", TP_DK_USD_A: "1.35" },
        { Tarih: "04-01-2005", TP_DK_USD_A: 1.36 },
        { Tarih: "08-01-2005", TP_DK_USD_A: null },
        { Tarih: "09-01-2005", TP_DK_USD_A: "  " },
        { Tarih: "10-01-2005", TP_DK_USD_A: "n/a" },
        { Tarih: "2005-01-11", TP_DK_USD_A: "1.4" },
      ],
    };
    const items = parseSeriesItems(body, "TP.DK.USD.A")!;
    expect(items.map((i) => i.value)).toEqual([1.35, 1.36, null, null, Number.NaN, 1.4]);
    expect(items.map((i) => i.date)).toEqual(["2005-01-03", "2005-01-04", "2005-01-08", "2005-01-09", "2005-01-10", null]);
    expect(parseSeriesItems({}, "TP.DK.USD.A")).toBeNull();
    expect(parseSeriesItems(null, "TP.DK.USD.A")).toBeNull();
  });
});

describe("fetchEvdsSeries", () => {
  it("returns direct records from the fixture, sending the key only in the header", async () => {
    const f = fixtureFetch();
    const res = await fetchEvdsSeries("USD", deps(f.fetch));
    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;
    expect(res.records.length).toBe(5);
    expect(res.records[0]).toEqual({
      pair: "USD/TRY",
      date: "2026-11-23",
      value: 42.4012,
      source: "TCMB_EVDS",
      method: "direct",
      series: "TP.DK.USD.A",
    });
    expect(f.calls).toHaveLength(1);
    expect(f.calls[0]!.headers).toEqual({ key: KEY });
    expect(f.calls[0]!.url).not.toContain(KEY);
    expect(f.calls[0]!.url).toContain("startDate=01-01-2005");
  });

  it("drops records before 2005-01-01 silently", async () => {
    const f = fixtureFetch(() => ({
      items: [{ Tarih: "31-12-2004", TP_DK_USD_A: "1.34" }, { Tarih: "03-01-2005", TP_DK_USD_A: "1.35" }],
    }));
    const res = await fetchEvdsSeries("USD", deps(f.fetch));
    expect(res).toMatchObject({ status: "ok", records: [{ date: "2005-01-03", value: 1.35 }] });
    if (res.status === "ok") expect(res.records.every((r) => r.date >= FIRST_DATE)).toBe(true);
  });

  it("applies the unit multiplier before returning (unit 100, raw 1234 → 12.34)", async () => {
    units.overrides = { KZT: 100 };
    const f = fixtureFetch(() => ({ items: [{ Tarih: "03-01-2005", TP_DK_KZT_A: "1234" }] }));
    const res = await fetchEvdsSeries("KZT", deps(f.fetch));
    expect(res).toMatchObject({ status: "ok", records: [{ pair: "KZT/TRY", value: 12.34 }] });
  });

  it("is unavailable on a network error, timeout, HTTP error, non-JSON or unexpected body", async () => {
    const cases: (typeof fetch)[] = [
      (async () => {
        throw new TypeError("fetch failed");
      }) as typeof fetch,
      (async () => {
        throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      }) as typeof fetch,
      (async () => new Response("down", { status: 503 })) as typeof fetch,
      (async () => new Response("<html>maintenance</html>")) as typeof fetch,
      (async () => Response.json({ error: "x" })) as typeof fetch,
    ];
    for (const f of cases) {
      const res = await fetchEvdsSeries("USD", deps(f));
      expect(res.status).toBe("unavailable");
      if (res.status === "unavailable") {
        expect(res.reason).toMatch(/^USD: /);
        expect(res.reason).not.toContain(KEY);
      }
    }
  });

  it("treats 4xx as a failure (thrown, status named, no key), not as unavailable", async () => {
    for (const status of [401, 403, 404]) {
      const f = (async () => new Response("no", { status })) as typeof fetch;
      const err = await fetchEvdsSeries("USD", deps(f)).then(
        () => null,
        (e: Error) => e,
      );
      expect(err?.message).toMatch(new RegExp(`^USD: HTTP ${status} for `));
      expect(err?.message).not.toContain(KEY);
    }
  });

  it("is unavailable when EVDS answers 200 with no usable values or empty items", async () => {
    for (const items of [[], [{ Tarih: "27-11-2026", TP_DK_USD_A: null }, { Tarih: "28-11-2026", TP_DK_USD_A: " " }]]) {
      const res = await fetchEvdsSeries("USD", deps(fixtureFetch(() => ({ totalCount: items.length, items })).fetch));
      expect(res).toEqual({ status: "unavailable", reason: "USD: EVDS returned no values" });
    }
  });

  it("is unavailable on a truncated response (totalCount above items received)", async () => {
    const f = fixtureFetch((_, body) => ({ ...body, totalCount: body.items.length + 1 }));
    expect(await fetchEvdsSeries("USD", deps(f.fetch))).toMatchObject({ status: "unavailable", reason: expect.stringMatching(/truncated response/) });
  });

  it("rounds stored values to 6 decimal places", async () => {
    units.overrides = { KZT: 3 };
    const f = fixtureFetch(() => ({ items: [{ Tarih: "03-01-2005", TP_DK_KZT_A: "1" }] }));
    expect(await fetchEvdsSeries("KZT", deps(f.fetch))).toMatchObject({ records: [{ value: 0.333333 }] });
    expect(roundValue(0.1 + 0.2)).toBe(0.3);
    expect(Number.isNaN(roundValue(Number.NaN))).toBe(true);
  });

  it("refuses an unverified series before fetching", async () => {
    units.verified = false;
    const f = fixtureFetch();
    await expect(fetchEvdsSeries("USD", deps(f.fetch))).rejects.toThrow(/not verified/);
    expect(f.calls).toHaveLength(0);
  });
});
