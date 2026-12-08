import { describe, expect, it } from "vitest";
import {
  AMOUNT_DECIMALS,
  RATE_DECIMALS,
  formatAmount,
  formatChartTick,
  formatExactNumber,
  formatLevelPercent,
  formatList,
  formatLongMonth,
  formatMonth,
  formatPercent,
  formatRate,
  formatRateDate,
  formatRateDateRange,
  formatTimeOfDay,
  formatWholeNumber,
  formatWholePercent,
} from "../../src/i18n/format";
import { LOCALES } from "../../src/i18n/locales";

const LANGS = LOCALES.map((l) => l.code);
const MINUS = "\u2212";
/** Russian grouping and the space before `%`: always U+00A0, whatever the engine emits. */
const NBSP = "\u00A0";
const BIDI_MARKS = /[\u200E\u200F\u061C\u202A-\u202E\u2066-\u2069]/;
const ARABIC_INDIC = /[\u0660-\u0669\u06F0-\u06F9]/;

describe("formatRate (4 decimals) and formatAmount (2 decimals)", () => {
  it("formats TR with , decimal and . grouping", () => {
    expect(formatRate(34.82, "tr")).toBe("34,8200");
    expect(formatAmount(3482, "tr")).toBe("3.482,00");
    expect(formatAmount(1234567.891, "tr")).toBe("1.234.567,89");
  });

  it("formats EN with . decimal and , grouping", () => {
    expect(formatRate(34.82, "en")).toBe("34.8200");
    expect(formatAmount(3482, "en")).toBe("3,482.00");
    expect(formatAmount(1234567.891, "en")).toBe("1,234,567.89");
  });

  it("formats AR with Western digits, . decimal and , grouping, without direction marks", () => {
    expect(formatRate(34.82, "ar")).toBe("34.8200");
    expect(formatAmount(3482, "ar")).toBe("3,482.00");
    expect(formatAmount(-3482, "ar")).toBe(`${MINUS}3,482.00`);
  });

  it("formats RU with , decimal and U+00A0 grouping", () => {
    expect(formatRate(34.82, "ru")).toBe("34,8200");
    expect(formatAmount(3482, "ru")).toBe(`3${NBSP}482,00`);
    expect(formatAmount(1234567.891, "ru")).toBe(`1${NBSP}234${NBSP}567,89`);
    expect(formatAmount(3482, "ru")).not.toContain(" ");
  });

  it("rounds rather than truncates", () => {
    expect(formatRate(34.82345, "en")).toBe("34.8235");
    expect(formatAmount(0.005, "en")).toBe("0.01");
    expect(formatAmount(0, "tr")).toBe("0,00");
  });

  it.each(LANGS)("never shows a minus on zero or on a value that rounds to zero (%s)", (lang) => {
    for (const v of [-0, -0.001, -0.004999]) {
      expect(formatAmount(v, lang)).toBe(formatAmount(0, lang));
      expect(formatAmount(v, lang)).not.toMatch(/[\u2212-]/);
    }
    expect(formatRate(-0.00001, lang)).toBe(formatRate(0, lang));
    expect(formatRate(-0, lang)).not.toMatch(/[\u2212-]/);
    expect(formatAmount(-0.005, lang)).toContain(MINUS);
  });

  it.each(LANGS)("never emits Arabic-Indic digits, direction marks or a hyphen-minus (%s)", (lang) => {
    for (const out of [formatRate(-1234.56789, lang), formatAmount(-98765.4, lang), formatPercent(-12.34, lang)]) {
      expect(out).not.toMatch(ARABIC_INDIC);
      expect(out).not.toMatch(BIDI_MARKS);
      expect(out).not.toContain("-");
      expect(out).toContain(MINUS);
    }
  });

  it("rejects non-finite numbers and unknown languages", () => {
    expect(() => formatRate(Number.NaN, "en")).toThrow(RangeError);
    expect(() => formatAmount(Number.POSITIVE_INFINITY, "tr")).toThrow(RangeError);
    expect(() => formatPercent(Number.NaN, "ru")).toThrow(RangeError);
    // @ts-expect-error: not a language in the locale table
    expect(() => formatAmount(1, "de")).toThrow(/Unknown language/);
  });
});

describe("formatPercent (percent points, 1 decimal, explicit sign, U+2212)", () => {
  it.each([
    ["tr", `${MINUS}%1,2`, "+%2,1"],
    ["en", `${MINUS}1.2%`, "+2.1%"],
    ["ar", `${MINUS}1.2%`, "+2.1%"],
  ] as const)("%s: \u22121.234 and 2.1", (lang, down, up) => {
    expect(formatPercent(-1.234, lang)).toBe(down);
    expect(formatPercent(2.1, lang)).toBe(up);
  });

  it("ru: \u22121.234 and 2.1, with an NBSP-type space before %", () => {
    expect(formatPercent(-1.234, "ru")).toBe(`${MINUS}1,2${NBSP}%`);
    expect(formatPercent(2.1, "ru")).toBe(`+2,1${NBSP}%`);
  });

  it.each(LANGS)("shows no sign for a change that rounds to zero (%s)", (lang) => {
    for (const v of [0, -0, 0.04, -0.04]) {
      const out = formatPercent(v, lang);
      expect(out).not.toMatch(/[+\-\u2212]/);
      expect(out).toMatch(/0[.,]0/);
    }
  });
});

describe("formatPercent with { signed: false }", () => {
  it.each([
    ["tr", "%2,1", "%1,2"],
    ["en", "2.1%", "1.2%"],
    ["ar", "2.1%", "1.2%"],
    ["ru", `2,1${NBSP}%`, `1,2${NBSP}%`],
  ] as const)("%s: the magnitude with no sign", (lang, up, down) => {
    expect(formatPercent(2.1, lang, { signed: false })).toBe(up);
    expect(formatPercent(-1.234, lang, { signed: false })).toBe(down);
  });

  it.each(LANGS)("zero and tiny changes have no sign (%s)", (lang) => {
    for (const v of [0, -0, 0.04, -0.04]) expect(formatPercent(v, lang, { signed: false })).not.toMatch(/[+\-\u2212]/);
  });

  it("keeps the explicit sign by default", () => {
    expect(formatPercent(2.1, "en", {})).toBe("+2.1%");
    expect(formatPercent(2.1, "en", { signed: true })).toBe("+2.1%");
  });
});

describe("formatList", () => {
  it("joins with the language's 'and'", () => {
    expect(formatList(["A", "B"], "en")).toBe("A and B");
    expect(formatList(["A", "B", "C"], "en")).toBe("A, B and C");
    expect(formatList(["A", "B"], "tr")).toBe("A ve B");
    expect(formatList(["A"], "tr")).toBe("A");
    expect(formatList([], "en")).toBe("");
  });

  it("rejects an unknown language", () => {
    // @ts-expect-error: not a language in the locale table
    expect(() => formatList(["A"], "de")).toThrow(/Unknown language/);
  });
});

describe("formatRateDate", () => {
  it.each(["0099-01-01", "0000-01-01", "1899-12-31"])("rejects the unsupported year in %j", (iso) => {
    expect(() => formatRateDate(iso, "en")).toThrow(/Unsupported year/);
  });

  it("accepts 1900-01-01, the earliest supported date", () => {
    expect(formatRateDate("1900-01-01", "en")).toBe("1 Jan 1900");
  });

  it("uses the Gregorian calendar for Arabic", () => {
    expect(formatRateDate("2026-03-20", "ar")).toBe("20 مارس 2026");
  });

  it.each([
    ["tr", "29 Kasım 2026"],
    ["en", "29 Nov 2026"],
    ["ar", "29 نوفمبر 2026"],
    ["ru", "29 нояб. 2026 г."],
  ] as const)("formats 2026-11-29 in %s", (lang, text) => {
    expect(formatRateDate("2026-11-29", lang)).toBe(text);
  });

  it("keeps the calendar day at year and month edges", () => {
    expect(formatRateDate("2005-01-03", "en")).toBe("3 Jan 2005");
    expect(formatRateDate("2026-12-31", "en")).toBe("31 Dec 2026");
    expect(formatRateDate("2024-02-29", "tr")).toBe("29 Şubat 2024");
  });

  it.each(["2026-02-30", "2026-13-01", "2026-1-5", "29.11.2026", "2026-11-29T00:00:00Z", ""])(
    "throws for %j",
    (iso) => {
      expect(() => formatRateDate(iso, "en")).toThrow(RangeError);
    },
  );
});

describe("formatChartTick (History Chart axis labels)", () => {
  it("month: short month and year", () => {
    expect(formatChartTick("2026-11-01", "en", "month")).toBe("Nov 2026");
    expect(formatChartTick("2026-11-01", "tr", "month")).toBe("Kas 2026");
    expect(formatChartTick("2026-11-01", "ar", "month")).toBe("نوفمبر 2026");
    expect(formatChartTick("2026-11-01", "ru", "month")).toBe("нояб. 2026 г.");
  });

  it("day: day and short month, no year", () => {
    expect(formatChartTick("2026-11-02", "en", "day")).toBe("2 Nov");
    expect(formatChartTick("2026-11-02", "tr", "day")).toBe("2 Kas");
    expect(formatChartTick("2026-11-02", "ar", "day")).toBe("2 نوفمبر");
    expect(formatChartTick("2026-11-02", "ru", "day")).toBe("2 нояб.");
    // UTC: the first of a month never shows as the last day of the previous one.
    expect(formatChartTick("2026-12-01", "en", "day")).toBe("1 Dec");
  });

  it("year: the year only", () => {
    expect(formatChartTick("2005-01-01", "en", "year")).toBe("2005");
    expect(formatChartTick("2026-01-01", "tr", "year")).toBe("2026");
  });

  it("reads the ISO date in UTC: 1 January never becomes the previous year", () => {
    for (const lang of LANGS) expect(formatChartTick("2010-01-01", lang, "year")).toBe("2010");
    expect(formatChartTick("2026-12-01", "en", "month")).toBe("Dec 2026");
  });

  it("rejects bad dates, units and languages", () => {
    expect(() => formatChartTick("2026-02-30", "en", "month")).toThrow(/Not a calendar date/);
    expect(() => formatChartTick("27.11.2026", "en", "year")).toThrow(/Not a YYYY-MM-DD/);
    expect(() => formatChartTick("2026-01-01", "en", "week" as "year")).toThrow(/Unknown tick unit/);
    expect(() => formatChartTick("2026-01-01", "xx" as "en", "year")).toThrow(/Unknown language/);
  });
});

describe("formatRateDateRange (Story 2.8)", () => {
  it.each([
    ["2025-03-10", "2025-03-24", "en", "10–24 Mar 2025"],
    ["2025-03-10", "2025-03-24", "tr", "10–24 Mart 2025"],
    ["2025-03-10", "2025-04-02", "en", "10 Mar – 2 Apr 2025"],
    ["2025-03-10", "2025-04-02", "tr", "10 Mart – 2 Nisan 2025"],
    ["2024-12-30", "2025-01-02", "en", "30 Dec 2024 – 2 Jan 2025"],
    ["2024-12-30", "2025-01-02", "tr", "30 Aralık 2024 – 2 Ocak 2025"],
    ["2025-03-10", "2025-03-10", "en", "10 Mar 2025"],
    ["2025-03-10", "2025-03-10", "tr", "10 Mart 2025"],
    ["2025-03-10", "2025-03-24", "ar", "10–24 مارس 2025"],
    ["2025-03-10", "2025-04-02", "ar", "10 مارس – 2 أبريل 2025"],
    ["2024-12-30", "2025-01-02", "ar", "30 ديسمبر 2024 – 2 يناير 2025"],
    ["2025-03-10", "2025-03-24", "ru", "10–24 мар. 2025 г."],
    ["2025-03-10", "2025-04-02", "ru", "10 мар. – 2 апр. 2025 г."],
    ["2024-12-30", "2025-01-02", "ru", "30 дек. 2024 г. – 2 янв. 2025 г."],
  ] as const)("%s to %s in %s", (start, end, lang, text) => {
    expect(formatRateDateRange(start, end, lang)).toBe(text);
  });

  it("has no bidi marks or non-Latin digits in Arabic", () => {
    const text = formatRateDateRange("2025-03-10", "2025-03-24", "ar");
    expect(text).not.toMatch(BIDI_MARKS);
    expect(text).not.toMatch(ARABIC_INDIC);
    expect(text).toContain("10–24");
  });

  it("throws for a start after the end, an invalid date or an unknown language", () => {
    expect(() => formatRateDateRange("2025-03-24", "2025-03-10", "en")).toThrow(RangeError);
    expect(() => formatRateDateRange("2025-02-30", "2025-03-10", "en")).toThrow(RangeError);
    expect(() => formatRateDateRange("2025-03-10", "2025-03-24", "xx" as "en")).toThrow(RangeError);
  });
});

describe("Story 3.5 helpers: decimals constants, whole numbers and percents, exact numbers, time of day", () => {
  it("RATE_DECIMALS and AMOUNT_DECIMALS are the decimals formatRate and formatAmount show", () => {
    expect([RATE_DECIMALS, AMOUNT_DECIMALS]).toEqual([4, 2]);
    expect(formatRate(1, "en").split(".")[1]).toHaveLength(RATE_DECIMALS);
    expect(formatAmount(1, "en").split(".")[1]).toHaveLength(AMOUNT_DECIMALS);
  });

  it("formatWholePercent: a fraction as a whole percent, placed per locale, never signed", () => {
    expect(formatWholePercent(0.95, "en")).toBe("95%");
    expect(formatWholePercent(0.95, "tr")).toBe("%95");
    expect(formatWholePercent(0.95, "ru")).toBe(`95${NBSP}%`);
    expect(formatWholePercent(0.9, "ar")).not.toMatch(BIDI_MARKS);
    expect(formatWholePercent(-0.5, "en")).toBe("50%");
    // Float noise is allowed (0.07 × 100 = 7.000000000000001); a non-whole percent is not.
    expect(formatWholePercent(0.07, "en")).toBe("7%");
    expect(formatWholePercent(0.29, "tr")).toBe("%29");
    expect(() => formatWholePercent(0.975, "en")).toThrow(RangeError);
    expect(() => formatWholePercent(0.951, "en")).toThrow(RangeError);
    expect(() => formatWholePercent(Number.NaN, "en")).toThrow(RangeError);
  });

  it("formatWholeNumber: grouping per locale; throws for a fraction", () => {
    expect(formatWholeNumber(20, "en")).toBe("20");
    expect(formatWholeNumber(1000, "tr")).toBe("1.000");
    expect(formatWholeNumber(1000, "en")).toBe("1,000");
    expect(() => formatWholeNumber(1.5, "en")).toThrow(RangeError);
  });

  it("formatExactNumber: the decimals the value is written with, never rounded", () => {
    expect(formatExactNumber(0.3845, "en")).toBe("0.3845");
    expect(formatExactNumber(0.3845, "tr")).toBe("0,3845");
    expect(formatExactNumber(0.709, "tr")).toBe("0,709");
    expect(formatExactNumber(0.376, "en")).toBe("0.376");
    expect(formatExactNumber(3.75, "en")).toBe("3.75");
    expect(formatExactNumber(2, "en")).toBe("2");
    expect(() => formatExactNumber(1e-7, "en")).toThrow(RangeError);
    expect(() => formatExactNumber(Number.NaN, "en")).toThrow(RangeError);
  });

  it("formatTimeOfDay: HH:MM on the 24-hour clock in every language; throws for an impossible time", () => {
    for (const lang of LANGS) expect(formatTimeOfDay({ hour: 16, minute: 30 }, lang)).toBe("16:30");
    expect(formatTimeOfDay({ hour: 9, minute: 5 }, "tr")).toBe("09:05");
    expect(() => formatTimeOfDay({ hour: 24, minute: 0 }, "en")).toThrow(RangeError);
    expect(() => formatTimeOfDay({ hour: 1, minute: 60 }, "en")).toThrow(RangeError);
  });
});

describe("formatLongMonth (Survey Marker month, user decision 2026-12-08)", () => {
  it("gives the full month name and year in each language, Western digits, no direction marks", () => {
    expect(formatLongMonth("2026-11-01", "en")).toBe("November 2026");
    expect(formatLongMonth("2026-11-01", "tr")).toBe("Kasım 2026");
    expect(formatLongMonth("2026-11-01", "ar")).toBe("نوفمبر 2026");
    expect(formatLongMonth("2026-11-01", "ru")).toBe("ноябрь 2026 г.");
    expect(() => formatLongMonth("2026-11", "en")).toThrow(RangeError);
  });
});

describe("Story 6.5 helpers: formatMonth and formatLevelPercent (Learn charts)", () => {
  it("formats a month as short month and year in UTC, in every language", () => {
    expect(formatMonth("2026-10-01", "en")).toBe("Oct 2026");
    expect(formatMonth("2026-10-01", "tr")).toBe("Eki 2026");
    expect(formatMonth("2026-11-01", "ar")).toBe("نوفمبر 2026");
    expect(formatMonth("2026-11-01", "ru")).toBe("нояб. 2026 г.");
    // Any day of the month gives its month (no time-zone shift at either end).
    expect(formatMonth("2026-12-31", "en")).toBe("Dec 2026");
    expect(formatMonth("2026-01-01", "tr")).toBe("Oca 2026");
    for (const lang of LANGS) expect(formatMonth("2026-05-15", lang)).not.toMatch(/[\u0660-\u0669\u200E\u200F\u061C]/);
  });

  it("rejects bad dates and languages like formatRateDate", () => {
    expect(() => formatMonth("2026-02-30", "en")).toThrow(/Not a calendar date/);
    expect(() => formatMonth("2026-10", "en")).toThrow(/Not a YYYY-MM-DD/);
    expect(() => formatMonth("1899-12-01", "en")).toThrow(/Unsupported year/);
    expect(() => formatMonth("2026-10-01", "xx" as "en")).toThrow(/Unknown language/);
  });

  it("formats a level in percent with 1 decimal and no forced sign, in every language", () => {
    expect(formatLevelPercent(47.12, "en")).toBe("47.1%");
    expect(formatLevelPercent(47.12, "tr")).toBe("%47,1");
    expect(formatLevelPercent(47.12, "ar")).toBe("47.1%");
    expect(formatLevelPercent(47.12, "ru")).toBe("47,1\u00A0%");
    expect(formatLevelPercent(1234.56, "en")).toBe("1,234.6%");
    expect(formatLevelPercent(1234.56, "tr")).toBe("%1.234,6");
    // A negative level keeps its minus (U+2212); zero has none.
    expect(formatLevelPercent(-1.24, "en")).toBe(`${MINUS}1.2%`);
    expect(formatLevelPercent(-1.24, "tr")).toBe(`${MINUS}%1,2`);
    expect(formatLevelPercent(-0.04, "en")).toBe("0.0%");
    expect(formatLevelPercent(0, "ru")).toBe("0,0\u00A0%");
  });

  it("with { symbol: false } gives the number only", () => {
    expect(formatLevelPercent(47.1, "en", { symbol: false })).toBe("47.1");
    expect(formatLevelPercent(47.1, "tr", { symbol: false })).toBe("47,1");
    expect(formatLevelPercent(47.1, "ar", { symbol: false })).toBe("47.1");
    expect(formatLevelPercent(1234.5, "ru", { symbol: false })).toBe("1\u00A0234,5");
    expect(formatLevelPercent(-2, "en", { symbol: false })).toBe(`${MINUS}2.0`);
  });

  it("rejects non-finite values and unknown languages", () => {
    expect(() => formatLevelPercent(Number.NaN, "en")).toThrow(RangeError);
    expect(() => formatLevelPercent(Number.POSITIVE_INFINITY, "en", { symbol: false })).toThrow(RangeError);
    expect(() => formatLevelPercent(1, "xx" as "en")).toThrow(/Unknown language/);
  });
});
