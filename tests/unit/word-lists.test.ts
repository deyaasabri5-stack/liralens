import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOCALES } from "../../src/i18n/locales";
import {
  EXPECTATION_PHRASES as LINT_EXPECTATION,
  HYPE_WORDS as LINT_HYPE,
  PREDICTION_PHRASES as LINT_PREDICTION,
  lintEventText,
  lintUpcomingText,
} from "../../src/lib/content/editorial-lint";
import { EDITORIAL_WORDS, EXPECTATION_PHRASES, HYPE_WORDS, PREDICTION_PHRASES } from "../../src/lib/content/word-lists";

// Story 8.9 (D1): one shared per-language word list feeding every lint.

const baseline = JSON.parse(readFileSync(new URL("../fixtures/word-lists-baseline.json", import.meta.url), "utf8")) as Record<
  "hype" | "prediction" | "expectation",
  Record<string, string[]>
>;

describe("EDITORIAL_WORDS (Story 8.9, D1)", () => {
  it("has hype, prediction and expectation lists for every site locale (en, tr, ar, ru), and no fa list", () => {
    expect(Object.keys(EDITORIAL_WORDS).sort()).toEqual(LOCALES.map((l) => l.code).sort());
    for (const { code } of LOCALES) {
      for (const kind of ["hype", "prediction", "expectation"] as const) expect(EDITORIAL_WORDS[code]?.[kind].length, `${code} ${kind}`).toBeGreaterThan(0);
    }
    expect(Object.hasOwn(EDITORIAL_WORDS, "fa")).toBe(false);
  });

  it("keeps every entry of the lists as they were before Story 8.9 (no check gets weaker)", () => {
    for (const kind of ["hype", "prediction", "expectation"] as const) {
      for (const [lang, entries] of Object.entries(baseline[kind])) {
        const now = EDITORIAL_WORDS[lang]?.[kind] ?? [];
        for (const entry of entries) expect(now, `${kind} ${lang} "${entry}"`).toContain(entry);
      }
    }
  });

  it("the old per-kind names are views of EDITORIAL_WORDS, and editorial-lint re-exports the same objects", () => {
    for (const [lang, lists] of Object.entries(EDITORIAL_WORDS)) {
      expect(HYPE_WORDS[lang]).toBe(lists.hype);
      expect(PREDICTION_PHRASES[lang]).toBe(lists.prediction);
      expect(EXPECTATION_PHRASES[lang]).toBe(lists.expectation);
    }
    expect(LINT_HYPE).toBe(HYPE_WORDS);
    expect(LINT_PREDICTION).toBe(PREDICTION_PHRASES);
    expect(LINT_EXPECTATION).toBe(EXPECTATION_PHRASES);
  });

  it("the lists are moved, not copied: editorial-lint.ts holds no word list of its own", () => {
    const source = readFileSync(new URL("../../src/lib/content/editorial-lint.ts", import.meta.url), "utf8");
    for (const word of ["skyrocket", "çöktü", "انهيار", "обвал", "yükselecek", "ожидается"]) expect(source, word).not.toContain(`"${word}`);
  });

  it.each([
    ["will hit", "The dollar will hit 40 lira."],
    ["will rise", "The lira will rise next week."],
    ["the dollar will", "Analysts say the dollar will go on."],
    ["expected to reach", "The rate is expected to reach 40."],
    ["crash", "A crash in the lira."],
    ["explodes", "The dollar explodes."],
    ["skyrockets", "Inflation skyrockets."],
    ["good news", "Good news for savers."],
    ["bad news", "Bad news for importers."],
  ])("EN story example %j fails the Event lint", (_phrase, text) => {
    expect(lintEventText(text, "en").length).toBeGreaterThan(0);
  });

  it.each([
    ["tr", "Tasarruf sahipleri için iyi haber."],
    ["tr", "İthalatçılar için kötü haberler."],
    ["tr", "Kurun 40'a ulaşması bekleniyor."],
    ["ar", "خبر سار للمدخرين."],
    ["ar", "أخبار سيئة للمستوردين."],
    ["ar", "من المتوقع أن يصل السعر إلى 40."],
    ["ru", "Хорошая новость для вкладчиков."],
    ["ru", "Плохие новости для импортёров."],
    ["ru", "Ожидается достижение уровня 40."],
  ])("%s has a good news / bad news / expected to reach equivalent: %j fails", (lang, text) => {
    expect(lintEventText(text, lang).length).toBeGreaterThan(0);
  });

  it("expectation phrases stay Upcoming-only: the Event lint lets them pass, the Upcoming lint does not", () => {
    expect(lintEventText("The bank is going to meet on Thursday.", "en")).toEqual([]);
    expect(lintUpcomingText("The bank is going to meet on Thursday.", "en")).toContainEqual({ rule: "expectation phrase", match: "is going to" });
  });
});
