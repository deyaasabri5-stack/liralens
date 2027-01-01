import { readFileSync, readdirSync, lstatSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CURRENCIES } from "../../src/lib/currencies";

const root = fileURLToPath(new URL("../..", import.meta.url));
/**
 * Scanned: src/, pipeline/, scripts/ and root *.config.* files.
 * tests/ is exempt on purpose: tests must spell out the expected codes to check the registry.
 */
const SCAN_DIRS = ["src", "pipeline", "scripts"];
const ROOT_CONFIG = /\.config\.[^.]+$/;
/** The only files allowed to list currency codes (AD-15). */
const ALLOWED = new Set(["src/lib/currencies.ts", "src/i18n/currency-names.json", "src/i18n/currency-names-review.json"]);
const TEXT_EXT = /\.((c|m)?[jt]sx?|astro|json|jsonc|ya?ml|md)$/;
const REGISTRY = new Set<string>(CURRENCIES.map((c) => c.code));

/**
 * Distinct registry codes written as a quoted string ("USD", 'USD', `USD`) or an unquoted object
 * key (USD: …). A file with two or more is listing currencies. One code alone (a peg base) is fine.
 */
function listedCodes(text: string): string[] {
  const found = new Set<string>();
  for (const m of text.matchAll(/["'`]([A-Z]{3})["'`]|(?<![\w.$])([A-Z]{3})\s*:/g)) {
    const code = m[1] ?? m[2]!;
    if (REGISTRY.has(code)) found.add(code);
  }
  return [...found].sort();
}

function files(dir: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  return entries.flatMap((e) => {
    const full = join(dir, e);
    const st = lstatSync(full);
    if (st.isSymbolicLink()) return [];
    return st.isDirectory() ? files(full) : TEXT_EXT.test(e) ? [full] : [];
  });
}

describe("no hard-coded currency code lists", () => {
  it("detects arrays, object keys, union types and case chains", () => {
    expect(listedCodes('const x = ["USD","EUR"];')).toEqual(["EUR", "USD"]);
    expect(listedCodes("const x = [\n  'GBP',\n  'TRY',\n];")).toEqual(["GBP", "TRY"]);
    expect(listedCodes("const pegs = { JOD: 0.709, BHD: 0.376 };")).toEqual(["BHD", "JOD"]);
    expect(listedCodes('const names = { "SAR": "riyal", "AED": "dirham" };')).toEqual(["AED", "SAR"]);
    expect(listedCodes('type Code = "USD" | "EUR";')).toEqual(["EUR", "USD"]);
    expect(listedCodes('switch (c) {\n  case "RUB":\n  case `KZT`:\n    break;\n}')).toEqual(["KZT", "RUB"]);
  });

  it("allows a single code and non-registry upper-case words", () => {
    expect(listedCodes('const peg = { base: "USD" }; if (q === "USD") {}')).toEqual(["USD"]);
    expect(listedCodes('const s = ["ECB", "API"]; const o = { URL: 1, DIR: 2 };')).toEqual([]);
    expect(listedCodes("obj.USD: x; $EUR: y")).toEqual([]);
  });

  it("finds none in src/, pipeline/, scripts/ or root config files outside the registry", () => {
    const candidates = [
      ...SCAN_DIRS.flatMap((d) => files(join(root, d))),
      ...readdirSync(root).filter((e) => ROOT_CONFIG.test(e)).map((e) => join(root, e)),
    ];
    const offenders = candidates
      .map((f) => relative(root, f).split("\\").join("/"))
      .filter((f) => !ALLOWED.has(f))
      .map((f) => ({ f, codes: listedCodes(readFileSync(join(root, f), "utf8")) }))
      .filter(({ codes }) => codes.length >= 2)
      .map(({ f, codes }) => `${f}: ${codes.join(", ")}`);
    expect(offenders).toEqual([]);
  });
});
