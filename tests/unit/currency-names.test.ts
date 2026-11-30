import { describe, expect, it } from "vitest";
import names from "../../src/i18n/currency-names.json";
import { CURRENCIES } from "../../src/lib/currencies";

const FIELDS = ["native", "tr", "en", "ar", "ru"] as const;
const table = names as Record<string, Partial<Record<(typeof FIELDS)[number], string>>>;

/** Codes in the registry that lack a non-empty name in some field, as `CODE.field`. */
function missingNames(codes: readonly string[], t: typeof table): string[] {
  return codes.flatMap((code) => FIELDS.filter((f) => !t[code]?.[f]?.trim()).map((f) => `${code}.${f}`));
}

describe("currency names", () => {
  const codes: string[] = CURRENCIES.map((c) => c.code);

  it("has native, tr, en, ar and ru names for every registry code", () => {
    expect(missingNames(codes, table)).toEqual([]);
  });

  it("lists no code that is not in the registry", () => {
    expect(Object.keys(table).filter((k) => !codes.includes(k))).toEqual([]);
  });

  it("has no fields beyond the five languages", () => {
    for (const entry of Object.values(table)) expect(Object.keys(entry).sort()).toEqual([...FIELDS].sort());
  });

  it("detects a registry code with no Arabic name", () => {
    const broken = structuredClone(table);
    delete broken.USD!.ar;
    expect(missingNames(codes, broken)).toEqual(["USD.ar"]);
  });
});
