import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOCALES, type LocaleCode } from "../../src/i18n/locales";

// Story 8.9 (D5): the UX-DR56 key strings exist in every language. For every LOCALES language (today tr, en, ar, ru) each key
// string's i18n keys and fixed texts exist, are non-empty and carry the same {placeholders} as
// English. Whether they carry the same meaning is a manual check (docs/launch/checklist.md, Story 8.9
// item 4); this test does not claim it.

type Lang = LocaleCode;
/** Every site locale (src/i18n/locales.ts), enabled or not. */
const LANGS: readonly Lang[] = LOCALES.map((l) => l.code);

/** Each UX-DR56 key string and where it lives: i18n keys and/or fixed-text ids (src/content/fixed/{id}/). */
const UX_DR56: Readonly<Record<string, { readonly keys?: readonly string[]; readonly fixed?: readonly string[] }>> = {
  "Stale data": { keys: ["Stale.banner"] },
  "Derived Rate (peg)": { fixed: ["derived-peg"] },
  "Derived Rate (through TRY)": { fixed: ["derived-through-try"] },
  "No marker": { keys: ["Chart.noExplanation"] },
  "Cause unclear": { keys: ["Event.causeUnclear", "Events.causeUnclear"] },
  "Outlook explanation": { fixed: ["outlook-explanation"] },
  "Outlook with failed periods": { keys: ["Outlook.cautionOne", "Outlook.cautionMany", "Outlook.cautionResult", "Outlook.cautionLink"] },
  "Outlook held back": { keys: ["Outlook.held", "Outlook.heldLink"] },
  "Lira Basket definition": { keys: ["Currency.basketCaption"] },
  "Learn chart credit": { keys: ["SeriesChart.caption"] },
  "Phase-2 search": { keys: ["Picker.phase2"] },
  "Missing translation": { keys: ["TranslationNotice.notYet", "TranslationNotice.showOther"] },
  "Survey Marker": { keys: ["Outlook.surveyYearEnd", "Outlook.surveyByDate"] },
  "Share confirmation": { keys: ["Share.copied"] },
  Disclaimer: { fixed: ["disclaimer"] },
};

/** The `{placeholder}` names in `text`, sorted and unique. */
const placeholders = (text: string): string[] => [...new Set([...text.matchAll(/\{([A-Za-z0-9_]+)\}/g)].map((m) => m[1] ?? ""))].sort();

/** A fixed text's Markdown body (after the frontmatter), or `undefined` when the file is missing. */
function fixedBody(id: string, lang: Lang): string | undefined {
  const url = new URL(`../../src/content/fixed/${id}/${lang}.md`, import.meta.url);
  if (!existsSync(url)) return undefined;
  const raw = readFileSync(url, "utf8");
  return /^﻿?---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(raw)?.[1] ?? raw;
}

type KeyStringSource = (lang: Lang) => { readonly messages: Readonly<Record<string, unknown>>; readonly fixed: (id: string) => string | undefined };

/** Every problem with the key strings: missing, empty, or with other placeholders than English. */
function keyStringProblems(source: KeyStringSource): string[] {
  const problems: string[] = [];
  const en = source("en");
  for (const [name, { keys = [], fixed = [] }] of Object.entries(UX_DR56)) {
    for (const lang of LANGS) {
      const here = source(lang);
      const texts: [string, unknown, unknown][] = [
        ...keys.map((k): [string, unknown, unknown] => [k, here.messages[k], en.messages[k]]),
        ...fixed.map((id): [string, unknown, unknown] => [`fixed ${id}`, here.fixed(id), en.fixed(id)]),
      ];
      for (const [where, value, english] of texts) {
        if (typeof value !== "string") problems.push(`${name}: ${where} is missing in ${lang}`);
        else if (value.trim() === "") problems.push(`${name}: ${where} is empty in ${lang}`);
        else if (typeof english === "string" && placeholders(value).join(",") !== placeholders(english).join(",")) {
          problems.push(`${name}: ${where} in ${lang} has {${placeholders(value).join("}, {")}}, English has {${placeholders(english).join("}, {")}}`);
        }
      }
    }
  }
  return problems;
}

const messagesOf = (lang: Lang): Record<string, unknown> =>
  JSON.parse(readFileSync(new URL(`../../src/i18n/${lang}.json`, import.meta.url), "utf8")) as Record<string, unknown>;
const real: KeyStringSource = (lang) => ({ messages: messagesOf(lang), fixed: (id) => fixedBody(id, lang) });

describe("UX-DR56 key strings (Story 8.9, D5)", () => {
  it("every key string exists, is non-empty and has the English placeholders in every LOCALES language", () => {
    expect(keyStringProblems(real)).toEqual([]);
  });

  it("maps all 15 UX-DR56 key strings, each to at least one i18n key or fixed text", () => {
    expect(Object.keys(UX_DR56)).toHaveLength(15);
    for (const [name, where] of Object.entries(UX_DR56)) expect((where.keys?.length ?? 0) + (where.fixed?.length ?? 0), name).toBeGreaterThan(0);
  });

  it("fails a missing key, an empty string, a missing fixed text and a placeholder mismatch", () => {
    const broken: KeyStringSource = (lang) => {
      const base = real(lang);
      if (lang === "ar") {
        const messages = { ...base.messages };
        delete messages["Share.copied"];
        messages["Stale.banner"] = " ";
        messages["Picker.phase2"] = "غير متاح بعد.";
        return { messages, fixed: (id) => (id === "disclaimer" ? undefined : base.fixed(id)) };
      }
      return base;
    };
    expect(keyStringProblems(broken)).toEqual([
      "Stale data: Stale.banner is empty in ar",
      "Phase-2 search: Picker.phase2 in ar has {}, English has {name}",
      "Share confirmation: Share.copied is missing in ar",
      "Disclaimer: fixed disclaimer is missing in ar",
    ]);
  });
});
