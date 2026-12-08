import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { checkContrast, contrastRatio, parseTokens } from "../../scripts/check-contrast.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
const TOKENS = readFileSync(join(root, "src/styles/tokens.css"), "utf8");
const PAIRS: { fg: string; bg: string; min: number }[] = JSON.parse(
  readFileSync(join(root, "src/styles/contrast-pairs.json"), "utf8"),
);
const CLI = join(root, "scripts/check-contrast.mjs");

// UX-DR1 / UX-DR2 (DESIGN.md frontmatter), exact hex values.
const LIGHT: Record<string, string> = {
  bg: "#F7F9F9", surface: "#FFFFFF", "text-primary": "#0F1F1C", "text-secondary": "#4B5E5A",
  brand: "#00796B", "on-brand": "#FFFFFF", "chart-line": "#00897B", up: "#137333", "up-tint": "#E3EEE7",
  down: "#C5221F", "down-tint": "#F8E4E4", event: "#C25E00", "outlook-band": "#00897B1F",
  "warning-text": "#8C4A00", "warning-bg": "#FEEFC3", border: "#DADCE0", "border-control": "#7C848B",
  "focus-ring": "#00796B",
};
const DARK: Record<string, string> = {
  bg: "#0E1513", surface: "#17211F", "text-primary": "#E8F0EE", "text-secondary": "#9DB2AD",
  brand: "#4DD0BE", "on-brand": "#0E1513", "chart-line": "#5EE0CC", up: "#81C995", "up-tint": "#24352D",
  down: "#F28B82", "down-tint": "#312E2B", event: "#FDD663", "outlook-band": "#4DD0BE29",
  "warning-text": "#FCAD70", "warning-bg": "#3B2614", border: "#2A3835", "border-control": "#687773",
  "focus-ring": "#4DD0BE",
};

// The DESIGN.md contrast table as printed (light, dark), one row per pair in contrast-pairs.json order.
const TABLE: [string, string, string, string][] = [
  ["text-primary", "bg", "16.1", "16.0"],
  ["text-secondary", "surface", "6.9", "7.4"],
  ["text-secondary", "bg", "6.5", "8.3"],
  ["on-brand", "brand", "5.3", "9.8"],
  ["brand", "bg", "5.0", "9.8"],
  ["up", "up-tint", "5.0", "6.6"],
  ["down", "down-tint", "4.75", "5.65"],
  ["warning-text", "warning-bg", "5.9", "7.7"],
  ["event", "bg", "4.06", "13.2"],
  ["event", "surface", "4.29", "11.8"],
  ["surface", "chart-line", "4.32", "10.2"],
  ["border-control", "surface", "3.80", "3.51"],
  ["border-control", "bg", "3.59", "3.94"],
  ["focus-ring", "bg", "5.0", "9.8"],
  ["chart-line", "surface", "4.32", "10.2"],
];

/** True when `ratio` matches the printed value: equal after rounding to its decimals, within 0.01. */
function matchesPrinted(ratio: number, printed: string): boolean {
  const decimals = printed.split(".")[1]?.length ?? 0;
  return Math.abs(ratio - Number(printed)) <= 0.5 * 10 ** -decimals + 0.01;
}

let dirs: string[] = [];
afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});

function runCli(css: string) {
  const dir = mkdtempSync(join(tmpdir(), "contrast-fixture-"));
  dirs.push(dir);
  const file = join(dir, "tokens.css");
  writeFileSync(file, css);
  return spawnSync(process.execPath, [CLI, file], { encoding: "utf8" });
}

describe("contrastRatio", () => {
  it("is 21 for black on white, either order", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 10);
    expect(contrastRatio("#fff", "#000")).toBeCloseTo(21, 10);
  });

  it("is 1 for equal colors", () => {
    expect(contrastRatio("#00796B", "#00796b")).toBe(1);
  });

  it("rejects colors with alpha or non-hex input", () => {
    expect(() => contrastRatio("#00897B1F", "#FFFFFF")).toThrow();
    expect(() => contrastRatio("red", "#FFFFFF")).toThrow();
  });
});

describe("tokens.css", () => {
  const { light, dark } = parseTokens(TOKENS);

  it("defines every UX-DR1 light color with the exact hex value, and nothing else", () => {
    expect(light).toEqual(LIGHT);
  });

  it("redefines every color for dark mode with the exact UX-DR2 hex value", () => {
    expect(dark).toEqual(DARK);
  });

  it("contrast-pairs.json lists exactly the DESIGN.md pairs and minimums", () => {
    expect(PAIRS.map((p) => [p.fg, p.bg])).toEqual(TABLE.map(([fg, bg]) => [fg, bg]));
    expect(PAIRS.map((p) => p.min)).toEqual([4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 4.5, 3, 3, 3, 3, 3, 3, 3]);
  });

  it("passes every pair, in both themes", () => {
    const { ok, results, errors } = checkContrast(TOKENS, PAIRS);
    expect(errors).toEqual([]);
    expect(ok).toBe(true);
    expect(results).toHaveLength(30);
  });

  it.each(TABLE)("%s on %s matches the DESIGN.md table (%s / %s)", (fg, bg, lightPrinted, darkPrinted) => {
    const { results } = checkContrast(TOKENS, PAIRS);
    const find = (theme: string) => results.find((r) => r.theme === theme && r.fg === fg && r.bg === bg)!;
    expect(matchesPrinted(find("light").ratio, lightPrinted), `light ${find("light").ratio}`).toBe(true);
    expect(matchesPrinted(find("dark").ratio, darkPrinted), `dark ${find("dark").ratio}`).toBe(true);
  });

  it("gives text-primary on bg 16.12 light and 15.97 dark", () => {
    expect(contrastRatio(LIGHT["text-primary"]!, LIGHT.bg!)).toBeCloseTo(16.12, 2);
    expect(contrastRatio(DARK["text-primary"]!, DARK.bg!)).toBeCloseTo(15.97, 2);
  });

  it("the CLI prints 30 results and exits 0", () => {
    const res = spawnSync(process.execPath, [CLI], { encoding: "utf8" });
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout.split("\n").filter((l) => /^ok\s/.test(l))).toHaveLength(30);
  });
});

describe("failing fixtures", () => {
  it("fails a low-contrast pair and names the pair, theme, ratio and minimum", () => {
    const css = TOKENS.replace("--color-text-secondary: #4B5E5A;", "--color-text-secondary: #EEEEEE;");
    const { ok, errors } = checkContrast(css, PAIRS);
    expect(ok).toBe(false);
    expect(errors).toEqual([
      expect.stringMatching(/^light: text-secondary on surface is 1\.16:1, below the minimum 4\.5:1$/),
      expect.stringMatching(/^light: text-secondary on bg is 1\.\d\d:1, below the minimum 4\.5:1$/),
    ]);

    const res = runCli(css);
    expect(res.status).not.toBe(0);
    expect(res.stdout).toMatch(/FAIL light text-secondary on surface\s+1\.16:1 \(min 4\.5:1\)/);
    expect(res.stderr).toContain("light: text-secondary on surface is 1.16:1, below the minimum 4.5:1");
  });

  it("fails when a light token has no dark twin", () => {
    const css = TOKENS.replace("    --color-up: #81C995;\n", "");
    expect(css).not.toBe(TOKENS);
    const { ok, errors } = checkContrast(css, PAIRS);
    expect(ok).toBe(false);
    expect(errors).toContain("--color-up has no dark twin in the prefers-color-scheme: dark block");
    expect(runCli(css).status).not.toBe(0);
  });

  it("fails when a pair names a missing token", () => {
    const { ok, errors } = checkContrast(TOKENS, [{ fg: "nope", bg: "bg", min: 3 }]);
    expect(ok).toBe(false);
    expect(errors).toContain("light: --color-nope is missing (pair nope on bg)");
    expect(errors).toContain("dark: --color-nope is missing (pair nope on bg)");
  });

  it("fails when a dark token has no light twin", () => {
    const css = TOKENS.replace("    --color-focus-ring: #4DD0BE;\n", "    --color-focus-ring: #4DD0BE;\n    --color-extra: #000000;\n");
    expect(css).not.toBe(TOKENS);
    const { ok, errors } = checkContrast(css, PAIRS);
    expect(ok).toBe(false);
    expect(errors).toContain("--color-extra has no light twin in :root");
  });

  it("fails on an empty or non-array pairs list", () => {
    expect(checkContrast(TOKENS, []).ok).toBe(false);
    expect(checkContrast(TOKENS, []).errors).toContain("The contrast pairs list is empty or not an array");
    expect(checkContrast(TOKENS, {} as never).ok).toBe(false);
  });

  it("fails when a pair has a missing or non-numeric min", () => {
    for (const min of [undefined, "4.5", Number.NaN]) {
      const { ok, errors } = checkContrast(TOKENS, [{ fg: "text-primary", bg: "bg", min } as never]);
      expect(ok).toBe(false);
      expect(errors).toEqual(['Pair text-primary on bg has no valid numeric "min"']);
    }
  });

  it("the CLI still runs when invoked through a symlinked path", () => {
    const dir = mkdtempSync(join(tmpdir(), "contrast-link-"));
    dirs.push(dir);
    const link = join(dir, "repo");
    symlinkSync(root, link, "dir");
    const res = spawnSync(process.execPath, [join(link, "scripts/check-contrast.mjs")], { encoding: "utf8" });
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain("Contrast check passed: 30 pairs.");
  });

  it("ignores declarations inside comments", () => {
    const css = ":root { /* --color-x: #000000; */ --color-bg: #FFFFFF; }\n" +
      "@media (prefers-color-scheme: dark) { :root { --color-bg: #000000; } }";
    expect(parseTokens(css)).toEqual({ light: { bg: "#FFFFFF" }, dark: { bg: "#000000" } });
  });
});

describe("npm run lint", () => {
  it("runs stylelint and the contrast check", () => {
    const { scripts } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(scripts.lint).toContain('stylelint "src/**/*.{css,astro}"');
    expect(scripts.lint).toContain("scripts/check-contrast.mjs");
  });
});
