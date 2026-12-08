import { beforeEach, describe, expect, it, vi } from "vitest";
import { EVDS_BASE_URL } from "../../pipeline/config";
import { dataUrl, dateChunks, fromEvdsDate, parseSeriesItems, toEvdsDate } from "../../pipeline/evds";
import { FIRST_DATE } from "../../pipeline/config";
import { addDays, bulletinStart, fetchEvdsSeries, roundValue } from "../../pipeline/fetch-evds";
import { EVDS_LOOKAHEAD_DAYS, EVDS_LOOKBACK_DAYS } from "../../pipeline/config";
import { fixtureFetch } from "./pipeline-helpers";

const units = vi.hoisted(() => ({ overrides: {} as Record<string, number>, verified: true }));

vi.mock("../../src/lib/currencies.ts", async (importOriginal) => {
  const orig = await importOriginal<typeof import("../../src/lib/currencies.ts")>();
  return {
    ...orig,
    assertVerifiedSeries: (code: string) => {
      const series = orig.byCode(code)?.evdsSeries;
      if (!series) throw new Error(`${code} has no EVDS series`);
      if (!units.verified) {
        return orig.assertVerifiedSeries(code, (c) => {
          const cur = orig.byCode(c);
          return cur?.evdsSeries ? { ...cur, evdsSeries: { ...cur.evdsSeries, verified: false } } : cur;
        });
      }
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
    // EVDS dates as recorded (23..27 and 30 Nov; weekends come with no value).
    expect(res.records.length).toBe(6);
    // The recorded EVDS answer (tests/fixtures/evds/README.md): "50.40280000" for 23-11-2026.
    expect(res.records[0]).toEqual({
      pair: "USD/TRY",
      date: "2026-11-23",
      value: 50.4028,
      source: "TCMB_EVDS",
      method: "direct",
      series: "TP.DK.USD.A",
    });
    // From EVDS_LOOKBACK_DAYS before 2005-01-01 to EVDS_LOOKAHEAD_DAYS after today, in ranges under
    // the 1000-row cap, oldest first: the run needs the EVDS row before the first kept one, and the
    // row after today that holds today's bulletin (bulletin-dates.ts).
    const ranges = dateChunks("2004-12-22", "2026-12-14");
    expect(addDays(FIRST_DATE, -EVDS_LOOKBACK_DAYS)).toBe("2004-12-22");
    expect(addDays("2026-11-30", EVDS_LOOKAHEAD_DAYS)).toBe("2026-12-14");
    expect(f.calls).toHaveLength(ranges.length);
    expect(f.calls.map((c) => c.url)).toEqual(ranges.map(([a, b]) => dataUrl("TP.DK.USD.A", a, b)));
    for (const c of f.calls) {
      expect(c.headers).toEqual({ key: KEY });
      expect(c.url).not.toContain(KEY);
    }
    expect(f.calls[0]!.url).toContain("startDate=22-12-2004");
    expect(f.calls.at(-1)!.url).toContain("endDate=14-12-2026");
  });

  it("keeps EVDS dates, the look-back rows included (the run moves them to bulletin dates and drops pre-2005 ones)", async () => {
    const f = (async (input: string | URL | Request) =>
      Response.json(
        String(input).includes("startDate=22-12-2004")
          ? { items: [{ Tarih: "31-12-2004", TP_DK_USD_A: "1.34" }, { Tarih: "03-01-2005", TP_DK_USD_A: "1.35" }] }
          : { items: [] },
      )) as typeof fetch;
    const res = await fetchEvdsSeries("USD", deps(f));
    expect(res).toMatchObject({ status: "ok", records: [{ date: "2004-12-31", value: 1.34 }, { date: "2005-01-03", value: 1.35 }] });
  });

  it("bulletinStart: FIRST_DATE, or the series' later `since` bulletin date (QAR 2018-06-29, AED 2021-12-21)", () => {
    expect(bulletinStart("USD")).toBe(FIRST_DATE);
    expect(bulletinStart("QAR")).toBe("2018-06-29");
    expect(bulletinStart("AED")).toBe("2021-12-21");
  });

  it("returns every EVDS row with a value, the stray QAR 0 included (dropped later by `since`)", async () => {
    const f = (async (input: string | URL | Request) => {
      const url = String(input);
      const items = [
        { Tarih: "19-08-2013", TP_DK_QAR_A: "0.00000000" },
        { Tarih: "02-07-2018", TP_DK_QAR_A: "1.24560000" },
      ].filter((i) => {
        const d = i.Tarih.split("-").reverse().join("-");
        const [, s1, s2, s3] = /startDate=(\d{2})-(\d{2})-(\d{4})/.exec(url)!;
        const [, e1, e2, e3] = /endDate=(\d{2})-(\d{2})-(\d{4})/.exec(url)!;
        return d >= `${s3}-${s2}-${s1}` && d <= `${e3}-${e2}-${e1}`;
      });
      return Response.json({ totalCount: items.length, items });
    }) as typeof fetch;
    expect(await fetchEvdsSeries("QAR", deps(f))).toEqual({
      status: "ok",
      records: [
        { pair: "QAR/TRY", date: "2013-08-19", value: 0, source: "TCMB_EVDS", method: "direct", series: "TP.DK.QAR.A" },
        { pair: "QAR/TRY", date: "2018-07-02", value: 1.2456, source: "TCMB_EVDS", method: "direct", series: "TP.DK.QAR.A" },
      ],
    });
  });

  it("gets the whole history past the EVDS 1000-row cap, nothing lost or repeated", async () => {
    // A fake EVDS with one row per calendar day that, like EVDS3, sends only the LAST 1000 rows of a
    // longer range with totalCount 1000.
    const capped = (async (input: string | URL | Request) => {
      const url = String(input);
      const iso = (m: RegExpExecArray) => `${m[3]}-${m[2]}-${m[1]}`;
      let d = iso(/startDate=(\d{2})-(\d{2})-(\d{4})/.exec(url)!);
      const end = iso(/endDate=(\d{2})-(\d{2})-(\d{4})/.exec(url)!);
      const items: Record<string, unknown>[] = [];
      while (d <= end) {
        items.push({ Tarih: toEvdsDate(d), TP_DK_USD_A: "1.5" });
        d = new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
      }
      const kept = items.slice(-1000);
      return Response.json({ totalCount: kept.length, items: kept });
    }) as typeof fetch;
    const res = await fetchEvdsSeries("USD", deps(capped));
    expect(res.status).toBe("ok");
    if (res.status !== "ok") return;
    const days = (Date.parse("2026-12-14") - Date.parse("2004-12-22")) / 86_400_000 + 1;
    expect(res.records).toHaveLength(days);
    expect(new Set(res.records.map((r) => r.date)).size).toBe(days);
    expect(res.records[0]!.date).toBe("2004-12-22");
    expect(res.records.at(-1)!.date).toBe("2026-12-14");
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
