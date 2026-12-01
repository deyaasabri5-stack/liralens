import { describe, expect, it } from "vitest";
import { chartName, chartSummary } from "../../src/components/charts/summary";

const rec = (date: string, value: number) => ({ date, value });

describe("chartName", () => {
  it("names the pair and the range in EN and TR", () => {
    expect(chartName("USD/TRY", "1M", "en")).toBe("USD/TRY history chart, past month");
    expect(chartName("USD/TRY", "1Y", "en")).toBe("USD/TRY history chart, past year");
    expect(chartName("USD/TRY", "5Y", "en")).toBe("USD/TRY history chart, past 5 years");
    expect(chartName("USD/TRY", "All", "en")).toBe("USD/TRY history chart, all data");
    expect(chartName("USD/TRY", "1M", "tr")).toBe("USD/TRY geçmiş grafiği, son bir ay");
    expect(chartName("USD/TRY", "1Y", "tr")).toBe("USD/TRY geçmiş grafiği, son bir yıl");
    expect(chartName("USD/TRY", "5Y", "tr")).toBe("USD/TRY geçmiş grafiği, son 5 yıl");
    expect(chartName("USD/TRY", "All", "tr")).toBe("USD/TRY geçmiş grafiği, tüm veriler");
  });
});

describe("chartSummary", () => {
  const rise = [rec("2025-11-27", 32.1), rec("2026-06-01", 33), rec("2026-11-27", 34.82)];
  const fall = [rec("2026-10-27", 40), rec("2026-11-27", 39)];
  const flat = [rec("2026-10-27", 34.5), rec("2026-11-02", 35), rec("2026-11-27", 34.5)];

  it("rise, with the percent from pctChange (EN, TR)", () => {
    expect(chartSummary(rise, "1Y", false, "USD/TRY", "en")).toBe(
      "USD/TRY rose from 32.1000 to 34.8200 over the past year (+8.5%).",
    );
    expect(chartSummary(rise, "1Y", false, "USD/TRY", "tr")).toBe(
      "USD/TRY son bir yılda 32,1000 seviyesinden 34,8200 seviyesine yükseldi (+%8,5).",
    );
  });

  it("fall (EN, TR) with the 1M and 5Y period phrases", () => {
    expect(chartSummary(fall, "1M", false, "EUR/TRY", "en")).toBe(
      "EUR/TRY fell from 40.0000 to 39.0000 over the past month (−2.5%).",
    );
    expect(chartSummary(fall, "1M", false, "EUR/TRY", "tr")).toBe(
      "EUR/TRY son bir ayda 40,0000 seviyesinden 39,0000 seviyesine düştü (−%2,5).",
    );
    expect(chartSummary(fall, "5Y", false, "EUR/TRY", "en")).toContain("over the past 5 years");
    expect(chartSummary(fall, "5Y", false, "EUR/TRY", "tr")).toContain("son 5 yılda");
  });

  it("unchanged only when the change is exactly zero (EN, TR)", () => {
    expect(chartSummary(flat, "1M", false, "USD/TRY", "en")).toBe("USD/TRY was unchanged at 34.5000 over the past month.");
    expect(chartSummary(flat, "1M", false, "USD/TRY", "tr")).toBe("USD/TRY son bir ayda 34,5000 seviyesinde değişmedi.");
    // A tiny move is still a move.
    expect(chartSummary([rec("2026-11-26", 34.5), rec("2026-11-27", 34.5001)], "1M", false, "USD/TRY", "en")).toMatch(/^USD\/TRY rose /);
  });

  it("one record: the Rate and its date, no change (EN, TR)", () => {
    const one = [rec("2026-11-27", 20.42)];
    for (const range of ["1M", "1Y", "5Y", "All"] as const) {
      expect(chartSummary(one, range, true, "AZN/TRY", "en")).toBe("AZN/TRY: one rate in this range, 20.4200 on 27 Nov 2026.");
      expect(chartSummary(one, range, true, "AZN/TRY", "tr")).toBe("AZN/TRY: bu aralıkta tek kur var, 27 Kasım 2026 tarihinde 20,4200.");
    }
  });

  it("All, or a window that starts at the earliest Rate, reads 'since {date}' (EN, TR)", () => {
    const jod = [rec("2023-06-01", 13.5), rec("2026-11-27", 48.9619181946)];
    expect(chartSummary(jod, "All", true, "JOD/TRY", "en")).toBe(
      "JOD/TRY rose from 13.5000 to 48.9619 since 1 Jun 2023 (+262.7%).",
    );
    expect(chartSummary(jod, "5Y", true, "JOD/TRY", "en")).toContain("since 1 Jun 2023");
    expect(chartSummary(jod, "All", true, "JOD/TRY", "tr")).toBe(
      "JOD/TRY 1 Haziran 2023 tarihinden bu yana 13,5000 seviyesinden 48,9619 seviyesine yükseldi (+%262,7).",
    );
    // All always says "since", whatever the flag.
    expect(chartSummary(jod, "All", false, "JOD/TRY", "en")).toContain("since 1 Jun 2023");
  });

  it("pctChange null (a zero first value): the same sentence without the percent (EN, TR)", () => {
    const zero = [rec("2026-10-27", 0), rec("2026-11-27", 2)];
    expect(chartSummary(zero, "1M", false, "USD/TRY", "en")).toBe("USD/TRY rose from 0.0000 to 2.0000 over the past month.");
    expect(chartSummary(zero, "1M", false, "USD/TRY", "tr")).toBe(
      "USD/TRY son bir ayda 0,0000 seviyesinden 2,0000 seviyesine yükseldi.",
    );
  });

  it("uses no hype or judgement words", () => {
    const all = [rise, fall, flat].flatMap((r) => (["en", "tr"] as const).map((lang) => chartSummary(r, "1Y", false, "USD/TRY", lang)));
    for (const text of all) {
      expect(text).not.toMatch(/!|soar|plunge|crash|surge|good|bad|news|rekor|çöktü|uçtu/i);
    }
  });

  it("throws for no records", () => {
    expect(() => chartSummary([], "1Y", false, "USD/TRY", "en")).toThrow(RangeError);
  });
});
