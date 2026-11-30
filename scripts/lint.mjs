#!/usr/bin/env node
// Single lint entry point. Later stories add more checks here.
// v1 checks:
//   1. Every dependency in package.json is pinned to an exact version (no ^, ~, ranges or tags).
//   2. No direct `zod` dependency and no `zod` imports: Zod comes only via `astro/zod`.
//   3. .nvmrc matches engines.node.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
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

function scanFile(full) {
  const lines = readFileSync(full, "utf8").split("\n");
  lines.forEach((line, i) => {
    if (ZOD_IMPORT.test(line)) {
      errors.push(`${relative(root, full)}:${i + 1}: import Zod from "astro/zod", not "zod"`);
    }
  });
}

function walk(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full);
    else if (SOURCE_EXT.test(entry)) scanFile(full);
  }
}
for (const dir of SOURCE_DIRS) walk(join(root, dir));
for (const entry of readdirSync(root)) {
  if (ROOT_CONFIG.test(entry)) scanFile(join(root, entry));
}

if (errors.length > 0) {
  console.error(`lint: ${errors.length} problem(s)`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("lint: ok");
