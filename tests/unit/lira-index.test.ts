// The Turkish lira page and its strength index (follow-up of 2026-12-08): the index math
// (src/lib/analytics/liraIndex.ts), the build-time view (src/lib/lira-view.ts), the index wording of
// the chart's summary, table and crosshair, the route, the nav and Home's link.
import { describe, expect, it } from "vitest";
import { crosshairAnnouncement, crosshairLabel } from "../../src/components/charts/crosshair";
import { formatChartValue } from "../../src/components/charts/kind";
import { chartName, chartSummary } from "../../src/components/charts/summary";
import { chartTable } from "../../src/components/charts/table";
import { t } from "../../src/i18n/t";
import {
  LIRA_INDEX_BASE,
  LIRA_INDEX_BASE_DATE,
  liraIndexBaseRecord,
  liraIndexSeries,
  liraIndexValue,
} from "../../src/lib/analytics/liraIndex";
import { BASKET_CODE } from "../../src/lib/currencies";
import { loadRatesFile, loadSiteData } from "../../src/lib/data/load";
import type { Rate } from "../../src/lib/data/schemas";
import { liraExplanation, liraIndexNow, liraTexts } from "../../src/lib/lira-view";
import { navItems } from "../../src/lib/nav";
import { homeSectionLinks, liraPath } from "../../src/lib/routes";

const basket = (date: string, value: number, source: Rate["source"] = "TCMB_EVDS"): Rate =>
  ({ pair: "BASKET/TRY", date, value, source, method: "derived", inputs: ["TCMB_EVDS:USD/TRY", "TCMB_EVDS:EUR/TRY"] }) as Rate;

describe("liraIndexValue", () => {
  it("is 100 × base ÷ value: 100 on the base value, lower when the Basket costs more lira", () => {
    expect(LIRA_INDEX_BASE).toBe(100);
    expect(LIRA_INDEX_BASE_DATE).toBe("2005-01-03");
    expect(liraIndexValue(1.5744, 1.5744)).toBe(100);
    expect(liraIndexValue(2, 4)).toBe(50);
    expect(liraIndexValue(2, 1)).toBe(200);
    expect(liraIndexValue(1.5744, 53.135)).toBeCloseTo(2.963, 3);
  });

  it("is null for a value that is not a finite number above 0", () => {
    for (const [a, b] of [
      [0, 1],
      [1, 0],
      [-1, 1],
      [1, -2],
      [Number.NaN, 1],
      [1, Number.POSITIVE_INFINITY],
    ] as const) {
      expect(liraIndexValue(a, b), `${a}, ${b}`).toBeNull();
    }
  });
});

describe("liraIndexSeries", () => {
  it("keeps every record's date, source and pair and replaces the value by the index (order kept)", () => {
    const history = [basket("2005-01-03", 1.5), basket("2005-01-04", 3, "ECB"), basket("2026-12-08", 30)];
    const series = liraIndexSeries(history)!;
    expect(series.map((r) => [r.date, r.source, r.pair, r.value])).toEqual([
      ["2005-01-03", "TCMB_EVDS", "BASKET/TRY", 100],
      ["2005-01-04", "ECB", "BASKET/TRY", 50],
      ["2026-12-08", "TCMB_EVDS", "BASKET/TRY", 5],
    ]);
    // The input is untouched.
    expect(history[1]!.value).toBe(3);
  });

  it("is null without a base-day record (never a series against another day) or with an unusable value", () => {
    expect(liraIndexSeries([basket("2005-01-04", 1.5), basket("2005-01-05", 1.6)])).toBeNull();
    expect(liraIndexSeries([])).toBeNull();
    expect(liraIndexSeries([basket("2005-01-03", 1.5), basket("2005-01-04", 0)])).toBeNull();
    expect(liraIndexBaseRecord([basket("2005-01-04", 1.5), basket("2005-01-03", 1.4)])?.value).toBe(1.4);
  });

  it("the real data: 100 on 3 Jan 2005 and about 2.96 on 8 Dec 2026 (Basket 1.5744 → 53.135)", () => {
    const history = loadRatesFile(BASKET_CODE, "data")!;
    const series = liraIndexSeries(history)!;
    expect(series[0]).toMatchObject({ date: "2005-01-03", value: 100 });
    const at = series.find((r) => r.date === "2026-12-08");
    // The Basket is (USD/TRY + EUR/TRY) / 2 on each day: 1.5744 on the base day, 53.135 on 8 Dec 2026.
    expect(liraIndexBaseRecord(history)!.value).toBe(1.5744);
    expect(at!.value).toBeCloseTo((100 * 1.5744) / 53.135, 10);
    expect(at!.value).toBeCloseTo(2.963, 3);
  });
});

describe("lira-view", () => {
  const history = [basket("2005-01-03", 1.5744), basket("2026-12-08", 53.135)];

  it("liraIndexNow: the index on the latest Basket Rate, or null with any part missing", () => {
    const now = liraIndexNow(history, history[1]!)!;
    expect(now.value).toBeCloseTo(2.963, 3);
    expect(now.base.date).toBe("2005-01-03");
    expect(now.latest.date).toBe("2026-12-08");
    expect(liraIndexNow(null, history[1]!)).toBeNull();
    expect(liraIndexNow(history, null)).toBeNull();
    expect(liraIndexNow([history[1]!], history[1]!)).toBeNull();
  });

  it("liraIndexNow on the real build's data (latest.json + rates/BASKET.json)", () => {
    const data = loadSiteData("data");
    const now = liraIndexNow(loadRatesFile(BASKET_CODE, "data"), data.latest["BASKET/TRY"]!.latest)!;
    expect(now.value).toBeGreaterThan(2.9);
    expect(now.value).toBeLessThan(3.1);
  });

  it("liraTexts (EN, TR): label, 2-decimal value and the summary sentence", () => {
    const now = liraIndexNow(history, history[1]!)!;
    expect(liraTexts("en", now)).toEqual({
      valueLabel: "Lira strength index (3 Jan 2005 = 100)",
      value: "2.96",
      summary: "1 lira buys about 3.0% of what it bought in January 2005, measured against a dollar–euro basket.",
    });
    expect(liraTexts("tr", now)).toEqual({
      valueLabel: "Lira güç endeksi (3 Ocak 2005 = 100)",
      value: "2,96",
      summary: "1 lira, dolar–euro sepetiyle ölçüldüğünde, Ocak 2005 ayında aldığının yaklaşık %3,0 kadarını alıyor.",
    });
  });

  it("liraExplanation (EN): what it means, with the registry's Basket weights, then the formula", () => {
    const [intro, method] = liraExplanation("en");
    expect(intro).toBe(
      "This index shows what the Turkish lira is worth against the Lira Basket (50% USD + 50% EUR). It is 100 on 3 Jan 2005, the first TCMB publishing day of the new lira. When the line goes down, the lira has weakened.",
    );
    expect(method).toBe(
      "How it is calculated: index on a day = 100 × Basket Rate on 3 Jan 2005 ÷ Basket Rate on that day. The Basket Rate is the price of the basket in lira, from the TCMB indicative forex buying rates.",
    );
  });
});

describe("the chart in index mode (kind liraIndex)", () => {
  const name = t("en", "Lira.indexName");
  const series = liraIndexSeries([basket("2005-01-03", 1.5), basket("2026-11-27", 30), basket("2026-11-30", 31.5)])!;

  it("formats values with 2 decimals (Rates keep 4)", () => {
    expect(formatChartValue(2.963, "en", "liraIndex")).toBe("2.96");
    expect(formatChartValue(2.963, "tr", "liraIndex")).toBe("2,96");
    expect(formatChartValue(2.963, "en")).toBe("2.9630");
  });

  it("names and summarises the index, not a pair", () => {
    expect(chartName(name, "1Y", "en")).toBe("Lira strength index history chart, past year");
    expect(chartSummary(series.slice(1), "1M", false, name, "en", undefined, 0, undefined, "liraIndex")).toBe(
      "Lira strength index fell from 5.00 to 4.76 over the past month (−4.8%).",
    );
    expect(chartSummary(series.slice(2), "1M", false, name, "en", undefined, 0, undefined, "liraIndex")).toBe(
      "Lira strength index: one value in this range, 4.76 on 30 Nov 2026.",
    );
  });

  it("the table: an Index column with its base day, 'values' in the caption", () => {
    const table = chartTable(series, "1M", name, "en", undefined, undefined, "liraIndex");
    expect(table.headers).toEqual(["Date", "Index (3 Jan 2005 = 100)", "Change"]);
    expect(table.caption).toBe("Lira strength index, past month: daily values. Source: TCMB EVDS.");
    expect(table.rows.map((r) => r[1]!.text)).toEqual(["100.00", "5.00", "4.76"]);
    // A Rate table is unchanged.
    expect(chartTable(series, "1M", "USD/TRY", "en").headers[1]).toBe("Rate (TRY)");
  });

  it("the crosshair: 2-decimal value, no derived line, and 'index' in the announcement", () => {
    expect(crosshairLabel(series[2]!, "en", null, "liraIndex")).toEqual(["30 Nov 2026", "4.76", "TCMB EVDS"]);
    expect(crosshairAnnouncement(series, 2, "en", null, [], false, "liraIndex")).toBe("30 Nov 2026, index 4.76, down 4.8%, source TCMB EVDS");
    expect(crosshairAnnouncement(series, 0, "en", null, [], false, "liraIndex")).toBe("3 Jan 2005, index 100.00, source TCMB EVDS");
    expect(crosshairAnnouncement(series, 2, "tr", null, [], false, "liraIndex")).toBe("30 Kasım 2026, endeks 4,76, %4,8 düşüş, kaynak TCMB EVDS");
  });
});

describe("route, nav and Home link", () => {
  it("liraPath is /{lang}/lira/", () => {
    expect(liraPath("tr")).toBe("/tr/lira/");
    expect(liraPath("en")).toBe("/en/lira/");
  });

  it("Charts is the current nav item on the lira page, and only there besides its own pages", () => {
    const current = (path: string) => navItems("en", path).filter((i) => i.current).map((i) => i.id);
    expect(current("/en/lira/")).toEqual(["charts"]);
    expect(current("/en/lira/index.html")).toEqual(["charts"]);
    expect(current("/tr/lira/")).toEqual([]);
    expect(current("/en/")).toEqual(["home"]);
  });

  it("Home links to the lira page first, only while it shows the index", () => {
    expect(homeSectionLinks("en", { lira: true, outlook: false, learn: true }).map((l) => [l.id, l.href])).toEqual([
      ["lira", "/en/lira/"],
      ["learn", "/en/learn/"],
    ]);
    expect(homeSectionLinks("en", { lira: false, outlook: false, learn: false })).toEqual([]);
    expect(homeSectionLinks("en", { outlook: false, learn: false })).toEqual([]);
    expect(t("en", "Home.liraLink")).toBe("Turkish lira strength index since 2005");
  });
});
