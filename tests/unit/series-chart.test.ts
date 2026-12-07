import { describe, expect, it, vi } from "vitest";
import {
  POLICY_GAP_DAYS,
  highest,
  isChartSeries,
  isGap,
  seriesAnnouncement,
  seriesCaption,
  seriesChartName,
  seriesCurve,
  seriesKeysNote,
  seriesLabel,
  seriesName,
  seriesSegments,
  seriesStepIndex,
  seriesSummary,
  seriesTable,
  seriesTableRows,
  seriesWindow,
  yearEarlier,
  type SeriesPoint,
} from "../../src/components/charts/series";
import { minusMonths } from "../../src/components/charts/range";

// Story 6.5: the pure helpers of the Learn charts (SeriesChart), with made-up series only.
// The draw module may only be loaded with import() (scripts/lint.mjs, AD-9), here as in the browser.
const { loadSeries } = await import("../../src/components/charts/series-chart-draw");

const TUIK = "TÜİK via TCMB EVDS";
const TCMB = "TCMB EVDS";
const TUIK_TR = "TÜİK (TCMB EVDS üzerinden)";
const cpi = (date: string, value: number): SeriesPoint => ({ date, value, source: "TUIK_EVDS" });
const policy = (date: string, value: number): SeriesPoint => ({ date, value, source: "TCMB_EVDS" });

/** Monthly CPI Observations from `first` (YYYY-MM-01), one per month, with the given values. */
function monthly(first: string, values: readonly number[]): SeriesPoint[] {
  return values.map((v, i) => cpi(minusMonths(first, -i), v));
}

/** 14 months, Oct 2025 – Nov 2026: Nov 2025 is the year-earlier month of Nov 2026. */
const CPI_14 = monthly("2025-10-01", [33, 31, 30, 27.5, 25, 22.5, 20, 17.5, 15, 12.5, 10, 12.5, 15, 47.1]);
/** The fixture's 12 months, Dec 2025 – Nov 2026: no year-earlier month. */
const CPI_12 = monthly("2025-12-01", [30, 27.5, 25, 22.5, 20, 17.5, 15, 12.5, 10, 12.5, 15, 17.5]);
/** Decision dates of a policy rate. */
const POLICY = [
  policy("2025-06-11", 20),
  policy("2025-12-11", 10),
  policy("2026-07-23", 17.5),
  policy("2026-11-27", 12.5),
];

describe("series names and the build-time frame texts", () => {
  it("names the official series only", () => {
    expect(isChartSeries("cpi-yoy")).toBe(true);
    expect(isChartSeries("policy-rate")).toBe(true);
    expect(isChartSeries("survey-usd-try")).toBe(false);
    expect(isChartSeries("USD")).toBe(false);
    expect(seriesName("cpi-yoy", "en")).toBe("Annual consumer price inflation");
    expect(seriesName("policy-rate", "en")).toBe("TCMB policy rate");
    expect(seriesName("cpi-yoy", "tr")).toBe("Yıllık tüketici enflasyonu");
    expect(seriesName("policy-rate", "tr")).toBe("TCMB politika faizi");
  });

  it("names the plot with the series and range", () => {
    expect(seriesChartName("cpi-yoy", "all", "en")).toBe("Annual consumer price inflation chart, all data");
    expect(seriesChartName("policy-rate", "1y", "en")).toBe("TCMB policy rate chart, past year");
    expect(seriesChartName("policy-rate", "5y", "tr")).toBe("TCMB politika faizi grafiği, son 5 yıl");
  });

  it("has a keyboard note in months for CPI and in values for the policy rate", () => {
    expect(seriesKeysNote("cpi-yoy", "en")).toContain("← → previous or next month");
    expect(seriesKeysNote("cpi-yoy", "en")).toContain("Page Up / Page Down one year back or forward");
    expect(seriesKeysNote("policy-rate", "en")).toContain("← → previous or next value");
    expect(seriesKeysNote("cpi-yoy", "tr")).toContain("bir yıl geri veya ileri");
    expect(seriesKeysNote("policy-rate", "en")).toContain("Esc hide the label");
  });
});

describe("seriesWindow (D2)", () => {
  it("takes the span back from the latest Observation, inclusive", () => {
    const y = seriesWindow(CPI_14, "1y");
    expect([y.start, y.end, y.records.length]).toEqual(["2025-11-01", "2026-11-01", 13]);
    const m = seriesWindow(CPI_14, "1m");
    expect(m.records.map((r) => r.date)).toEqual(["2026-10-01", "2026-11-01"]);
    // Never before the earliest Observation.
    expect(seriesWindow(CPI_14, "5y")).toMatchObject({ start: "2025-10-01", end: "2026-11-01" });
    expect(seriesWindow(CPI_14, "5y").records).toHaveLength(14);
    expect(seriesWindow(CPI_14, "all").records).toEqual(CPI_14);
  });

  it("clamps the day to the month end and handles one and no Observation", () => {
    const w = seriesWindow([policy("2026-01-30", 10), policy("2026-02-28", 11), policy("2026-03-31", 12)], "1m");
    expect(w.start).toBe("2026-02-28");
    expect(w.records.map((r) => r.date)).toEqual(["2026-02-28", "2026-03-31"]);
    expect(seriesWindow([cpi("2026-10-01", 47.1)], "1y")).toEqual({ records: [cpi("2026-10-01", 47.1)], start: "2026-10-01", end: "2026-10-01" });
    expect(seriesWindow([], "all")).toEqual({ records: [], start: null, end: null });
  });
});

describe("seriesSegments and the line shape (D3)", () => {
  it("breaks CPI where a month is missing; consecutive months stay joined", () => {
    expect(seriesSegments(CPI_14, "cpi-yoy")).toHaveLength(1);
    const gap = [cpi("2026-01-01", 1), cpi("2026-02-01", 2), cpi("2026-04-01", 4), cpi("2026-05-01", 5)];
    expect(seriesSegments(gap, "cpi-yoy").map((s) => s.map((r) => r.date))).toEqual([
      ["2026-01-01", "2026-02-01"],
      ["2026-04-01", "2026-05-01"],
    ]);
    // Across a year end.
    expect(isGap("cpi-yoy", "2025-12-01", "2026-01-01")).toBe(false);
    expect(isGap("cpi-yoy", "2025-12-01", "2026-02-01")).toBe(true);
  });

  it("breaks the policy rate only where decisions are more than 400 days apart", () => {
    expect(POLICY_GAP_DAYS).toBe(400);
    expect(seriesSegments(POLICY, "policy-rate")).toHaveLength(1);
    // 2024-01-01 → 2025-02-04 is exactly 400 days (2024 is a leap year): joined; 401 days: broken.
    expect(isGap("policy-rate", "2024-01-01", "2025-02-04")).toBe(false);
    expect(isGap("policy-rate", "2024-01-01", "2025-02-05")).toBe(true);
    const segments = seriesSegments([policy("2023-01-01", 9), policy("2024-01-01", 8), policy("2025-03-01", 7)], "policy-rate");
    expect(segments.map((s) => s.length)).toEqual([2, 1]);
  });

  it("draws CPI straight and the policy rate as a step after each decision", () => {
    expect(seriesCurve("cpi-yoy")).toBe("linear");
    expect(seriesCurve("policy-rate")).toBe("step-after");
  });

  it("adds nothing: every point of every segment is an Observation", () => {
    const gap = [cpi("2026-01-01", 1), cpi("2026-03-01", 3)];
    expect(seriesSegments(gap, "cpi-yoy").flat()).toEqual(gap);
    expect(seriesSegments([], "cpi-yoy")).toEqual([]);
  });
});

describe("seriesTableRows and seriesTable (D4)", () => {
  it("lists one row per month with data (its last Observation), oldest first; empty months skipped", () => {
    const records = [policy("2026-01-05", 10), policy("2026-01-22", 12.5), policy("2026-03-12", 15)];
    expect(seriesTableRows(records).map((r) => r.date)).toEqual(["2026-01-22", "2026-03-12"]);
    const gap = [cpi("2026-01-01", 1), cpi("2026-02-01", 2), cpi("2026-04-01", 4)];
    expect(seriesTableRows(gap)).toEqual(gap);
    expect(seriesTableRows([])).toEqual([]);
  });

  it("names series, range and source in the caption; month and value per row", () => {
    const records = [policy("2026-01-05", 10), policy("2026-01-22", 12.5), policy("2026-03-12", 15)];
    expect(seriesTable(records, "policy-rate", "all", "en")).toEqual({
      caption: "TCMB policy rate, all data: rate decisions, the last one in each month with a decision. Source: TCMB EVDS.",
      headers: ["Month", "Value"],
      rows: [
        ["Jan 2026", "12.5%"],
        ["Mar 2026", "15.0%"],
      ],
    });
    expect(seriesTable(CPI_12, "cpi-yoy", "1y", "tr")).toMatchObject({
      caption: "Yıllık tüketici enflasyonu, son bir yıl: her ayın son değeri. Kaynak: TÜİK (TCMB EVDS üzerinden).",
      headers: ["Ay", "Değer"],
    });
    expect(seriesTable(CPI_12, "cpi-yoy", "1y", "tr").rows[0]).toEqual(["Ara 2025", "%30,0"]);
    expect(seriesTable(CPI_12, "cpi-yoy", "1y", "en").caption).toBe(
      "Annual consumer price inflation, past year: last value of each month. Source: TÜİK via TCMB EVDS.",
    );
    expect(seriesTable(records, "policy-rate", "1y", "tr").caption).toBe(
      "TCMB politika faizi, son bir yıl: faiz kararları, karar olan her ayın son kararı. Kaynak: TCMB EVDS.",
    );
    expect(() => seriesTable([], "cpi-yoy", "all", "en")).toThrow(RangeError);
  });
});

describe("seriesCaption", () => {
  it('is "{source} · {latest month}", or null with no Observation', () => {
    expect(seriesCaption(CPI_12, "en")).toBe("TÜİK via TCMB EVDS · Nov 2026");
    expect(seriesCaption(CPI_12, "tr")).toBe("TÜİK (TCMB EVDS üzerinden) · Kas 2026");
    expect(seriesCaption(POLICY, "en")).toBe("TCMB EVDS · Nov 2026");
    expect(seriesCaption([], "en")).toBeNull();
  });
});

describe("seriesSummary (D5)", () => {
  it("states the latest value, the value a year earlier and the highest in range (≥ 13 months)", () => {
    expect(seriesSummary(CPI_14, CPI_14, "cpi-yoy", "en")).toBe(
      "Latest value: 47.1% in Nov 2026. A year earlier, in Nov 2025: 31.0%. Highest in this range: 47.1% in Nov 2026.",
    );
    expect(seriesSummary(CPI_14, CPI_14, "cpi-yoy", "tr")).toBe(
      "Son değer: %47,1 (Kas 2026). Bir yıl önce (Kas 2025): %31,0. Bu aralıktaki en yüksek değer: %47,1 (Kas 2026).",
    );
  });

  it("omits the year-earlier sentence when that month has no Observation (12 months, or a gap)", () => {
    expect(seriesSummary(CPI_12, CPI_12, "cpi-yoy", "en")).toBe("Latest value: 17.5% in Nov 2026. Highest in this range: 30.0% in Dec 2025.");
    const gap = CPI_14.filter((r) => r.date !== "2025-11-01");
    expect(seriesSummary(gap, gap, "cpi-yoy", "en")).not.toContain("A year earlier");
  });

  it("takes the earliest month of a tied highest value", () => {
    const tie = monthly("2026-01-01", [5, 9, 3, 9, 4]);
    expect(highest(tie).date).toBe("2026-02-01");
    expect(seriesSummary(tie, tie, "cpi-yoy", "en")).toBe("Latest value: 4.0% in May 2026. Highest in this range: 9.0% in Feb 2026.");
  });

  it("reads the year-earlier value from the whole file; the highest only from the range", () => {
    const view = seriesWindow(CPI_14, "1m").records;
    expect(seriesSummary(view, CPI_14, "cpi-yoy", "en")).toBe(
      "Latest value: 47.1% in Nov 2026. A year earlier, in Nov 2025: 31.0%. Highest in this range: 47.1% in Nov 2026.",
    );
    const older = monthly("2025-10-01", [99, 31, 30, 27.5, 25, 22.5, 20, 17.5, 15, 12.5, 10, 12.5, 15, 47.1]);
    expect(seriesSummary(seriesWindow(older, "1y").records, older, "cpi-yoy", "en")).toContain("Highest in this range: 47.1% in Nov 2026.");
  });

  it("gives the policy rate in force a year earlier (the last decision on or before that date)", () => {
    expect(yearEarlier(POLICY, POLICY[3]!, "policy-rate")).toEqual({ date: "2025-11-27", value: 20 });
    expect(seriesSummary(POLICY, POLICY, "policy-rate", "en")).toBe(
      "Latest value: 12.5% in Nov 2026. A year earlier, in Nov 2025: 20.0%. Highest in this range: 20.0% in Jun 2025.",
    );
    // No decision on or before the date a year earlier: the sentence is omitted.
    const recent = POLICY.slice(1);
    expect(yearEarlier(recent, recent[2]!, "policy-rate")).toBeNull();
    expect(seriesSummary(recent, recent, "policy-rate", "en")).toBe("Latest value: 12.5% in Nov 2026. Highest in this range: 17.5% in Jul 2026.");
    // A decision more than 400 days before that date lies across a gap the line breaks at: not "in force".
    const gapped = [policy("2024-01-01", 30), policy("2026-11-27", 9)];
    expect(yearEarlier(gapped, gapped[1]!, "policy-rate")).toBeNull();
    expect(seriesSummary(gapped, gapped, "policy-rate", "en")).not.toContain("A year earlier");
    // Exactly 400 days before the date (2024-10-23 → 2025-11-27) is still in force.
    const edge = [policy("2024-10-23", 30), policy("2026-11-27", 9)];
    expect(yearEarlier(edge, edge[1]!, "policy-rate")).toEqual({ date: "2025-11-27", value: 30 });
    // A decision on that very date counts.
    const exact = [policy("2025-11-27", 8), policy("2026-11-27", 9)];
    expect(yearEarlier(exact, exact[1]!, "policy-rate")).toEqual({ date: "2025-11-27", value: 8 });
  });

  it("has its own sentence for one Observation and for none", () => {
    expect(seriesSummary([cpi("2026-10-01", 47.1)], [cpi("2026-10-01", 47.1)], "cpi-yoy", "en")).toBe("One value in this range: 47.1% in Oct 2026.");
    expect(seriesSummary([cpi("2026-10-01", 47.1)], [cpi("2026-10-01", 47.1)], "cpi-yoy", "tr")).toBe("Bu aralıkta tek bir değer var: %47,1 (Eki 2026).");
    expect(seriesSummary([], [], "cpi-yoy", "en")).toBe("No data yet for this chart.");
    expect(seriesSummary([], [], "policy-rate", "tr")).toBe("Bu grafik için henüz veri yok.");
  });

  it("uses neutral words and never forecasts", () => {
    const all = [seriesSummary(CPI_14, CPI_14, "cpi-yoy", "en"), seriesSummary(POLICY, POLICY, "policy-rate", "en")].join(" ");
    expect(all).not.toMatch(/\b(will|expect|forecast|surge|plunge|soar|crash|predict)/i);
  });
});

describe("seriesStepIndex (D6)", () => {
  const months = monthly("2024-01-01", Array.from({ length: 35 }, (_, i) => i)); // Jan 2024 – Nov 2026
  const at = (date: string) => months.findIndex((r) => r.date === date);

  it("places on the last Observation first; ← → step one; Home/End go to the ends; clamped", () => {
    expect(seriesStepIndex(months, null, "ArrowLeft")).toBe(34);
    expect(seriesStepIndex(months, 5, "ArrowLeft")).toBe(4);
    expect(seriesStepIndex(months, 5, "ArrowRight")).toBe(6);
    expect(seriesStepIndex(months, 0, "ArrowLeft")).toBe(0);
    expect(seriesStepIndex(months, 34, "ArrowRight")).toBe(34);
    expect(seriesStepIndex(months, 10, "Home")).toBe(0);
    expect(seriesStepIndex(months, 10, "End")).toBe(34);
    expect(() => seriesStepIndex([], null, "End")).toThrow(RangeError);
  });

  it("PageUp / PageDown move one year, clamped to the ends", () => {
    expect(seriesStepIndex(months, at("2026-11-01"), "PageUp")).toBe(at("2025-11-01"));
    expect(seriesStepIndex(months, at("2024-06-01"), "PageUp")).toBe(0);
    expect(seriesStepIndex(months, 0, "PageDown")).toBe(at("2025-01-01"));
    expect(seriesStepIndex(months, at("2026-03-01"), "PageDown")).toBe(34);
  });

  it("over a gap: the last on or before (PageUp), the first on or after (PageDown)", () => {
    const gap = [cpi("2025-01-01", 1), cpi("2025-03-01", 3), cpi("2026-02-01", 14), cpi("2026-04-01", 16)];
    expect(seriesStepIndex(gap, 3, "PageUp")).toBe(1);
    expect(seriesStepIndex(gap, 0, "PageDown")).toBe(2);
  });

  it("steps decision dates by a year", () => {
    const decisions = [policy("2025-01-23", 1), policy("2025-03-06", 2), policy("2025-12-11", 3), policy("2026-01-22", 4), policy("2026-11-27", 5)];
    expect(seriesStepIndex(decisions, 4, "PageUp")).toBe(1);
    expect(seriesStepIndex(decisions, 1, "PageDown")).toBe(4);
  });
});

describe("crosshair label and announcement (D7)", () => {
  it("announces date, value in words and source", () => {
    expect(seriesAnnouncement(cpi("2026-10-01", 47.1), "cpi-yoy", "en")).toBe("Oct 2026, 47.1 percent, source TÜİK via TCMB EVDS");
    expect(seriesAnnouncement(cpi("2026-10-01", 47.1), "cpi-yoy", "tr")).toBe("Eki 2026, yüzde 47,1, kaynak TÜİK (TCMB EVDS üzerinden)");
    expect(seriesAnnouncement(policy("2026-11-27", 10), "policy-rate", "en")).toBe("27 Nov 2026, 10.0 percent, source TCMB EVDS");
    expect(seriesAnnouncement(policy("2026-11-27", 10), "policy-rate", "tr")).toBe("27 Kasım 2026, yüzde 10,0, kaynak TCMB EVDS");
  });

  it("labels the point with date, value and source", () => {
    expect(seriesLabel(cpi("2026-10-01", 47.1), "cpi-yoy", "en")).toEqual(["Oct 2026", "47.1%", TUIK]);
    expect(seriesLabel(cpi("2026-10-01", 47.1), "cpi-yoy", "tr")).toEqual(["Eki 2026", "%47,1", TUIK_TR]);
    expect(seriesLabel(policy("2026-11-27", 10), "policy-rate", "tr")).toEqual(["27 Kasım 2026", "%10,0", TCMB]);
  });
});

describe("loadSeries", () => {
  const URL = "/data/series/cpi-yoy.json";
  const FILE = [
    { series: "cpi-yoy", date: "2026-10-01", value: 47.1, unit: "percent", source: "TUIK_EVDS", sourceLabel: TUIK },
    { series: "cpi-yoy", date: "2026-11-01", value: 45, unit: "percent", source: "TUIK_EVDS", sourceLabel: TUIK },
  ];
  const respond = (body: string, status = 200) => vi.fn(async () => new Response(body, { status })) as unknown as typeof fetch;

  it("fetches and validates the file; an empty file is valid", async () => {
    const fetchImpl = respond(JSON.stringify(FILE));
    await expect(loadSeries(URL, "cpi-yoy", fetchImpl)).resolves.toEqual(FILE);
    expect(fetchImpl).toHaveBeenCalledWith(URL);
    await expect(loadSeries(URL, "cpi-yoy", respond("[]"))).resolves.toEqual([]);
  });

  it("throws on a non-OK status, invalid JSON, a schema failure or another series", async () => {
    await expect(loadSeries(URL, "cpi-yoy", respond("Not found", 404))).rejects.toThrow(/HTTP 404/);
    await expect(loadSeries(URL, "cpi-yoy", respond("[{"))).rejects.toThrow();
    await expect(loadSeries(URL, "cpi-yoy", respond('[{"series":"cpi-yoy"}]'))).rejects.toThrow(/SeriesFile/);
    await expect(loadSeries(URL, "policy-rate", respond(JSON.stringify(FILE)))).rejects.toThrow(/holds cpi-yoy, not policy-rate/);
    const offline = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    await expect(loadSeries(URL, "cpi-yoy", offline)).rejects.toThrow(/Failed to fetch/);
  });
});
