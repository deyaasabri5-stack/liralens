import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { siteConfig } from "../../site.config";
import { currencyNameErrors } from "../../src/i18n/currency-name-checks";
import names from "../../src/i18n/currency-names.json";
import review from "../../src/i18n/currency-names-review.json";
import { CURRENCIES } from "../../src/lib/currencies";

const FIELDS = ["native", "tr", "en", "ar", "ru"] as const;
const table = names as Record<string, Partial<Record<(typeof FIELDS)[number], string>>>;
const codes: string[] = CURRENCIES.map((c) => c.code);
const EMPTY_REVIEW = { ar: {} as Record<string, string>, ru: {} as Record<string, string> };
/** A review record holding the current text of every name in `langs`. */
const reviewedAll = (langs: readonly ("ar" | "ru")[] = ["ar", "ru"]) => {
  const out: Record<string, Record<string, string>> = { ar: {}, ru: {} };
  for (const lang of langs) for (const code of codes) out[lang]![code] = table[code]![lang]!;
  return out;
};
const TR_EN = ["tr", "en"];

describe("currency names", () => {
  it("lists no code that is not in the registry", () => {
    expect(Object.keys(table).filter((k) => !codes.includes(k))).toEqual([]);
  });

  it("has no fields beyond the five languages", () => {
    for (const entry of Object.values(table)) expect(Object.keys(entry).sort()).toEqual([...FIELDS].sort());
  });
});

describe("currencyNameErrors (Story 7.1, D2)", () => {
  it("the real names and review record pass with the enabled locales today", () => {
    expect(currencyNameErrors(names, review, codes, siteConfig.locales.enabled)).toEqual([]);
  });

  it("the review record holds the current text of every ar and ru name (reviewed 2027-01-01)", () => {
    expect(review).toEqual(reviewedAll());
  });

  it("names a registry code with no Arabic name as CODE.ar", () => {
    const broken = structuredClone(table);
    delete broken.USD!.ar;
    expect(currencyNameErrors(broken, EMPTY_REVIEW, codes, TR_EN)).toEqual([
      "USD.ar: missing name (src/i18n/currency-names.json)",
    ]);
  });

  it("lists every missing, empty or blank name, and a code with no entry at all", () => {
    const broken = structuredClone(table);
    broken.EUR!.ru = "";
    broken.GBP!.native = "  ";
    delete broken.TRY;
    const errors = currencyNameErrors(broken, EMPTY_REVIEW, codes, TR_EN);
    expect(errors).toEqual([
      ...FIELDS.map((f) => `TRY.${f}: missing name (src/i18n/currency-names.json)`),
      "EUR.ru: missing name (src/i18n/currency-names.json)",
      "GBP.native: missing name (src/i18n/currency-names.json)",
    ]);
  });

  it("fails on an unknown code in the names file", () => {
    const broken = { ...structuredClone(table), XXX: { native: "x", tr: "x", en: "x", ar: "x", ru: "x" } };
    expect(currencyNameErrors(broken, EMPTY_REVIEW, codes, TR_EN)).toEqual([
      "XXX: listed in src/i18n/currency-names.json but not a registry code (src/lib/currencies.ts)",
    ]);
  });

  it("fails on an unknown code in the review record", () => {
    expect(currencyNameErrors(names, { ar: { USD: table.USD!.ar!, XXX: "x" }, ru: { YYY: "y" } }, codes, TR_EN)).toEqual([
      "src/i18n/currency-names-review.json: ar lists XXX, which is not a registry code (src/lib/currencies.ts)",
      "src/i18n/currency-names-review.json: ru lists YYY, which is not a registry code (src/lib/currencies.ts)",
    ]);
  });

  it("fails on a malformed review record", () => {
    expect(currencyNameErrors(names, { ar: {} }, codes, TR_EN)).toEqual([
      'src/i18n/currency-names-review.json: "ru" must be an object of currency code → reviewed name text',
    ]);
    expect(currencyNameErrors(names, { ar: ["USD"], ru: { USD: 1 } }, codes, TR_EN)).toEqual([
      'src/i18n/currency-names-review.json: "ar" must be an object of currency code → reviewed name text',
      'src/i18n/currency-names-review.json: "ru" must be an object of currency code → reviewed name text',
    ]);
    expect(currencyNameErrors(names, { ar: {}, ru: {}, tr: {} }, codes, TR_EN)).toEqual([
      'src/i18n/currency-names-review.json: unexpected key "tr" (only ar, ru)',
    ]);
    expect(currencyNameErrors(names, [], codes, TR_EN)).toEqual([
      'src/i18n/currency-names-review.json: not an object { "ar": {...}, "ru": {...} }',
    ]);
  });

  describe("review gate", () => {
    it("is off while ar and ru are disabled, even with empty reviewed records", () => {
      expect(currencyNameErrors(names, EMPTY_REVIEW, codes, TR_EN)).toEqual([]);
    });

    it("with ar enabled, names every code missing from the reviewed ar record", () => {
      const reviewed = reviewedAll(["ar"]);
      delete reviewed.ar!.USD;
      expect(currencyNameErrors(names, reviewed, codes, [...TR_EN, "ar"])).toEqual([
        "USD.ar: name is not Language-Reviewed (src/i18n/currency-names-review.json), but ar is enabled in site.config.ts",
      ]);
    });

    it("with ru enabled and nothing reviewed, fails for every registry code; ar stays ungated", () => {
      const errors = currencyNameErrors(names, EMPTY_REVIEW, codes, [...TR_EN, "ru"]);
      expect(errors).toHaveLength(codes.length);
      expect(errors.every((e) => /^[A-Z]+\.ru: name is not Language-Reviewed/.test(e))).toBe(true);
    });

    it("passes when every code is reviewed with its current text in each enabled language", () => {
      expect(currencyNameErrors(names, reviewedAll(), codes, ["tr", "en", "ar", "ru"])).toEqual([]);
    });

    it("fails for a name edited since its review, naming CODE.lang", () => {
      const edited = structuredClone(table);
      edited.EUR!.ru = "евро (изменено)";
      expect(currencyNameErrors(edited, reviewedAll(), codes, ["tr", "en", "ar", "ru"])).toEqual([
        "EUR.ru: name changed since its Language-Review (src/i18n/currency-names.json no longer matches src/i18n/currency-names-review.json), but ru is enabled in site.config.ts",
      ]);
      // The same edit passes while ru is disabled.
      expect(currencyNameErrors(edited, reviewedAll(), codes, ["tr", "en", "ar"])).toEqual([]);
    });
  });
});

describe("scripts/check-currency-names.ts end to end", () => {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const run = (env: Record<string, string> = {}) =>
    spawnSync(process.execPath, [join(root, "scripts", "check-currency-names.ts")], {
      cwd: root,
      env: { ...process.env, ...env },
      encoding: "utf8",
    });

  it("passes on the real files", () => {
    const res = run();
    expect(res.stderr).toBe("");
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("check-currency-names: ok");
  });

  it("exits 1 naming CODE.ar when an Arabic name is deleted", () => {
    const dir = mkdtempSync(join(tmpdir(), "ll-names-"));
    try {
      const broken = structuredClone(table);
      delete broken.SAR!.ar;
      const file = join(dir, "currency-names.json");
      writeFileSync(file, JSON.stringify(broken));
      const res = run({ CURRENCY_NAMES_FILE: file });
      expect(res.status).toBe(1);
      expect(res.stderr).toContain("SAR.ar: missing name");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("with ar enabled, exits 1 on an empty review record, naming USD.ar", () => {
    const dir = mkdtempSync(join(tmpdir(), "ll-names-"));
    try {
      const file = join(dir, "review.json");
      writeFileSync(file, JSON.stringify(EMPTY_REVIEW));
      const res = run({ CURRENCY_NAMES_ENABLED_LOCALES: "tr,en,ar", CURRENCY_NAMES_REVIEW_FILE: file });
      expect(res.status).toBe(1);
      expect(res.stderr).toContain("USD.ar: name is not Language-Reviewed");
      expect(res.stderr).not.toContain(".ru:");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("runs in npm run lint and npm run build", () => {
    const { scripts } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(scripts.lint).toContain("node scripts/check-currency-names.ts");
    expect(scripts.build).toContain("node scripts/check-currency-names.ts");
  });
});
