#!/usr/bin/env node
// Contrast check (Story 1.8, UX-DR1/UX-DR2). Runs in `npm run lint`, so in CI.
// Reads the light (:root) and dark (@media (prefers-color-scheme: dark) :root) --color-* tokens from
// tokens.css and checks every pair in src/styles/contrast-pairs.json (the DESIGN.md contrast table)
// against its WCAG 2.1 minimum in both themes. Exits non-zero when a pair is below its minimum,
// a pair names a missing token, or a light color token has no dark twin.
//
// Usage: node scripts/check-contrast.mjs [path/to/tokens.css]
import { readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Removes comments so they cannot hide or fake declarations. */
function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/**
 * Splits CSS into top-level blocks: [{ prelude, body }]. `body` is the raw text between the braces.
 * @param {string} css
 */
function topLevelBlocks(css) {
  const blocks = [];
  let depth = 0;
  let start = 0;
  let bodyStart = 0;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    if (ch === "{") {
      if (depth === 0) bodyStart = i + 1;
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth < 0) throw new Error("Unbalanced braces in tokens CSS");
      if (depth === 0) {
        const prelude = css.slice(start, bodyStart - 1).replace(/^[\s;]*/, "").trim();
        blocks.push({ prelude, body: css.slice(bodyStart, i) });
        start = i + 1;
      }
    }
  }
  if (depth !== 0) throw new Error("Unbalanced braces in tokens CSS");
  return blocks;
}

/** `--color-{name}: value` declarations in a block body, as { name: value }. */
function colorDeclarations(body) {
  const out = {};
  for (const m of body.matchAll(/--color-([a-z0-9-]+)\s*:\s*([^;}]+)/gi)) {
    out[m[1]] = m[2].trim();
  }
  return out;
}

const DARK_MEDIA = /^@media\s*\(\s*prefers-color-scheme\s*:\s*dark\s*\)$/i;

/**
 * Light and dark --color-* tokens from tokens.css, keyed by name without the `--color-` prefix.
 * @param {string} css
 * @returns {{ light: Record<string, string>, dark: Record<string, string> }}
 */
export function parseTokens(css) {
  const light = {};
  const dark = {};
  for (const { prelude, body } of topLevelBlocks(stripComments(css))) {
    if (prelude === ":root") {
      Object.assign(light, colorDeclarations(body));
    } else if (DARK_MEDIA.test(prelude)) {
      for (const inner of topLevelBlocks(body)) {
        if (inner.prelude === ":root") Object.assign(dark, colorDeclarations(inner.body));
      }
    }
  }
  return { light, dark };
}

/** sRGB channel (0–255) to linear light, per WCAG 2.1. */
function linear(channel) {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex) {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`Not an opaque hex color: "${hex}"`);
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join("") : m[1];
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/**
 * WCAG 2.1 contrast ratio of two opaque hex colors (#RGB or #RRGGBB), from 1 to 21.
 * @param {string} hexA
 * @param {string} hexB
 */
export function contrastRatio(hexA, hexB) {
  const a = luminance(hexA);
  const b = luminance(hexB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/**
 * Checks every pair in both themes.
 * @param {string} css tokens.css content
 * @param {{ fg: string, bg: string, min: number }[]} pairs
 * @returns {{ ok: boolean, results: { theme: "light" | "dark", fg: string, bg: string, min: number, ratio: number, pass: boolean }[], errors: string[] }}
 */
export function checkContrast(css, pairs) {
  const tokens = parseTokens(css);
  const results = [];
  const errors = [];
  if (Object.keys(tokens.light).length === 0) errors.push("No light --color-* tokens found in :root");
  for (const name of Object.keys(tokens.light)) {
    if (!(name in tokens.dark)) errors.push(`--color-${name} has no dark twin in the prefers-color-scheme: dark block`);
  }
  for (const name of Object.keys(tokens.dark)) {
    if (!(name in tokens.light)) errors.push(`--color-${name} has no light twin in :root`);
  }
  if (!Array.isArray(pairs) || pairs.length === 0) {
    errors.push("The contrast pairs list is empty or not an array");
    return { ok: false, results, errors };
  }
  const badMin = pairs.filter((p) => typeof p?.min !== "number" || !Number.isFinite(p.min));
  for (const p of badMin) errors.push(`Pair ${p?.fg} on ${p?.bg} has no valid numeric "min"`);
  if (badMin.length > 0) return { ok: false, results, errors };
  for (const theme of /** @type {const} */ (["light", "dark"])) {
    for (const { fg, bg, min } of pairs) {
      const missing = [fg, bg].filter((n) => !(n in tokens[theme]));
      if (missing.length > 0) {
        for (const n of missing) errors.push(`${theme}: --color-${n} is missing (pair ${fg} on ${bg})`);
        continue;
      }
      let ratio;
      try {
        ratio = contrastRatio(tokens[theme][fg], tokens[theme][bg]);
      } catch (e) {
        errors.push(`${theme}: ${fg} on ${bg}: ${/** @type {Error} */ (e).message}`);
        continue;
      }
      const pass = ratio >= min;
      results.push({ theme, fg, bg, min, ratio, pass });
      if (!pass) errors.push(`${theme}: ${fg} on ${bg} is ${ratio.toFixed(2)}:1, below the minimum ${min}:1`);
    }
  }
  return { ok: errors.length === 0, results, errors };
}

// CLI
/** True when this file is the entry script, comparing real paths so a symlinked checkout still runs. */
function isMain() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMain()) {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const tokensPath = resolve(process.argv[2] ?? resolve(root, "src/styles/tokens.css"));
  const pairs = JSON.parse(readFileSync(resolve(root, "src/styles/contrast-pairs.json"), "utf8"));
  const { ok, results, errors } = checkContrast(readFileSync(tokensPath, "utf8"), pairs);
  for (const r of results) {
    console.log(
      `${r.pass ? "ok  " : "FAIL"} ${r.theme.padEnd(5)} ${`${r.fg} on ${r.bg}`.padEnd(32)} ${r.ratio.toFixed(2).padStart(5)}:1 (min ${r.min}:1)`,
    );
  }
  if (!ok) {
    console.error(`\nContrast check failed (${tokensPath}):`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log(`\nContrast check passed: ${results.length} pairs.`);
}
