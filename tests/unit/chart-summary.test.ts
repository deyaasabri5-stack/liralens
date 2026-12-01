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

  it("Story 2.7: ends with the Event Marker count when N ≥ 1 (EN, TR); 0 leaves it unchanged", () => {
    expect(chartSummary(rise, "1Y", false, "USD/TRY", "en", undefined, 0)).toBe(
      "USD/TRY rose from 32.1000 to 34.8200 over the past year (+8.5%).",
    );
    expect(chartSummary(rise, "1Y", false, "USD/TRY", "en", undefined, 1)).toBe(
      "USD/TRY rose from 32.1000 to 34.8200 over the past year (+8.5%), with 1 Event Marker.",
    );
    expect(chartSummary(rise, "1Y", false, "USD/TRY", "en", undefined, 2)).toBe(
      "USD/TRY rose from 32.1000 to 34.8200 over the past year (+8.5%), with 2 Event Markers.",
    );
    expect(chartSummary(rise, "1Y", false, "USD/TRY", "tr", undefined, 2)).toBe(
      "USD/TRY son bir yılda 32,1000 seviyesinden 34,8200 seviyesine yükseldi (+%8,5), 2 olay işaretiyle.",
    );
  });

  it("Story 4.5: a highlighted count adds its own sentence after the summary (EN, TR); 0 adds nothing", () => {
    expect(chartSummary(rise, "1Y", false, "USD/TRY", "en", undefined, 3, { type: "tcmb-decision", count: 2 })).toBe(
      "USD/TRY rose from 32.1000 to 34.8200 over the past year (+8.5%), with 3 Event Markers. 2 TCMB rate decisions are marked.",
    );
    expect(chartSummary(rise, "1Y", false, "USD/TRY", "en", undefined, 3, { type: "cpi-release", count: 1 })).toBe(
      "USD/TRY rose from 32.1000 to 34.8200 over the past year (+8.5%), with 3 Event Markers. 1 inflation release is marked.",
    );
    expect(chartSummary(rise, "1Y", false, "USD/TRY", "tr", undefined, 2, { type: "tcmb-decision", count: 2 })).toBe(
      "USD/TRY son bir yılda 32,1000 seviyesinden 34,8200 seviyesine yükseldi (+%8,5), 2 olay işaretiyle. 2 TCMB faiz kararı işaretli.",
    );
    expect(chartSummary(rise, "1Y", false, "USD/TRY", "tr", undefined, 1, { type: "cpi-release", count: 1 })).toBe(
      "USD/TRY son bir yılda 32,1000 seviyesinden 34,8200 seviyesine yükseldi (+%8,5), 1 olay işaretiyle. 1 enflasyon açıklaması işaretli.",
    );
    expect(chartSummary(rise, "1Y", false, "USD/TRY", "en", undefined, 1, { type: "tcmb-decision", count: 0 })).toBe(
      chartSummary(rise, "1Y", false, "USD/TRY", "en", undefined, 1),
    );
    expect(chartSummary(rise, "1Y", false, "USD/TRY", "en", undefined, 0, { type: "tcmb-decision", count: 0 })).toBe(
      "USD/TRY rose from 32.1000 to 34.8200 over the past year (+8.5%).",
    );
  });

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

describe("centred chart (Story 2.6)", () => {
  it("names the window around the centre (EN, TR)", () => {
    expect(chartName("USD/TRY", "1Y", "en", "2023-06-22")).toBe("USD/TRY history chart, 90 days either side of 22 Jun 2023");
    expect(chartName("USD/TRY", "1Y", "tr", "2023-06-22")).toBe("USD/TRY geçmiş grafiği, 22 Haziran 2023 öncesi ve sonrası 90 gün");
  });

  it("names the actual days when the data cut the window short (a clamped end)", () => {
    const clamped = { start: "2026-09-01", end: "2026-11-27" };
    expect(chartName("USD/TRY", "1Y", "en", clamped)).toBe("USD/TRY history chart, between 1 Sept 2026 and 27 Nov 2026");
    expect(chartName("USD/TRY", "1Y", "tr", clamped)).toBe("USD/TRY geçmiş grafiği, 1 Eylül 2026 ile 27 Kasım 2026 arasında");
  });

  it("the summary reads between the first and last dates in view", () => {
    const records = [rec("2023-03-24", 19), rec("2023-06-22", 23.5), rec("2023-09-20", 26.6)];
    expect(chartSummary(records, "1Y", false, "USD/TRY", "en", "2023-06-22")).toBe(
      "USD/TRY rose from 19.0000 to 26.6000 between 24 Mar 2023 and 20 Sept 2023 (+40.0%).",
    );
    expect(chartSummary(records, "1Y", true, "USD/TRY", "tr", "2023-06-22")).toContain("24 Mart 2023 ile 20 Eylül 2023 arasında");
  });
});
