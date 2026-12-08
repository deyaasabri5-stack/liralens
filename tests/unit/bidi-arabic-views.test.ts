import { describe, expect, it } from "vitest";
import { crosshairAnnouncement, crosshairLabel } from "../../src/components/charts/crosshair";
import { seriesAnnouncement, seriesLabel, seriesTable, type SeriesPoint } from "../../src/components/charts/series";
import { chartCaptions } from "../../src/components/charts/range";
import { chartTable } from "../../src/components/charts/table";
import { loadOutlookFile, loadRatesFile } from "../../src/lib/data/load";
import { outlookView } from "../../src/lib/outlook-view";
import { comingUpAccessibleName } from "../../src/lib/home-upcoming-controller";
import { converterView, invalidMessage, withPair, type ConverterFixedTexts, type LatestRates } from "../../src/lib/converter-view";
import type { Observation, Rate } from "../../src/lib/data/schemas";
import { formatIsolatedList } from "../../src/i18n/format";
import { basketCaption, changeBadgeView, derivedCaption, rateCaption } from "../../src/lib/rate-view";
import { rateDateText, staleBannerText } from "../../src/lib/stale-view";
import { surveyMarkerView } from "../../src/lib/survey-view";

// Story 7.6 (D2, D8): every string composed for an Arabic page isolates its pair codes, numbers,
// percentages, dates and source names in U+2068…U+2069; TR/EN/RU strings never hold an isolate.

const FSI = "⁨";
const PDI = "⁩";
const ISOLATES = /[⁦-⁩]/;
const isolated = (s: string) => `${FSI}${s}${PDI}`;
const OTHER = ["en", "tr", "ru"] as const;

const usd: Rate = { pair: "USD/TRY", date: "2026-11-27", value: 34.714, source: "TCMB_EVDS", method: "direct" };
const usdPrev: Rate = { ...usd, date: "2026-11-26", value: 34 };
const sar: Rate = { pair: "SAR/TRY", date: "2026-11-26", value: 9.25, source: "TCMB_EVDS", method: "direct" };
const latest: LatestRates = { "USD/TRY": usd, "SAR/TRY": sar };
const TEXTS: ConverterFixedTexts = { peg: "peg", throughTry: "through {inputA} {inputB} ({caption})" };

describe("rate-view in Arabic", () => {
  it("isolates the source and date of the caption", () => {
    expect(rateCaption("ar", usd)).toBe(`${isolated("TCMB EVDS")} · ${isolated("27 نوفمبر 2026")}`);
    for (const lang of OTHER) expect(rateCaption(lang, usd)).not.toMatch(ISOLATES);
  });

  it("isolates each basket weight", () => {
    expect(basketCaption("ar")).toContain(isolated("50% USD"));
    for (const lang of OTHER) expect(basketCaption(lang)).not.toMatch(ISOLATES);
  });

  it("the Change badge label isolates pair, percent and date; the percent itself is bare", () => {
    const view = changeBadgeView("ar", usd, usdPrev)!;
    expect(view.label).toContain(isolated("USD/TRY"));
    expect(view.label).toContain(isolated("2.1%"));
    expect(view.percent).toBe("+2.1%");
    for (const lang of OTHER) expect(changeBadgeView(lang, usd, usdPrev)!.label).not.toMatch(ISOLATES);
  });
});

describe("isolated lists in Arabic", () => {
  it("isolates each derived input, with the Arabic 'and' between them", () => {
    const gbp: Rate = { ...usd, pair: "GBP/TRY", source: "ECB", method: "derived", inputs: ["ECB:EUR/GBP", "ECB:EUR/TRY"] };
    const caption = derivedCaption("ar", gbp);
    expect(caption?.kind === "calculated" && caption.text).toContain(`${isolated("ECB EUR/GBP")} و${isolated("ECB EUR/TRY")}`);
    expect(formatIsolatedList(["a", "b"], "en")).toBe("a and b");
  });
});

describe("converter-view in Arabic (D8)", () => {
  const state = (top: number) => withPair({ from: "TRY", to: "SAR", top, bottom: null }, "TRY", "SAR", latest);

  it("isolates each amount+code unit of the result", () => {
    const v = converterView("ar", state(2500), latest, TEXTS);
    expect(v.result).toMatch(new RegExp(`^${FSI}2,500\\.00 TRY${PDI} = ${FSI}[0-9.,]+ SAR${PDI}$`));
    expect(v.caption).toContain(isolated("1 TRY"));
    expect(v.caption).toContain(isolated("26 نوفمبر 2026"));
  });

  it("joins the announcement with the Arabic comma and isolates each part", () => {
    const v = converterView("ar", state(2500), latest, TEXTS);
    expect(v.announcement).toBe(`${v.result}، ${isolated("TCMB EVDS")}، ${isolated("26 نوفمبر 2026")}`);
  });

  it("isolates the example in the invalid message", () => {
    expect(invalidMessage("ar")).toContain(isolated("2,500.50"));
  });

  it("other languages: no isolates, ', ' separator", () => {
    for (const lang of OTHER) {
      const v = converterView(lang, state(2500), latest, TEXTS);
      for (const s of [v.result, v.caption ?? "", v.announcement ?? "", invalidMessage(lang)]) expect(s).not.toMatch(ISOLATES);
      expect(v.announcement).toContain(", TCMB EVDS, ");
    }
  });
});

describe("History chart strings in Arabic", () => {
  it("the Crosshair label isolates date, Rate and source", () => {
    expect(crosshairLabel(usd, "ar")).toEqual([isolated("27 نوفمبر 2026"), isolated("34.7140"), isolated("TCMB EVDS")]);
    for (const lang of OTHER) for (const line of crosshairLabel(usd, lang)) expect(line).not.toMatch(ISOLATES);
  });

  it("the live region keeps the order date, Rate, change, source with isolated values", () => {
    const text = crosshairAnnouncement([usdPrev, usd], 1, "ar");
    const at = (s: string) => text.indexOf(isolated(s));
    expect(at("27 نوفمبر 2026")).toBeGreaterThanOrEqual(0);
    expect(at("27 نوفمبر 2026")).toBeLessThan(at("34.7140"));
    expect(at("34.7140")).toBeLessThan(text.indexOf("2.1%"));
    expect(text.indexOf("2.1%")).toBeLessThan(at("TCMB EVDS"));
    for (const lang of OTHER) expect(crosshairAnnouncement([usdPrev, usd], 1, lang)).not.toMatch(ISOLATES);
  });

  it("the table caption isolates its values; lone-value cells stay bare (a <bdi> in the DOM)", () => {
    const model = chartTable([usdPrev, usd], "1M", "USD/TRY", "ar");
    const row = model.rows[1]!;
    expect(row.map((c) => c.text)).toEqual(["27 نوفمبر 2026", "34.7140", "+2.1%"]);
    expect(model.caption).toContain(isolated("USD/TRY"));
    for (const lang of OTHER) {
      const m = chartTable([usdPrev, usd], "1M", "USD/TRY", lang);
      expect(JSON.stringify(m)).not.toMatch(ISOLATES);
    }
  });
});

describe("chart captions over two Data Sources in Arabic", () => {
  const ecb: Rate = { ...usd, date: "2026-11-27", source: "ECB" };
  const records = [usdPrev, ecb];

  it("chartCaptions: each source isolated, joined with the Arabic 'and'", () => {
    const { source } = chartCaptions(records, "USD/TRY", false, "ar");
    expect(source).toContain(`${isolated("TCMB EVDS")} و${isolated("ECB")}`);
    expect(chartCaptions(records, "USD/TRY", false, "en").source).not.toMatch(ISOLATES);
  });

  it("chartTable: the caption's source list isolates each item", () => {
    const { caption } = chartTable(records, "1M", "USD/TRY", "ar");
    expect(caption).toContain(`${isolated("TCMB EVDS")} و${isolated("ECB")}`);
    expect(chartTable(records, "1M", "USD/TRY", "en").caption).not.toMatch(ISOLATES);
  });
});

describe("Outlook caption in Arabic", () => {
  it("isolates the source and the date", () => {
    const file = loadOutlookFile("USD", "tests/fixtures/site-data");
    if (file === null) throw new Error("no fixture Outlook file");
    const rates = loadRatesFile("USD", "tests/fixtures/site-data");
    const caption = outlookView("USD", file, rates, "ar").caption;
    expect(caption).toMatch(new RegExp(`^${FSI}TCMB EVDS${PDI} · ${FSI}[^${PDI}]*\\d{4}${PDI}$`));
    expect(outlookView("USD", file, rates, "en").caption).not.toMatch(ISOLATES);
  });
});

describe("Learn series strings in Arabic", () => {
  const point: SeriesPoint = { date: "2026-10-01", value: 47.1, source: "TUIK_EVDS" };

  it("isolates the label lines and announcement values; table cells stay bare", () => {
    for (const line of seriesLabel(point, "cpi-yoy", "ar")) expect(line.startsWith(FSI) && line.endsWith(PDI)).toBe(true);
    const row = seriesTable([point], "cpi-yoy", "all", "ar").rows[0]!;
    for (const cell of row) expect(cell).not.toMatch(ISOLATES);
    expect(seriesAnnouncement(point, "cpi-yoy", "ar")).toMatch(ISOLATES);
    for (const lang of OTHER) {
      expect(seriesLabel(point, "cpi-yoy", lang).join("")).not.toMatch(ISOLATES);
      expect(JSON.stringify(seriesTable([point], "cpi-yoy", "all", lang))).not.toMatch(ISOLATES);
      expect(seriesAnnouncement(point, "cpi-yoy", lang)).not.toMatch(ISOLATES);
    }
  });
});

describe("other composed strings in Arabic", () => {
  it("the Stale banner isolates its date", () => {
    expect(staleBannerText("ar", "2026-10-27")).toContain(isolated("27 أكتوبر 2026"));
    for (const lang of OTHER) expect(staleBannerText(lang, "2026-10-27")).not.toMatch(ISOLATES);
    // The fresh Rate Date line (approved 2026-12-08) too.
    expect(rateDateText("ar", "2026-10-27")).toContain(isolated("27 أكتوبر 2026"));
    for (const lang of OTHER) expect(rateDateText(lang, "2026-10-27")).not.toMatch(ISOLATES);
  });

  it("the Survey Marker isolates its values", () => {
    const obs: Observation[] = [
      { series: "survey-usd-try", date: "2026-11-01", surveyDate: "2026-11-01", targetDate: "2026-12-31", value: 42.5, source: "TCMB_SURVEY" } as Observation,
    ];
    const view = surveyMarkerView(obs, "ar", "2026-11-30")!;
    expect(view.sentence).toContain(isolated("42.50"));
    expect(view.targetLine).toContain(isolated("31 ديسمبر 2026"));
    expect(surveyMarkerView(obs, "en", "2026-11-30")!.sentence).not.toMatch(ISOLATES);
  });

  it("the Coming up card name isolates date and source in Arabic only", () => {
    const caption = { date: "3 ديسمبر 2026", source: "TCMB", lang: "ar" };
    expect(comingUpAccessibleName("قادم", "x", caption)).toBe(`قادم: x, ${isolated("3 ديسمبر 2026")} · ${isolated("TCMB")}`);
    expect(comingUpAccessibleName("Coming up", "x", { date: "3 Dec 2026", source: "TCMB", lang: "en" })).toBe(
      "Coming up: x, 3 Dec 2026 · TCMB",
    );
  });
});
