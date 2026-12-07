import { describe, expect, it } from "vitest";
import { formatAmount, MAX_AMOUNT_DIGITS, parseAmount, type ParseResult } from "../../src/i18n/format";
import { LOCALES, type LocaleCode } from "../../src/i18n/locales";

const LANGS = LOCALES.map((l) => l.code);
const ok = (value: number): ParseResult => ({ ok: true, value });
const fail = (reason: string) => ({ ok: false, reason });

describe("parseAmount: per-language separators", () => {
  it.each([
    ["tr", "2.500", 2500],
    ["tr", "2.500,75", 2500.75],
    ["tr", "1.234.567,8", 1234567.8],
    ["tr", "2500", 2500],
    ["tr", ",5", 0.5],
    ["tr", "12,", 12],
    ["en", "2.500", 2.5],
    ["en", "2,500", 2500],
    ["en", "1,234,567.89", 1234567.89],
    ["en", ".5", 0.5],
    ["ru", "3 482,00", 3482],
    ["ru", "3\u00A0482,5", 3482.5],
    ["ru", "3\u2009482,5", 3482.5],
    ["ru", "3\u202F482,5", 3482.5],
    ["ru", "2.5", 2.5],
    ["ru", "2500", 2500],
    ["ar", "2,500.5", 2500.5],
    ["ar", "2\u066C500\u066B5", 2500.5],
    ["ar", "\u0662\u0665\u0660\u0660\u066B\u0665", 2500.5],
    ["ar", "\u06F2\u06F5\u06F0\u06F0.\u06F5", 2500.5],
    ["ar", "\u200E3,482.00", 3482],
  ] as const)("%s reads %j as %d", (lang, input, value) => {
    expect(parseAmount(input, lang)).toEqual(ok(value));
  });

  it("normalises Eastern Arabic and Persian digits in every language", () => {
    expect(parseAmount("\u0662\u0665\u0660\u0660", "tr")).toEqual(ok(2500));
    expect(parseAmount("\u06F1\u06F2\u06F3\u066B", "ar")).toEqual(ok(123));
    expect(parseAmount("\u06F1\u06F2,\u06F5", "ru")).toEqual(ok(12.5));
  });

  it("strips pasted currency symbols and spaces", () => {
    expect(parseAmount("₺ 1.234,50", "tr")).toEqual(ok(1234.5));
    expect(parseAmount("  $1,234.50 ", "en")).toEqual(ok(1234.5));
    expect(parseAmount("€ 99", "en")).toEqual(ok(99));
    expect(parseAmount("1 234,50 ₽", "ru")).toEqual(ok(1234.5));
    expect(parseAmount("£\t7", "ar")).toEqual(ok(7));
  });
});

describe("parseAmount: invalid input gives a typed reason", () => {
  it.each(LANGS)("rejects the matrix cases in %s", (lang) => {
    expect(parseAmount("12a", lang)).toEqual(fail("invalid-character"));
    expect(parseAmount("1,2,3.4.5", lang)).toMatchObject({ ok: false });
    expect(parseAmount("-5", lang)).toEqual(fail("negative"));
    expect(parseAmount("\u22125", lang)).toEqual(fail("negative"));
    expect(parseAmount("1234567890123", lang)).toEqual(fail("too-many-digits"));
    expect(parseAmount("", lang)).toEqual(fail("empty"));
    expect(parseAmount("   ", lang)).toEqual(fail("empty"));
    expect(parseAmount("₺", lang)).toEqual(fail("empty"));
  });

  it("names two decimal separators", () => {
    expect(parseAmount("1,2,3.4.5", "en")).toEqual(fail("multiple-decimal-separators"));
    expect(parseAmount("1,2,3.4.5", "tr")).toEqual(fail("multiple-decimal-separators"));
    expect(parseAmount("1,2,3.4.5", "ar")).toEqual(fail("multiple-decimal-separators"));
    expect(parseAmount("1,2,3.4.5", "ru")).toEqual(fail("multiple-decimal-separators"));
    expect(parseAmount("1.2.3", "ru")).toEqual(fail("multiple-decimal-separators"));
    expect(parseAmount("1,5,0", "tr")).toEqual(fail("multiple-decimal-separators"));
    expect(parseAmount("1.5.0", "en")).toEqual(fail("multiple-decimal-separators"));
    expect(parseAmount("1\u066B5\u066B0", "ar")).toEqual(fail("multiple-decimal-separators"));
  });

  it("rejects grouping that is not between groups of three integer digits", () => {
    expect(parseAmount("2.5", "tr")).toEqual(fail("misplaced-grouping"));
    expect(parseAmount("25,00", "en")).toEqual(fail("misplaced-grouping"));
    expect(parseAmount("1234,567", "en")).toEqual(fail("misplaced-grouping"));
    expect(parseAmount("1.234,5", "en")).toEqual(fail("misplaced-grouping"));
    expect(parseAmount(",", "en")).toEqual(fail("misplaced-grouping"));
  });

  it("rejects letters, other symbols and other languages' separators", () => {
    expect(parseAmount("1e5", "en")).toEqual(fail("invalid-character"));
    expect(parseAmount("12 TL", "tr")).toEqual(fail("invalid-character"));
    expect(parseAmount("+5", "en")).toEqual(fail("invalid-character"));
    expect(parseAmount("50%", "en")).toEqual(fail("invalid-character"));
    expect(parseAmount("2\u066B5", "en")).toEqual(fail("invalid-character"));
  });

  it("rejects whitespace between digits except Russian groups of three", () => {
    expect(parseAmount("12 34", "en")).toEqual(fail("invalid-character"));
    expect(parseAmount("1 234,5", "tr")).toEqual(fail("invalid-character"));
    expect(parseAmount("1\u00A0234", "ar")).toEqual(fail("invalid-character"));
    expect(parseAmount("3 4 82,00", "ru")).toEqual(fail("misplaced-grouping"));
    expect(parseAmount("12 34", "ru")).toEqual(fail("misplaced-grouping"));
    expect(parseAmount("3  482", "ru")).toEqual(fail("misplaced-grouping"));
    expect(parseAmount("1 234 567", "ru")).toEqual(ok(1234567));
  });

  it("strips currency symbols only at the ends", () => {
    expect(parseAmount("1$2", "en")).toEqual(fail("invalid-character"));
    expect(parseAmount("1₺234", "tr")).toEqual(fail("invalid-character"));
    expect(parseAmount("$ 12 $", "en")).toEqual(ok(12));
  });

  it("names mixed Russian decimal separators", () => {
    expect(parseAmount("1,2.3", "ru")).toEqual(fail("multiple-decimal-separators"));
    expect(parseAmount("1.2,3", "ru")).toEqual(fail("multiple-decimal-separators"));
    expect(parseAmount("1 234.5,6", "ru")).toEqual(fail("multiple-decimal-separators"));
    expect(parseAmount("1,23 4", "ru")).toEqual(fail("misplaced-grouping"));
  });

  it("treats only a leading minus or dash as negative", () => {
    expect(parseAmount("\u20135", "en")).toEqual(fail("negative"));
    expect(parseAmount(" -5", "tr")).toEqual(fail("negative"));
    expect(parseAmount("5-3", "en")).toEqual(fail("invalid-character"));
    expect(parseAmount("5\u2212", "en")).toEqual(fail("invalid-character"));
    expect(parseAmount("+5", "ru")).toEqual(fail("invalid-character"));
  });

  it("does not count leading zeros toward the digit limit", () => {
    expect(parseAmount("0000000000001", "en")).toEqual(ok(1));
    expect(parseAmount("000123456789012", "en")).toEqual(ok(123456789012));
    expect(parseAmount("0,123456789012", "tr")).toEqual(ok(0.123456789012));
    expect(parseAmount("0001234567890123", "en")).toEqual(fail("too-many-digits"));
  });

  it(`allows exactly ${MAX_AMOUNT_DIGITS} digits, fraction included`, () => {
    expect(parseAmount("123456789012", "en")).toEqual(ok(123456789012));
    expect(parseAmount("1234567890.12", "en")).toEqual(ok(1234567890.12));
    expect(parseAmount("1234567890.123", "en")).toEqual(fail("too-many-digits"));
    expect(parseAmount("1.234.567.890.123", "tr")).toEqual(fail("too-many-digits"));
  });
});

describe("parseAmount(formatAmount(x)) round trip", () => {
  const SAMPLES = [0, 0.5, 1, 2.5, 12.34, 999.99, 1000, 2500, 3482, 34.82, 1234567.89, 9999999999.99];
  it.each(LANGS)("returns x in %s", (lang: LocaleCode) => {
    for (const x of SAMPLES) expect(parseAmount(formatAmount(x, lang), lang)).toEqual(ok(x));
  });
});

describe("parseAmount: Arabic and Russian matrix (Story 7.1)", () => {
  it.each([
    ["٣٬٤٨٢٫٥", "Eastern Arabic digits with ٬ grouping and ٫ decimal"],
    ["۳,۴۸۲.۵", "Persian digits with , grouping and . decimal"],
    ["3,482.5", "Western digits"],
    ["\u0663\u0664\u0668\u0662\u066B\u0665", "Eastern Arabic digits with \u066B decimal and no grouping"],
  ])("ar reads %j (%s) as 3482.5", (input) => {
    expect(parseAmount(input, "ar")).toEqual(ok(3482.5));
  });

  it.each([
    ["3 482,5", "space"],
    ["3 482,5", "no-break space"],
    ["3 482,5", "thin space"],
    ["3\u202F482,5", "narrow no-break space"],
  ])("ru reads %j (%s grouping) as 3482.5", (input) => {
    expect(parseAmount(input, "ru")).toEqual(ok(3482.5));
  });

  it("reads the ambiguous 1,234 per language: 1234 in en/ar, 1.234 in tr/ru", () => {
    expect(parseAmount("1,234", "en")).toEqual(ok(1234));
    expect(parseAmount("1,234", "ar")).toEqual(ok(1234));
    expect(parseAmount("1,234", "tr")).toEqual(ok(1.234));
    expect(parseAmount("1,234", "ru")).toEqual(ok(1.234));
  });

  it("rejects invalid Arabic and Russian input with a reason, never throwing", () => {
    expect(parseAmount("١٢أ", "ar")).toEqual(fail("invalid-character"));
    expect(parseAmount("12 руб", "ru")).toEqual(fail("invalid-character"));
    expect(parseAmount("1,2,3", "ru")).toEqual(fail("multiple-decimal-separators"));
    expect(parseAmount("1٫2٫3", "ar")).toEqual(fail("multiple-decimal-separators"));
    expect(parseAmount("-5", "ar")).toEqual(fail("negative"));
    expect(parseAmount("−5", "ru")).toEqual(fail("negative"));
    expect(parseAmount("١٢٣٤٥٦٧٨٩٠١٢٣", "ar")).toEqual(fail("too-many-digits"));
    expect(parseAmount("1 234 567 890 123", "ru")).toEqual(fail("too-many-digits"));
  });

  it("strips pasted symbols and edge spaces", () => {
    expect(parseAmount("₺ 1 234,50 ", "ru")).toEqual(ok(1234.5));
    expect(parseAmount("$3,482.00", "ar")).toEqual(ok(3482));
  });
});
