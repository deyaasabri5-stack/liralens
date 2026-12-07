import { readFileSync } from "node:fs";
import { satteri } from "@astrojs/markdown-satteri";
import { describe, expect, it } from "vitest";
import {
  formatExactNumber,
  formatList,
  formatPercent,
  formatRateDate,
  formatRateDateRange,
  formatWholeNumber,
  formatWholePercent,
} from "../../src/i18n/format";
import { t } from "../../src/i18n/t";
import { BAND_CONFIG } from "../../src/lib/analytics/outlook";
import { HYPE_WORDS, lintEventText } from "../../src/lib/content/editorial-lint";
import { basketComponents, launchCurrencies } from "../../src/lib/currencies";
import { loadOutlookFile } from "../../src/lib/data/load";
import { OutlookFile } from "../../src/lib/data/schemas";
import {
  OUTLOOK_BACKTEST_PLACEHOLDERS,
  OUTLOOK_METHOD_PLACEHOLDERS,
  assertOutlookFiles,
  backtestTable,
  basketFormula,
  methodSettingsRows,
  outlookBacktestVars,
  outlookCodes,
  outlookFilePath,
  outlookMethodVars,
  outlookProseHtml,
  periodLabel,
  testPeriodLabel,
} from "../../src/lib/outlook-method-view";
import { basketCaption } from "../../src/lib/rate-view";

// Story 5.4: the Sources & Method "Outlook bands" and "Backtest results" view logic, the backtest
// gate, the prose drafts and the fixture Outlook files.

const FIXTURES = "tests/fixtures/site-data";
const fixture = (code: string): OutlookFile => {
  const file = loadOutlookFile(code, FIXTURES);
  if (file === null) throw new Error(`no fixture Outlook file for ${code}`);
  return file;
};
const allFixtures = () => Object.fromEntries(outlookCodes().map((c) => [c, fixture(c)]));

describe("placeholder values", () => {
  it("method vars come from BAND_CONFIG and the registry, through format.ts", () => {
    for (const lang of ["tr", "en"] as const) {
      expect(outlookMethodVars(lang)).toEqual({
        lowerPercentile: formatWholePercent(BAND_CONFIG.percentiles.lower, lang),
        upperPercentile: formatWholePercent(BAND_CONFIG.percentiles.upper, lang),
        window: formatWholeNumber(BAND_CONFIG.windowDays, lang),
        horizons: formatList(BAND_CONFIG.horizons.map((h) => formatWholeNumber(h, lang)), lang),
        minSample: formatWholeNumber(BAND_CONFIG.minSample, lang),
        minSeparate: formatWholeNumber(BAND_CONFIG.minSeparate, lang),
        basket: basketCaption(lang),
        basketFormula: basketFormula(lang),
      });
      expect(Object.keys(outlookMethodVars(lang)).sort()).toEqual([...OUTLOOK_METHOD_PLACEHOLDERS].sort());
      expect(Object.keys(outlookBacktestVars(lang)).sort()).toEqual([...OUTLOOK_BACKTEST_PLACEHOLDERS].sort());
    }
    const en = outlookMethodVars("en");
    expect(en).toMatchObject({ lowerPercentile: "10%", upperPercentile: "90%", window: "1,260", horizons: "5, 20 and 60", minSeparate: "20" });
    expect(en.basket).toBe("Lira Basket = 50% USD + 50% EUR");
    expect(outlookMethodVars("tr").lowerPercentile).toBe("%10");
  });

  it("the Basket Rate formula uses the registry weights exactly, in registry order", () => {
    expect(basketFormula("en")).toBe(basketComponents().map((c) => `${formatExactNumber(c.basketWeight, "en")} × ${c.code}/TRY`).join(" + "));
    expect(basketFormula("en")).toBe("0.5 × USD/TRY + 0.5 × EUR/TRY");
    expect(basketFormula("tr")).toBe("0,5 × USD/TRY + 0,5 × EUR/TRY");
  });

  it("backtest vars: thresholds, retry window, test periods, labels", () => {
    expect(outlookBacktestVars("en")).toEqual({
      testPeriods: "2018, 2021 and since 1 Jun 2023",
      passMin: "70%",
      passMax: "90%",
      target: "80%",
      heldBelow: "60%",
      recentWindow: "504",
      longestHorizon: "60",
      separateColumn: "Separate outcomes",
      passed: "Passed",
      caution: "Shown with a caution",
      held: "Held back",
    });
    expect(outlookBacktestVars("tr").passMin).toBe("%70");
    expect(outlookBacktestVars("tr").held).toBe(t("tr", "Sources.statusHeld"));
  });

  it("outlookProseHtml fills and escapes, and names the file on an unknown placeholder", () => {
    expect(outlookProseHtml("sources-outlook-method", "<p>{window} {basketFormula}</p>", "en")).toBe("<p>1,260 0.5 × USD/TRY + 0.5 × EUR/TRY</p>");
    expect(() => outlookProseHtml("sources-outlook-backtest", "<p>{window}</p>", "en")).toThrow(
      "src/content/fixed/sources-outlook-backtest/en.md: unknown placeholder {window}",
    );
    expect(() => outlookProseHtml("sources-outlook-method", "<p>{ x</p>", "tr")).toThrow(/sources-outlook-method\/tr\.md/);
  });
});

describe("period labels", () => {
  it("a full calendar year is the year; anything else a date range", () => {
    expect(periodLabel("2018-01-01", "2018-12-31", "en")).toBe("2018");
    expect(periodLabel("2023-06-01", "2026-11-27", "en")).toBe(formatRateDateRange("2023-06-01", "2026-11-27", "en"));
    expect(periodLabel("2018-01-02", "2018-12-31", "tr")).toBe(formatRateDateRange("2018-01-02", "2018-12-31", "tr"));
    expect(periodLabel("2018-01-01", "2019-12-31", "en")).toBe(formatRateDateRange("2018-01-01", "2019-12-31", "en"));
  });

  it("an open configured period is 'since …'", () => {
    expect(testPeriodLabel({ id: "x", start: "2023-06-01", end: null }, "en")).toBe(`since ${formatRateDate("2023-06-01", "en")}`);
    expect(testPeriodLabel({ id: "x", start: "2021-01-01", end: "2021-12-31" }, "tr")).toBe("2021");
  });
});

describe("method settings rows", () => {
  it("one row per setting, every value from BAND_CONFIG or the registry", () => {
    const rows = methodSettingsRows("en");
    expect(rows.map((r) => r.key)).toEqual([
      "window",
      "recentWindow",
      "percentiles",
      "horizons",
      "tradingDay",
      "minSample",
      "minSeparate",
      "testPeriods",
      "passRule",
      "basket",
      "basketFormula",
    ]);
    const value = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    expect(value).toMatchObject({
      window: "1,260 trading days",
      recentWindow: "504 trading days",
      percentiles: "Percentiles 10 and 90 of past moves (the middle 80%)",
      horizons: "5, 20 and 60 trading days",
      minSample: "250",
      minSeparate: "20 non-overlapping periods in the window",
      testPeriods: "2018, 2021 and since 1 Jun 2023",
      passRule: "Hit rate from 70% to 90% in every test period (target 80%); held back when a period is below 60%",
      basket: "Lira Basket = 50% USD + 50% EUR",
      basketFormula: "0.5 × USD/TRY + 0.5 × EUR/TRY",
    });
    expect(rows.find((r) => r.key === "basketFormula")!.ltr).toBe(true);
    expect(methodSettingsRows("tr").find((r) => r.key === "window")!.value).toBe("1.260 işlem günü");
    expect(methodSettingsRows("tr").find((r) => r.key === "percentiles")!.value).toBe("Geçmiş hareketlerin 10. ve 90. yüzdelikleri (ortadaki %80)");
  });
});

describe("backtest tables (fixture Outlook files)", () => {
  it("USD: every horizon passed with the standard window, no retry rows", () => {
    const table = backtestTable("USD", fixture("USD"), "en");
    expect(table.pair).toBe("USD/TRY");
    expect(table.captionId).toBe("backtest-usd-caption");
    expect(table.caption).toBe("USD/TRY: pass range 70%–90% (target 80%), as of 27 Nov 2026");
    expect(table.horizons.map((h) => [h.days, h.label, h.statusText])).toEqual([
      [5, "5 trading days", "Passed"],
      [20, "20 trading days", "Passed"],
      [60, "60 trading days", "Passed"],
    ]);
    for (const h of table.horizons) {
      expect(h.rows.map((r) => r.run)).toEqual(["reported", "reported", "reported"]);
      expect(h.rows.every((r) => r.window === "Standard (1,260 trading days)" && r.resultText === "Within pass range")).toBe(true);
      expect(h.rows.map((r) => r.period)).toEqual(["2018", "2021", formatRateDateRange("2023-06-01", "2026-11-27", "en")]);
    }
    const file = fixture("USD");
    const p = file.horizons[0]!.hitRate[0]!;
    expect(table.horizons[0]!.rows[0]!.hitRate).toBe(formatPercent(p.hitRate!, "en", { signed: false }));
    expect(table.horizons[0]!.rows[0]!.separate).toBe(`about ${p.separate}`);
  });

  it("GBP 5: passed with the recent window; the failed standard run follows as retry rows", () => {
    const h = backtestTable("GBP", fixture("GBP"), "en").horizons[0]!;
    expect(h.status).toBe("pass");
    expect(h.statusText).toBe("Passed");
    expect(h.rows.map((r) => [r.run, r.window])).toEqual([
      ["reported", "Recent (504 trading days)"],
      ["reported", "Recent (504 trading days)"],
      ["reported", "Recent (504 trading days)"],
      ["retry", "Standard (1,260 trading days), not used for the band"],
      ["retry", "Standard (1,260 trading days), not used for the band"],
      ["retry", "Standard (1,260 trading days), not used for the band"],
    ]);
    expect(h.rows.filter((r) => r.run === "retry").map((r) => r.resultText)).toContain("Outside pass range");
  });

  it("GBP 20: caution; GBP 60: held back with 2021 out of range and an untested retry", () => {
    const table = backtestTable("GBP", fixture("GBP"), "en");
    expect(table.caption).toContain("as of 25 Nov 2026");
    const [, caution, held] = table.horizons;
    expect(caution!.statusText).toBe("Shown with a caution");
    expect(held!.status).toBe("held");
    expect(held!.statusText).toBe("Held back");
    const row2021 = held!.rows.find((r) => r.run === "reported" && r.period === "2021")!;
    expect(row2021.result).toBe("out");
    expect(row2021.resultText).toBe("Outside pass range");
    const untested = held!.rows.filter((r) => r.run === "retry");
    expect(untested).toHaveLength(3);
    for (const r of untested) {
      expect(r).toMatchObject({ hitRate: "Not tested", result: "untested", resultText: "Not tested", separate: "0", window: "Recent (504 trading days), not used for the band" });
    }
  });

  it("BASKET (all held in the fixture): TR labels", () => {
    const table = backtestTable("BASKET", fixture("BASKET"), "tr");
    expect(table.caption).toBe("BASKET/TRY: geçme aralığı %70–%90 (hedef %80), 27 Kasım 2026 itibarıyla".replace("27 Kasım 2026", formatRateDate("2026-11-27", "tr")));
    expect(table.horizons.map((h) => h.statusText)).toEqual(["Geri tutuldu", "Geri tutuldu", "Geri tutuldu"]);
    expect(backtestTable("GBP", fixture("GBP"), "tr").horizons[1]!.statusText).toBe("Uyarıyla gösteriliyor");
    expect(table.horizons[2]!.rows[0]!.window).toBe("Standart (1.260 işlem günü)");
    expect(table.horizons[2]!.rows[0]!.separate).toBe("yaklaşık 5");
  });
});

describe("assertOutlookFiles (the backtest gate)", () => {
  it("passes on the fixture files and returns them in registry order", () => {
    const checked = assertOutlookFiles(allFixtures(), "data");
    expect(checked.map((c) => c.code)).toEqual(launchCurrencies().filter((c) => c.outlook).map((c) => c.code));
    expect(checked.map((c) => c.code)).toEqual(["USD", "EUR", "GBP", "BASKET"]);
  });

  it("a missing file fails, naming the pair and the file", () => {
    expect(outlookFilePath("GBP", "data")).toBe("data/derived/outlook-gbp.json");
    for (const missing of [null, undefined]) {
      const files = { ...allFixtures(), GBP: missing };
      expect(() => assertOutlookFiles(files, "data")).toThrow(/GBP\/TRY.*data\/derived\/outlook-gbp\.json/);
    }
  });

  it("an empty backtest (every period tested 0) fails, naming the pair", () => {
    const usd = fixture("USD");
    const empty: OutlookFile = {
      ...usd,
      horizons: usd.horizons.map((h) => ({
        ...h,
        status: "held",
        hitRate: h.hitRate.map((p) => ({ ...p, tested: 0, hits: 0, hitRate: null, separate: 0, passed: false })),
      })),
    };
    expect(OutlookFile.safeParse(empty).success).toBe(true);
    expect(() => assertOutlookFiles({ ...allFixtures(), USD: empty }, "data")).toThrow(
      /USD\/TRY \(data\/derived\/outlook-usd\.json\) has an empty backtest/,
    );
  });

  it("horizons that differ from BAND_CONFIG fail, naming the pair", () => {
    const eur = fixture("EUR");
    const fewer: OutlookFile = { ...eur, horizons: eur.horizons.slice(0, 2) };
    expect(() => assertOutlookFiles({ ...allFixtures(), EUR: fewer }, "x")).toThrow(/EUR\/TRY \(x\/derived\/outlook-eur\.json\) has horizons 5, 20/);
    const other: OutlookFile = { ...eur, horizons: eur.horizons.map((h, i) => (i === 2 ? { ...h, days: 61 } : h)) };
    expect(() => assertOutlookFiles({ ...allFixtures(), EUR: other }, "x")).toThrow(/EUR\/TRY/);
  });
});

describe("the fixture Outlook files", () => {
  it("parse with OutlookFile and cover pass, recent-window pass, caution and held", () => {
    const statuses: string[] = [];
    for (const code of outlookCodes()) {
      const raw = JSON.parse(readFileSync(new URL(`../../${FIXTURES}/derived/outlook-${code.toLowerCase()}.json`, import.meta.url), "utf8"));
      const file = OutlookFile.parse(raw);
      expect(file.pair).toBe(`${code}/TRY`);
      expect(file.horizons.map((h) => h.days)).toEqual([...BAND_CONFIG.horizons]);
      for (const h of file.horizons) statuses.push(`${code} ${h.days} ${h.status} ${h.window}`);
    }
    expect(statuses).toEqual([
      "USD 5 pass standard",
      "USD 20 pass standard",
      "USD 60 pass standard",
      "EUR 5 pass standard",
      "EUR 20 held standard",
      "EUR 60 pass standard",
      "GBP 5 pass recent",
      "GBP 20 caution standard",
      "GBP 60 held standard",
      "BASKET 5 held standard",
      "BASKET 20 held standard",
      "BASKET 60 held standard",
    ]);
  });

  it("the held override: GBP 60, 2021 below heldBelow, passed false, retry kept", () => {
    const h = fixture("GBP").horizons[2]!;
    const p2021 = h.hitRate.find((p) => p.period === "2021")!;
    expect(p2021.hitRate!).toBeLessThan(BAND_CONFIG.hitRate.heldBelow);
    expect(p2021.passed).toBe(false);
    expect(p2021.hitRate).toBe((p2021.hits / p2021.tested) * 100);
    expect(h.retry).not.toBeNull();
  });

  it("the held override: EUR 20, 2021 below heldBelow, passed false (Story 5.6 fallback)", () => {
    const h = fixture("EUR").horizons[1]!;
    expect(h.days).toBe(20);
    expect(h.status).toBe("held");
    const p2021 = h.hitRate.find((p) => p.period === "2021")!;
    expect(p2021.hitRate!).toBeLessThan(BAND_CONFIG.hitRate.heldBelow);
    expect(p2021.passed).toBe(false);
    expect(p2021.hitRate).toBe((p2021.hits / p2021.tested) * 100);
  });
});

const read = (id: string, f: string) => readFileSync(new URL(`../../src/content/fixed/${id}/${f}`, import.meta.url), "utf8");
const bodyOf = (file: string) => file.split(/^---$/m).slice(2).join("---");

for (const [id, placeholders] of [
  ["sources-outlook-method", OUTLOOK_METHOD_PLACEHOLDERS],
  ["sources-outlook-backtest", OUTLOOK_BACKTEST_PLACEHOLDERS],
] as const) {
  describe(`src/content/fixed/${id} (the real drafts)`, () => {
    it("is optional", () => {
      expect(read(id, "meta.yaml")).toMatch(/^required: false$/m);
    });

    for (const lang of ["tr", "en"] as const) {
      it(`${lang}.md: unreviewed, no digits, only and every known placeholder, no hype or prediction words`, () => {
        const file = read(id, `${lang}.md`);
        expect(file).toMatch(/factChecked: false\nlanguageReviewed: false/);
        const body = bodyOf(file);
        expect(body).not.toMatch(/[0-9]/);
        expect(body).not.toContain("!");
        const used = [...body.matchAll(/\{([^}]*)\}/g)].map((m) => m[1]!);
        expect(new Set(used)).toEqual(new Set(placeholders));
        expect(body).not.toMatch(/^#{1,2} /m);
        // The editorial lint's word-start matching: HYPE_WORDS, prediction phrases, "!" and quotes.
        expect(lintEventText(body, lang)).toEqual([]);
        expect(HYPE_WORDS[lang]!.length).toBeGreaterThan(0);
      });

      it(`${lang}.md: renders through Astro's Markdown pipeline and every placeholder fills`, async () => {
        const { code } = await (await satteri().createRenderer({})).render(bodyOf(read(id, `${lang}.md`)));
        const html = outlookProseHtml(id, code, lang);
        expect(html).not.toMatch(/[{}]/);
        expect(html).toMatch(/<h3[ >]/);
      });
    }
  });
}

describe("the drafts state the method facts", () => {
  it("method: no-prediction sentence, No-Change Line, trading day, separate periods, Basket", () => {
    const en = read("sources-outlook-method", "en.md");
    for (const fact of [
      "Nobody can reliably predict exchange rates.",
      "The No-Change Line is the latest Rate",
      "A trading day is a day on which TCMB publishes a Rate",
      "{horizons} trading days",
      "the last {window} trading days of TCMB EVDS data",
      "{lowerPercentile} of past moves",
      "{upperPercentile} of past moves",
      "applied to the latest Rate as percentage changes",
      "A move is the percentage change of the Rate over that many trading days.",
      "at least {minSeparate} separate, non-overlapping periods",
      "{basket}.",
      "weighted sum of the two Rates: {basketFormula}",
      "only on dates where both Rates come from the same source",
      "never filled in",
    ]) {
      expect(en).toContain(fact);
    }
    expect(read("sources-outlook-method", "tr.md")).toContain("Kimse döviz kurlarını güvenilir biçimde tahmin edemez.");
  });

  it("backtest: no look-ahead, the four rules, separate outcomes", () => {
    const en = read("sources-outlook-backtest", "en.md");
    for (const fact of [
      "from the data up to that day only, never from anything that came after it",
      "between {passMin} and {passMax}",
      "The target is {target}",
      "once more with only the most recent {recentWindow} trading days",
      "shown with a caution",
      "below {heldBelow}",
      "not shown at all",
      "about as many separate outcomes",
      "For {longestHorizon} trading days that count can be small",
      "both included",
      "the band is so wide that it tells you little",
      "not a promise or a probability about the future",
      "too few past moves or separate periods for a current band",
      "the horizon's number of trading days later",
    ]) {
      expect(en).toContain(fact);
    }
  });
});

describe("the new UI labels", () => {
  it("hold no digits in TR or EN (numbers enter through placeholders)", () => {
    for (const lang of ["tr", "en"]) {
      const labels = JSON.parse(readFileSync(new URL(`../../src/i18n/${lang}.json`, import.meta.url), "utf8")) as Record<string, string>;
      const keys = Object.keys(labels).filter((k) => /^Sources\.(outlook|backtest|window|aboutN|notTested|result|status)/.test(k));
      expect(keys.length).toBeGreaterThan(30);
      for (const k of keys) expect(labels[k], k).not.toMatch(/[0-9]/);
    }
  });
});
