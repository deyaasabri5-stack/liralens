import { describe, expect, it } from "vitest";
import { MIN_REPEAT_SERIES, bulletinDateMap, toBulletinDates } from "../../pipeline/bulletin-dates";

/** EVDS rows as `[date, value]` pairs → records. */
const rows = (pair: string, list: [string, number][]) => list.map(([date, value]) => ({ pair, date, value }));
const series = (entries: Record<string, [string, number][]>) => new Map(Object.entries(entries).map(([p, l]) => [p, rows(p, l)]));
const FROM = () => "2005-01-01";

describe("bulletinDateMap / toBulletinDates (EVDS date → TCMB bulletin date)", () => {
  it("ordinary days and Friday → Monday: each EVDS row moves to the EVDS row before it (archive check 2026-12-08)", () => {
    // Bulletins 03.12 (50.7936), Fri 04.12 (50.8084) and Mon 07.12.2026 (50.9287) are EVDS 04-12, 07-12 and 08-12.
    const s = series({
      "USD/TRY": [["2026-12-03", 50.7677], ["2026-12-04", 50.7936], ["2026-12-07", 50.8084], ["2026-12-08", 50.9287]],
      "EUR/TRY": [["2026-12-03", 54.9], ["2026-12-04", 54.95], ["2026-12-07", 54.9925], ["2026-12-08", 54.8849]],
    });
    const out = toBulletinDates(s, FROM, "2026-12-08");
    expect(out.get("USD/TRY")).toEqual(rows("USD/TRY", [["2026-12-03", 50.7936], ["2026-12-04", 50.8084], ["2026-12-07", 50.9287]]));
    expect(out.get("EUR/TRY")!.map((r) => r.date)).toEqual(["2026-12-03", "2026-12-04", "2026-12-07"]);
  });

  it("a half-day eve has no bulletin: the eve row carries the day before, the repeated post-holiday row is dropped", () => {
    // Bulletin 18.03.2026 = EVDS 19-03 (eve) = EVDS 23-03; bulletin 23.03.2026 = EVDS 24-03; no bulletin dated 19.03.
    const s = series({
      "USD/TRY": [["2026-03-18", 44.1207], ["2026-03-19", 44.1325], ["2026-03-23", 44.1325], ["2026-03-24", 44.2435]],
      "EUR/TRY": [["2026-03-18", 50.7521], ["2026-03-19", 50.9193], ["2026-03-23", 50.9193], ["2026-03-24", 50.9722]],
      "GBP/TRY": [["2026-03-18", 58.6556], ["2026-03-19", 58.8504], ["2026-03-23", 58.8504], ["2026-03-24", 58.7276]],
    });
    const map = bulletinDateMap(s);
    expect(map.get("2026-03-19")).toBe("2026-03-18");
    expect(map.get("2026-03-23")).toBeNull();
    expect(map.get("2026-03-24")).toBe("2026-03-23");
    const usd = toBulletinDates(s, FROM, "2026-12-31").get("USD/TRY")!;
    expect(usd.map((r) => [r.date, r.value])).toEqual([["2026-03-18", 44.1325], ["2026-03-23", 44.2435]]);
  });

  it("one unchanged series is not a repeat: consecutive bulletins can share a USD value (17 and 18 Oct 2022)", () => {
    // Bulletins 18.10.2022 and 19.10.2022 both exist; USD 18.5663 in the first, EVDS 19-10 repeats it by chance.
    const s = series({
      "USD/TRY": [["2022-10-18", 18.5663], ["2022-10-19", 18.5663], ["2022-10-20", 18.5661]],
      "EUR/TRY": [["2022-10-18", 18.3], ["2022-10-19", 18.25], ["2022-10-20", 18.2]],
    });
    expect(bulletinDateMap(s).get("2022-10-19")).toBe("2022-10-18");
  });

  it(`a repeat needs at least ${MIN_REPEAT_SERIES} series compared`, () => {
    const one = series({ "USD/TRY": [["2026-03-19", 44.1325], ["2026-03-23", 44.1325]] });
    expect(bulletinDateMap(one).get("2026-03-23")).toBe("2026-03-19");
  });

  it("uses every series' dates: a series' first row takes the date of the row before it in any series", () => {
    // KZT first appears in EVDS on 03-11-2025, which is the bulletin of Fri 31.10.2025 (KZT 0.07861).
    const s = series({
      "USD/TRY": [["2025-10-31", 41.9], ["2025-11-03", 41.8922]],
      "KZT/TRY": [["2025-11-03", 0.07861]],
    });
    expect(toBulletinDates(s, FROM, "2026-01-01").get("KZT/TRY")).toEqual(rows("KZT/TRY", [["2025-10-31", 0.07861]]));
  });

  it("drops the first row (bulletin date unknown), those before `from(pair)` and any after today", () => {
    const s = series({
      "USD/TRY": [["2004-12-31", 1.3363], ["2005-01-03", 1.3383], ["2005-01-04", 1.34]],
      "QAR/TRY": [["2004-12-31", 0], ["2005-01-04", 1.2]],
    });
    const out = toBulletinDates(s, (p) => (p === "QAR/TRY" ? "2005-01-04" : "2005-01-01"), "2005-01-03");
    // USD: 2004-12-31 has no row before it; EVDS 2005-01-03 is bulletin 2004-12-31 (< 2005-01-01);
    // EVDS 2005-01-04 is bulletin 2005-01-03.
    expect(out.get("USD/TRY")).toEqual(rows("USD/TRY", [["2005-01-03", 1.34]]));
    // QAR: its 2005-01-04 row is bulletin 2005-01-03, before its own start.
    expect(out.get("QAR/TRY")).toEqual([]);
    // A bulletin dated after today is never kept.
    expect(toBulletinDates(s, FROM, "2005-01-02").get("USD/TRY")).toEqual([]);
  });

  it("keeps a record with an unreadable date unchanged (validation reports it) and keeps duplicates (validation rejects them)", () => {
    const s = series({
      "USD/TRY": [["2026-12-03", 1], ["not-a-date", 2], ["2026-12-04", 3], ["2026-12-04", 4]],
    });
    expect(toBulletinDates(s, FROM, "2026-12-31").get("USD/TRY")!.map((r) => r.date)).toEqual(["not-a-date", "2026-12-03", "2026-12-03"]);
  });
});
