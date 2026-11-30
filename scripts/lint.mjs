#!/usr/bin/env node
// Single lint entry point. Later stories add more checks here.
// v1 checks:
//   1. Every dependency in package.json is pinned to an exact version (no ^, ~, ranges or tags).
//   2. No direct `zod` dependency and no `zod` imports: Zod comes only via `astro/zod`.
//   3. .nvmrc matches engines.node.
//   4. No reference to unlicensed rate sources anywhere in the repository (NFR-C1, AD-4):
//      TCMB's daily XML file or "kurlar" pages, NBP, Banca d'Italia or Frankfurter.
//
// LINT_ROOT overrides the repository root (used by the lint's own tests with a fixture tree).
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = process.env.LINT_ROOT ?? fileURLToPath(new URL("..", import.meta.url));
const self = fileURLToPath(import.meta.url);
const errors = [];

// 1. Exact versions
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const EXACT = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const sections = ["dependencies", "devDependencies", "optionalDependencies", "peerDependencies"];
for (const section of sections) {
  for (const [name, version] of Object.entries(pkg[section] ?? {})) {
    if (!EXACT.test(version)) {
      errors.push(`package.json ${section}.${name}: "${version}" is not an exact version`);
    }
    // 2a. No direct zod dependency
    if (name === "zod") {
      errors.push(`package.json ${section}: "zod" must not be a dependency; import from "astro/zod"`);
    }
  }
}
if (pkg.engines?.node && !EXACT.test(pkg.engines.node)) {
  errors.push(`package.json engines.node: "${pkg.engines.node}" is not an exact version`);
}

// 1b. .nvmrc matches engines.node
let nvmrc = "";
try {
  nvmrc = readFileSync(join(root, ".nvmrc"), "utf8").trim();
} catch {
  errors.push(".nvmrc is missing");
}
if (nvmrc && nvmrc !== pkg.engines?.node) {
  errors.push(`.nvmrc "${nvmrc}" does not match package.json engines.node "${pkg.engines?.node}"`);
}

// 2b. No zod imports in source
const SOURCE_DIRS = ["src", "pipeline", "scripts", "tests"];
const SOURCE_EXT = /\.(c|m)?[jt]sx?$|\.astro$/;
const ROOT_CONFIG = /\.config\.(c|m)?[jt]sx?$/; // e.g. astro.config.mjs, site.config.ts
const ZOD_IMPORT = /(?:from\s*|import\s*\(\s*|require\s*\(\s*|import\s+)["']zod(?:\/[^"']*)?["']/;

// 4. Forbidden sources. Patterns are case-insensitive; this file is the only place allowed to name them.
const FORBIDDEN_SOURCES = [
  { pattern: /today\.xml/i, name: "TCMB today.xml" },
  { pattern: /tcmb\.gov\.tr\/kurlar/i, name: "tcmb.gov.tr/kurlar pages" },
  { pattern: /\bNBP\b|api\.nbp\.pl/i, name: "NBP" },
  { pattern: /banca\s*d['’]?\s*italia|bancaditalia/i, name: "Banca d'Italia" },
  { pattern: /frankfurter/i, name: "Frankfurter" },
];
const FORBIDDEN_SKIP_DIRS = new Set([
  "node_modules", "dist", ".astro", ".wrangler", ".git", "test-results", "playwright-report", "blob-report", "coverage",
  "data", ".claude", ".vscode", ".idea", ".cache", "playwright", "ms-playwright",
]);
// `.env` holds the EVDS key: never read it. `.env.example` and other dotfiles are scanned.
const FORBIDDEN_SKIP_FILES = new Set(["package-lock.json", ".env"]);
const TEXT_EXT = /\.((c|m)?[jt]sx?|astro|json|jsonc|md|mdx|ya?ml|html|css|txt|xml|toml|svg)$|^\.[^/]+$|^_headers$/;

const zodCheck = (line) => (ZOD_IMPORT.test(line) ? 'import Zod from "astro/zod", not "zod"' : null);
const forbiddenSourceCheck = (line) => {
  const hit = FORBIDDEN_SOURCES.find((f) => f.pattern.test(line));
  return hit ? `forbidden data source reference (${hit.name}); only TCMB EVDS and ECB are licensed` : null;
};

/** Run each line check over a file and record `path:line: message` for every hit. */
function scanFile(full, checks) {
  const text = readFileSync(full, "utf8");
  if (text.includes("\0")) return; // binary file
  const lines = text.split("\n");
  lines.forEach((line, i) => {
    for (const check of checks) {
      const message = check(line);
      if (message) errors.push(`${relative(root, full)}:${i + 1}: ${message}`);
    }
  });
}

/**
 * Recursively visit files under `dir` whose name passes `accept`, skipping directories in
 * `skipDirs`. Symlinks are never followed or read.
 */
function walk(dir, accept, visit, skipDirs = new Set()) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = join(dir, entry);
    const st = lstatSync(full);
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) {
      if (!skipDirs.has(entry)) walk(full, accept, visit, skipDirs);
    } else if (accept(entry, full)) visit(full);
  }
}

const isSource = (entry) => SOURCE_EXT.test(entry);
for (const dir of SOURCE_DIRS) walk(join(root, dir), isSource, (f) => scanFile(f, [zodCheck]));
for (const entry of readdirSync(root)) {
  if (ROOT_CONFIG.test(entry)) scanFile(join(root, entry), [zodCheck]);
}

const isText = (entry, full) => full !== self && TEXT_EXT.test(entry) && !FORBIDDEN_SKIP_FILES.has(entry);
walk(root, isText, (f) => scanFile(f, [forbiddenSourceCheck]), FORBIDDEN_SKIP_DIRS);

if (errors.length > 0) {
  console.error(`lint: ${errors.length} problem(s)`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("lint: ok");
