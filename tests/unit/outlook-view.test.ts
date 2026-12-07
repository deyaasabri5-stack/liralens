import { readFileSync } from "node:fs";
import { satteri } from "@astrojs/markdown-satteri";
import { describe, expect, it } from "vitest";
import { formatRate, formatRateDate } from "../../src/i18n/format";
import { BAND_CONFIG } from "../../src/lib/analytics/outlook";
import { HYPE_WORDS, lintEventText } from "../../src/lib/content/editorial-lint";
import { loadOutlookFile, loadRatesFile } from "../../src/lib/data/load";
import type { OutlookFile, OutlookHorizon } from "../../src/lib/data/schemas";
import { outlookCodes } from "../../src/lib/outlook-method-view";
import {
  HISTORY_RECORDS,
  HORIZON_PREFERENCE,
  OUTLOOK_EXPLANATION_PLACEHOLDERS,
  casesInTen,
  outlookExplanationHtml,
  outlookExplanationVars,
  outlookHistory,
  outlookView,
  selectHorizon,
} from "../../src/lib/outlook-view";

// Story 5.5: the Outlook page's view model (from the fixture Outlook and rates files and synthetic
// variants of them) and the explanation drafts.

const FIXTURES = "tests/fixtures/site-data";
const fixture = (code: string): OutlookFile => {
  const file = loadOutlookFile(code, FIXTURES);
  if (file === null) throw new Error(`no fixture Outlook file for ${code}`);
  return file;
};
const rates = (code: string) => loadRatesFile(code, FIXTURES);
/** `file` with the horizons of `held` days marked held. */
const holding = (file: OutlookFile, held: readonly number[]): OutlookFile => ({
  ...file,
  horizons: file.horizons.map((h): OutlookHorizon => (held.includes(h.days) ? { ...h, status: "held" } : h)),
});

describe("constants", () => {
  it("the preference order is a permutation of BAND_CONFIG.horizons, 20 first", () => {
    expect([...HORIZON_PREFERENCE].sort((a, b) => a - b)).toEqual([...BAND_CONFIG.horizons]);
    expect(HORIZON_PREFERENCE[0]).toBe(20);
    expect(selectHorizon([5, 20, 60])).toBe(20);
    expect(selectHorizon([5, 60])).toBe(5);
    expect(selectHorizon([60])).toBe(60);
    expect(selectHorizon([])).toBeNull();
  });

  it("n of 10 cases comes from the percentiles: 8 for 10th–90th", () => {
    expect(casesInTen()).toBe(8);
  });
});

describe("outlookView: all pass (fixture USD)", () => {
  const file = fixture("USD");
  const view = outlookView("USD", file, rates("USD"), "en");

  it("three bands, 20 selected, three table rows", () => {
    expect(view.pair).toBe("USD/TRY");
    expect(view.title).toBe("USD/TRY Outlook");
    expect(view.chartName).toBe("USD/TRY Outlook chart");
    expect(view.selectedDays).toBe(20);
    expect(view.horizons.map((h) => [h.days, h.selected])).toEqual([
      [5, false],
      [20, true],
      [60, false],
    ]);
    expect(view.table.rows.map((r) => r.days)).toEqual([5, 20, 60]);
    expect(view.chartData.bands.map((b) => b.days)).toEqual([5, 20, 60]);
  });

  it("the summary: No-Change Line, then the selected band in n of 10 cases", () => {
    const h20 = file.horizons[1]!;
    expect(view.summary).toBe(
      `No-Change Line at 34.7140. Over 20 trading days, past moves stayed between ${formatRate(h20.lower!, "en")} and ${formatRate(h20.upper!, "en")} in 8 of 10 cases.`,
    );
  });

  it("the table: caption, headers and formatted values from the file", () => {
    expect(view.table.caption).toBe("USD/TRY: the No-Change Line and the Historical Range Bands from the rate of 27 Nov 2026");
    expect(view.table.headers).toEqual(["Horizon", "End date", "Lower", "Upper", "No-Change Line"]);
    const row = view.table.rows[0]!;
    expect(row).toEqual({
      days: 5,
      label: "5 trading days",
      endDate: "2026-12-04",
      endDateText: formatRateDate("2026-12-04", "en"),
      lower: formatRate(file.horizons[0]!.lower!, "en"),
      upper: formatRate(file.horizons[0]!.upper!, "en"),
      noChange: "34.7140",
    });
  });

  it("the caption names the EVDS source and the asOf date", () => {
    expect(view.caption).toBe("TCMB EVDS · 27 Nov 2026");
  });

  it("chart data: values as in the file, the selected band labelled, the line to the furthest end date", () => {
    const d = view.chartData;
    expect(d.asOf).toBe(file.asOf);
    expect(d.noChange).toBe(file.noChange);
    expect(d.lineEnd).toBe("2027-02-22");
    expect(d.bands.map((b) => [b.lower, b.upper])).toEqual(file.horizons.map((h) => [h.lower, h.upper]));
    expect(d.bands.filter((b) => b.label !== null)).toHaveLength(1);
    expect(d.bands[1]!.label).toBe(`20 trading days: ${formatRate(file.horizons[1]!.lower!, "en")}–${formatRate(file.horizons[1]!.upper!, "en")}`);
  });

  it("history: the last 120 records dated on or before asOf", () => {
    const all = rates("USD")!;
    const d = view.chartData.history;
    expect(d).toHaveLength(HISTORY_RECORDS);
    expect(d.at(-1)).toEqual([file.asOf, file.noChange]);
    const kept = all.filter((r) => r.date <= file.asOf).slice(-HISTORY_RECORDS);
    expect(d).toEqual(kept.map((r) => [r.date, r.value]));
  });

  it("the inline chart data stays far under the 20 KB budget", () => {
    expect(JSON.stringify(view.chartData).length).toBeLessThan(20 * 1024);
  });

  it("explanation vars: the pair and the selected days", () => {
    expect(view.explanationVars).toEqual({ pair: "USD/TRY", days: "20" });
  });
});

describe("outlookView: one held (fixture GBP, 60 held)", () => {
  const file = fixture("GBP");
  const view = outlookView("GBP", file, rates("GBP"), "en");

  it("two bands; 60 absent from the summary, the table and the chart data", () => {
    expect(file.horizons.find((h) => h.days === 60)?.status).toBe("held");
    expect(view.horizons.map((h) => h.days)).toEqual([5, 20]);
    expect(view.table.rows.map((r) => r.days)).toEqual([5, 20]);
    expect(view.chartData.bands.map((b) => b.days)).toEqual([5, 20]);
    expect(view.summary).not.toContain("60 trading days");
    expect(view.summary).not.toContain(formatRate(file.horizons[2]!.upper!, "en"));
    expect(view.table.rows.map((r) => r.label)).not.toContain("60 trading days");
    expect(JSON.stringify(view.chartData)).not.toContain(String(file.horizons[2]!.upper));
    expect(view.chartData.lineEnd).toBe(file.horizons[1]!.endDate);
  });

  it("caution (20) is drawn like pass and stays selected", () => {
    expect(view.selectedDays).toBe(20);
  });

  it("history ends at asOf, before the ECB-backup days", () => {
    expect(view.chartData.history.at(-1)?.[0]).toBe("2026-11-25");
  });
});

describe("outlookView: synthetic held states", () => {
  it("20 held: 5 is selected", () => {
    const view = outlookView("USD", holding(fixture("USD"), [20]), rates("USD"), "en");
    expect(view.selectedDays).toBe(5);
    expect(view.horizons.map((h) => h.days)).toEqual([5, 60]);
    expect(view.summary).toMatch(/Over 5 trading days/);
    expect(view.explanationVars.days).toBe("5");
  });

  it("20 and 5 held: 60 is selected", () => {
    expect(outlookView("USD", holding(fixture("USD"), [5, 20]), rates("USD"), "en").selectedDays).toBe(60);
  });

  it("all held: no bands; the summary is the No-Change sentence only; no table rows", () => {
    const file = holding(fixture("USD"), [5, 20, 60]);
    const view = outlookView("USD", file, rates("USD"), "en");
    expect(view.selectedDays).toBeNull();
    expect(view.horizons).toEqual([]);
    expect(view.chartData.bands).toEqual([]);
    expect(view.table.rows).toEqual([]);
    expect(view.summary).toBe("No-Change Line at 34.7140.");
    expect(view.chartData.history.length).toBeGreaterThan(0);
    // The No-Change Line still runs to the furthest horizon end date; the explanation keeps a horizon.
    expect(view.chartData.lineEnd).toBe("2027-02-22");
    expect(view.explanationVars.days).toBe("20");
  });

  it("no rates file: no history", () => {
    expect(outlookView("USD", fixture("USD"), null, "en").chartData.history).toEqual([]);
  });
});

describe("outlookView: Basket and Turkish", () => {
  it("BASKET in TR: Turkish title, formats and caption", () => {
    const file = fixture("BASKET");
    const view = outlookView("BASKET", file, rates("BASKET"), "tr");
    expect(view.pair).toBe("BASKET/TRY");
    expect(view.title).toBe("BASKET/TRY Görünümü");
    expect(view.caption).toBe("TCMB EVDS · 27 Kasım 2026");
    expect(view.summary).toMatch(/^Değişmezlik çizgisi: 36,1070\. /);
    expect(view.summary).toContain("10 durumun 8 tanesinde");
    // 60 is caution: shown.
    expect(view.horizons.map((h) => h.days)).toEqual([5, 20, 60]);
  });

  it("throws for a code without an Outlook and for another pair's file", () => {
    expect(() => outlookView("AZN", fixture("USD"), null, "en")).toThrow(/has no Outlook/);
    expect(() => outlookView("EUR", fixture("USD"), null, "en")).toThrow(/holds USD\/TRY/);
  });

  it("every fixture Outlook file builds a view in both languages", () => {
    for (const code of outlookCodes()) for (const lang of ["tr", "en"] as const) expect(() => outlookView(code, fixture(code), rates(code), lang)).not.toThrow();
  });
});

describe("outlookHistory", () => {
  it("keeps records dated on or before asOf, the last HISTORY_RECORDS of them", () => {
    const records = rates("USD")!;
    expect(outlookHistory(records, "2005-01-04").map(([d]) => d)).toEqual(["2005-01-03", "2005-01-04"]);
  });
});

const read = (f: string) => readFileSync(new URL(`../../src/content/fixed/outlook-explanation/${f}`, import.meta.url), "utf8");
const readFixture = (f: string) => readFileSync(new URL(`../fixtures/site-fixed/outlook-explanation/${f}`, import.meta.url), "utf8");
const bodyOf = (file: string) => file.split(/^---$/m).slice(2).join("---");

describe("src/content/fixed/outlook-explanation (the real drafts)", () => {
  it("is optional", () => {
    expect(read("meta.yaml")).toMatch(/^required: false$/m);
  });

  for (const lang of ["tr", "en"] as const) {
    it(`${lang}.md: unreviewed, no digits, only and every known placeholder, no hype or prediction words`, () => {
      const file = read(`${lang}.md`);
      expect(file).toMatch(/factChecked: false\nlanguageReviewed: false/);
      const body = bodyOf(file);
      expect(body).not.toMatch(/[0-9]/);
      const used = [...body.matchAll(/\{([^}]*)\}/g)].map((m) => m[1]!);
      expect(new Set(used)).toEqual(new Set(OUTLOOK_EXPLANATION_PLACEHOLDERS));
      expect(lintEventText(body, lang)).toEqual([]);
      const lower = body.toLocaleLowerCase(lang);
      for (const word of HYPE_WORDS[lang]!) expect(lower).not.toContain(word);
    });

    it(`${lang}.md: renders through Astro's Markdown pipeline and every placeholder fills`, async () => {
      const { code } = await (await satteri().createRenderer({})).render(bodyOf(read(`${lang}.md`)));
      const html = outlookExplanationHtml(code, outlookExplanationVars("USD/TRY", 20, lang), lang);
      expect(html).not.toMatch(/[{}]/);
      expect(html).toContain("USD/TRY");
      expect(html).toContain("20");
    });

    it(`${lang}.md: the fixture copy is the same text, marked reviewed`, () => {
      expect(readFixture(`${lang}.md`)).toMatch(/factChecked: true\nlanguageReviewed: true/);
      expect(bodyOf(readFixture(`${lang}.md`))).toBe(bodyOf(read(`${lang}.md`)));
    });
  }

  it("states that it is not a forecast or a probability, and that nobody can reliably predict rates", () => {
    const en = bodyOf(read("en.md"));
    expect(en).toContain("The shaded area shows how far {pair} has moved over {days} trading days in the past.");
    expect(en).toContain("It is not a forecast and not a probability.");
    expect(en).toContain("Nobody can reliably predict exchange rates.");
    const tr = bodyOf(read("tr.md"));
    expect(tr).toContain("Kimse döviz kurlarını güvenilir biçimde tahmin edemez.");
    expect(tr).toContain("tahmin ya da olasılık değildir");
  });

  it("an unknown placeholder fails, naming the file", () => {
    expect(() => outlookExplanationHtml("<p>{nope}</p>", outlookExplanationVars("USD/TRY", 20, "en"), "en")).toThrow(
      /outlook-explanation\/en\.md: unknown placeholder \{nope\}/,
    );
  });
});

describe("the new UI labels", () => {
  it("hold no digits in TR or EN (numbers enter through placeholders)", () => {
    for (const lang of ["tr", "en"]) {
      const labels = JSON.parse(readFileSync(new URL(`../../src/i18n/${lang}.json`, import.meta.url), "utf8")) as Record<string, string>;
      const keys = Object.keys(labels).filter((k) => k.startsWith("Outlook.") || k === "Seo.outlookDescription");
      expect(keys.length).toBeGreaterThan(15);
      for (const k of keys) expect(labels[k], k).not.toMatch(/[0-9]/);
    }
  });
});
