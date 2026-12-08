#!/usr/bin/env node
// Single lint entry point. Later stories add more checks here.
// v1 checks:
//   1. Every dependency in package.json is pinned to an exact version (no ^, ~, ranges or tags).
//   2. No direct `zod` dependency and no `zod` imports: Zod comes only via `astro/zod`.
//   3. .nvmrc matches engines.node.
//   4. No reference to unlicensed rate sources anywhere in the repository (NFR-C1, AD-4):
//      TCMB's daily XML file or "kurlar" pages, NBP, Banca d'Italia or Frankfurter. One narrow exemption
//      (Story 3.4): the Sources & Method prose src/content/fixed/sources-data/*.md must state that the
//      TCMB file and pages are never used, so the two TCMB patterns (only) do not apply there.
//   5. The finance core src/lib/analytics/** stays dependency-free (AD-7): it may import only
//      src/lib/currencies.ts, its own files, and only types (`import type` / `export type`) from
//      src/lib/data/schemas.ts; no fetch(, process. or import.meta.
//   6. No hand-written internal paths (AD-9): in src/components/**, src/pages/** and src/layouts/**,
//      href/src/srcset/action/formaction values (attributes or object keys) and redirect( arguments must
//      not start with `/{locale}`, an interpolated `/${…}`, or be "/" + concatenation. Use src/lib/routes.ts.
//   7. src/i18n/format.ts is the only formatter (AD-7): no `Intl.`/`Intl[`/`globalThis["Intl"]`,
//      `.toLocaleString(`, `.toLocaleDateString(`, `.toLocaleTimeString(`, or `new Date(…)`/`Date.parse(…)`
//      whose argument starts with a date-named identifier (`date`, `rateDate`, `x.date`, `xs[0].date`)
//      in src/, pipeline/, scripts/, tests/ or root config files. Allow-listed: format.ts and the
//      Istanbul-clock helpers src/lib/analytics/freshness.ts, pipeline/evds.ts, pipeline/scripts/probe-evds.ts.
//   8. Observable Plot stays out of initial JS (AD-9, AD-17): `@observablehq/plot` may be imported
//      (statically or dynamically) only by a chart draw module, src/components/charts/*-draw.{ts,js,mjs};
//      and a draw module may be loaded only with a dynamic `import()`, never a static import or
//      re-export (an `import type` is allowed: it is erased). Checked in src/, pipeline/, scripts/ and tests/.
//   9. One site origin (Story 8.1, AD-21): site.config.ts `siteUrl` is a bare `https://host` origin (no
//      path, query or trailing slash), and no file other than site.config.ts, src/lib/headers.ts,
//      wrangler.jsonc and the documentation (docs/**, any README.md at any depth) names its host or
//      any `*.workers.dev` address
//      (scripts/site-url.mjs). Files come from `git ls-files` (tracked plus untracked, not ignored),
//      or a directory walk when the root is not a git work tree.
//  10. One analytics call site (Story 8.2): `umami.track`, `window.umami` or `globalThis.umami` in
//      src/** or scripts/** (code, comments blanked) outside src/lib/track.ts fails, naming file:line.
//      tests/ and docs are exempt. Every event goes through track() and its closed four-event list.
//  11. One ad and consent script site (Story 8.4): any `llAdNetwork` or `scriptUrl` identifier (so
//      `adNetwork.scriptUrl` and destructuring alike) in src/** or scripts/** (code, comments blanked)
//      outside src/lib/consent/ fails, naming file:line. The consent gate (src/lib/consent/gate.ts) is
//      the only code that may create an ad or consent-tool script. scripts/check-monetization.ts may use
//      `scriptUrl` to validate it (it never loads it), but not `llAdNetwork`. tests/ and docs are exempt.
//
// LINT_ROOT overrides the repository root (used by the lint's own tests with a fixture tree).
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { hardCodedDomainHits, isDomainScanAllowed, isDomainScanSkipped, siteUrlShapeProblems } from "./site-url.mjs";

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
  { pattern: /today\.xml/i, name: "TCMB today.xml", tcmb: true },
  { pattern: /tcmb\.gov\.tr\/kurlar/i, name: "tcmb.gov.tr/kurlar pages", tcmb: true },
  { pattern: /\bNBP\b|api\.nbp\.pl/i, name: "NBP" },
  { pattern: /banca\s*d['’]?\s*italia|bancaditalia/i, name: "Banca d'Italia" },
  { pattern: /frankfurter/i, name: "Frankfurter" },
];
// Build output is skipped (it is generated from the scanned sources): dist/ and the e2e fixture build
// dist-fixtures/, which renders the exempt sources-data prose since it was published (2026-12-08).
const FORBIDDEN_SKIP_DIRS = new Set([
  "node_modules", "dist", "dist-fixtures", ".astro", ".wrangler", ".git", "test-results", "playwright-report", "blob-report", "coverage",
  "data", ".claude", ".vscode", ".idea", ".cache", "playwright", "ms-playwright",
]);
// `.env` holds the EVDS key: never read it. `.env.example` and other dotfiles are scanned.
const FORBIDDEN_SKIP_FILES = new Set(["package-lock.json", ".env"]);
const TEXT_EXT = /\.((c|m)?[jt]sx?|astro|json|jsonc|md|mdx|ya?ml|html|css|txt|xml|toml|svg)$|^\.[^/]+$|^_headers$/;

const zodCheck = (line) => (ZOD_IMPORT.test(line) ? 'import Zod from "astro/zod", not "zod"' : null);
const forbiddenSourceCheck = (line, patterns = FORBIDDEN_SOURCES) => {
  const hit = patterns.find((f) => f.pattern.test(line));
  return hit ? `forbidden data source reference (${hit.name}); only TCMB EVDS and ECB are licensed` : null;
};
// The statement of non-use on the Sources & Method page (Story 3.4): only the Markdown files directly
// in src/content/fixed/sources-data/, and only the TCMB patterns; every other source stays forbidden.
const NON_USE_STATEMENT = /^src\/content\/fixed\/sources-data\/[^/]+\.md$/;
const NON_TCMB_SOURCES = FORBIDDEN_SOURCES.filter((f) => !f.tcmb);
const nonUseStatementCheck = (line) => forbiddenSourceCheck(line, NON_TCMB_SOURCES);

// 5. Analytics import boundary. Whole-file checks, since an import statement may span several lines.
//    Comments are blanked first (line numbers kept), so they neither hide nor fake an import.
const ANALYTICS_DIR = join(root, "src", "lib", "analytics");
const ANALYTICS_ALLOWED = join(root, "src", "lib", "currencies");
const ANALYTICS_TYPES_ONLY = join(root, "src", "lib", "data", "schemas");
const ANALYTICS_RULE = "src/lib/analytics may import only ../currencies, types from ../data/schemas and its own files";
// `import|export … from "x"`: the clause between the keyword and `from` holds no other import/export keyword.
const STATIC_IMPORT = /\b(import|export)\b((?:(?!\b(?:import|export)\b)[^;'"`])*?)\bfrom\s*(["'])([^"']*)\3/g;
const SIDE_EFFECT_IMPORT = /\bimport\s*(["'])([^"']*)\1/g;
const FORBIDDEN_CALLS = [
  { pattern: /\bimport\s*\(|\brequire\s*\(/g, message: "dynamic import or require is not allowed in src/lib/analytics" },
  { pattern: /\bfetch\s*\(/g, message: "fetch( is not allowed in src/lib/analytics (no network I/O)" },
  { pattern: /\bprocess\s*\./g, message: "process. is not allowed in src/lib/analytics (no environment access)" },
  { pattern: /\bimport\s*\.\s*meta\b/g, message: "import.meta is not allowed in src/lib/analytics" },
];

/** `text` with every comment replaced by spaces (newlines kept), skipping string and template literals. */
function blankComments(text) {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    const next = text[i + 1];
    if (c === "/" && next === "/") {
      const stop = text.indexOf("\n", i);
      const j = stop === -1 ? text.length : stop;
      out += " ".repeat(j - i);
      i = j;
    } else if (c === "/" && next === "*") {
      const stop = text.indexOf("*/", i + 2);
      const j = stop === -1 ? text.length : stop + 2;
      out += text.slice(i, j).replace(/[^\n]/g, " ");
      i = j;
    } else if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < text.length && text[j] !== c && !(c !== "`" && text[j] === "\n")) j += text[j] === "\\" ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}

/**
 * Classifies a specifier from `file`: "allowed" (../currencies or a file inside analytics/),
 * "types" (../data/schemas) or a reason string for anything else.
 */
function classifyAnalyticsImport(file, specifier) {
  if (!specifier.startsWith(".")) return "not allowed";
  if (specifier.endsWith("/")) return "has a trailing slash and is not allowed";
  const target = resolve(dirname(file), specifier).replace(/\.(c|m)?[jt]sx?$/, "");
  if (target === ANALYTICS_ALLOWED || target.startsWith(ANALYTICS_DIR + sep)) return "allowed";
  if (target === ANALYTICS_TYPES_ONLY) return "types";
  return "not allowed";
}

/** Whole-file check: returns `[index, message]` for every disallowed import or call in an analytics file. */
function analyticsImportCheck(raw, file) {
  const text = blankComments(raw);
  const hits = [];
  for (const m of text.matchAll(STATIC_IMPORT)) {
    const [, , clause, , specifier] = m;
    const kind = classifyAnalyticsImport(file, specifier);
    if (kind === "allowed" || (kind === "types" && /^\s*type\b/.test(clause))) continue;
    const why = kind === "types" ? "only `import type` is allowed from data/schemas" : kind;
    hits.push([m.index, `analytics import "${specifier}" ${why}; ${ANALYTICS_RULE}`]);
  }
  for (const m of text.matchAll(SIDE_EFFECT_IMPORT)) {
    const kind = classifyAnalyticsImport(file, m[2]);
    if (kind === "allowed") continue;
    hits.push([m.index, `analytics import "${m[2]}" ${kind === "types" ? "not allowed" : kind}; ${ANALYTICS_RULE}`]);
  }
  for (const { pattern, message } of FORBIDDEN_CALLS) {
    for (const m of text.matchAll(pattern)) hits.push([m.index, message]);
  }
  return hits;
}

/** Run each line check over a file and record `path:line: message` for every hit. */
function scanFile(full, checks, fileChecks = []) {
  const text = readFileSync(full, "utf8");
  if (text.includes("\0")) return; // binary file
  for (const check of fileChecks) {
    for (const [index, message] of check(text, full)) {
      const line = text.slice(0, index).split("\n").length;
      errors.push(`${relative(root, full)}:${line}: ${message}`);
    }
  }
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

walk(ANALYTICS_DIR, isSource, (f) => scanFile(f, [], [analyticsImportCheck]));

// 6. Hand-written internal paths. Whole-file check (comments blanked, line numbers kept) over
//    src/components, src/pages and src/layouts. The locale codes are parsed from this repository's
//    src/i18n/locales.ts (not LINT_ROOT's), so the lint always covers every locale the table describes.
const LOCALES_FILE = fileURLToPath(new URL("../src/i18n/locales.ts", import.meta.url));
const ROUTE_LOCALES = [...readFileSync(LOCALES_FILE, "utf8").matchAll(/\bcode:\s*["']([a-z]{2,3})["']/g)].map((m) => m[1]);
if (ROUTE_LOCALES.length === 0) throw new Error(`lint: no locale codes found in ${LOCALES_FILE}`);
const LOC = ROUTE_LOCALES.join("|");
// A value that is a hand-written internal path: optionally quoted `/{locale}…`, a template starting
// with an interpolated `/${…}`, or a bare "/" concatenated with something else.
const PATH_VALUE = String.raw`(?:(["'\`]?)\/(?:${LOC})(?=[\/?#"'\`\s>]|$)|\`\/\$\{|(["'\`])\/\2\s*\+)`;
const HAND_WRITTEN_PATHS = [
  // Attribute (`href="/tr/"`, `href={"/tr/"}`) or object key (`href: "/tr/"`, `"href": "/tr/"`).
  new RegExp(String.raw`(?<![\w-])(?:href|src|srcset|action|formaction)["']?\s*[=:]\s*\{?\s*${PATH_VALUE}`, "gim"),
  // Astro.redirect("/tr/…") or any redirect( call.
  new RegExp(String.raw`\bredirect\s*\(\s*${PATH_VALUE}`, "gm"),
];
/** `text` with HTML comments replaced by spaces (newlines kept). */
const blankHtmlComments = (text) => text.replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, " "));
function handWrittenPathCheck(raw) {
  const text = blankComments(blankHtmlComments(raw));
  return HAND_WRITTEN_PATHS.flatMap((re) =>
    [...text.matchAll(re)].map((m) => [m.index, "hand-written internal path; build it with src/lib/routes.ts"]),
  );
}
for (const dir of ["components", "pages", "layouts"]) {
  walk(join(root, "src", dir), isSource, (f) => scanFile(f, [], [handWrittenPathCheck]));
}

// 7. Only src/i18n/format.ts formats (AD-7). Whole-file check, line numbers kept. Comments are
//    blanked, and string contents too (template `${…}` expressions are kept), so a string that
//    merely names `Intl` is not flagged; `globalThis["Intl"]` is matched before strings are blanked.
//    The allow-list names files exactly (relative to the root, "/" separators): format.ts and the
//    Istanbul-clock helpers that only read the current date.
const INTL_ALLOWED = new Set([
  "src/i18n/format.ts",
  "src/lib/analytics/freshness.ts",
  "pipeline/evds.ts",
  "pipeline/scripts/probe-evds.ts",
]);
const INTL_RULE = "format numbers and dates only through src/i18n/format.ts (AD-7)";
const INTL_CODE_PATTERNS = [
  { pattern: /\bIntl\s*(?:\?\.|[.[])/g, message: `Intl is not allowed here; ${INTL_RULE}` },
  { pattern: /\.toLocale(?:Date|Time)?String\s*\(/g, message: `toLocale*String( is not allowed here; ${INTL_RULE}` },
];
const INTL_GLOBAL_KEY = /\b(?:globalThis|window|self|global)\s*(?:\?\.)?\s*\[\s*(["'`])Intl\1\s*\]/g;
// `new Date(x…)` or `Date.parse(x…)` whose argument starts with an identifier or member chain
// (`rate.date`, `rows[0].rateDate`, `` `${rateDate}T00:00Z` ``, `rateDate + "T…"`), not a call.
const DATE_CALL_ARG =
  /\b(new\s+Date|Date\s*\.\s*parse)\s*\(\s*(?:`\$\{\s*)?([A-Za-z_$][\w$]*(?:\s*\??\.\s*[A-Za-z_$][\w$]*|\s*(?:\?\.)?\[[^\]\n]*\])*)(?!\s*[\w$(.[])/g;

/** True when a word of `name` (split at camelCase and `_`) is "date": `date`, `rateDate`, `RATE_DATE`. */
const isDateName = (name) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .split(/[\s_$]+/)
    .some((w) => w.toLowerCase() === "date");

/** `text` with the contents of string and template literals replaced by spaces (newlines and `${…}` kept). */
function blankStrings(text) {
  let out = "";
  let i = 0;
  while (i < text.length) {
    const c = text[i];
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < text.length && text[j] !== c && text[j] !== "\n") j += text[j] === "\\" ? 2 : 1;
      out += c + text.slice(i + 1, j).replace(/[^\n]/g, " ") + (text[j] ?? "");
      i = j + 1;
    } else if (c === "`") {
      out += c;
      let j = i + 1;
      while (j < text.length && text[j] !== "`") {
        if (text[j] === "\\") {
          out += "  ";
          j += 2;
        } else if (text[j] === "$" && text[j + 1] === "{") {
          let depth = 0;
          const start = j;
          for (; j < text.length; j++) {
            if (text[j] === "{") depth++;
            else if (text[j] === "}" && --depth === 0) break;
          }
          out += text.slice(start, j + 1);
          j += 1;
        } else {
          out += text[j] === "\n" ? "\n" : " ";
          j += 1;
        }
      }
      out += text[j] ?? "";
      i = j + 1;
    } else {
      out += c;
      i += 1;
    }
  }
  return out;
}

function intlCheck(raw, full) {
  if (INTL_ALLOWED.has(relative(root, full).split(sep).join("/"))) return [];
  const withStrings = blankComments(blankHtmlComments(raw));
  const code = blankStrings(withStrings);
  const hits = [];
  for (const m of withStrings.matchAll(INTL_GLOBAL_KEY)) hits.push([m.index, `Intl is not allowed here; ${INTL_RULE}`]);
  for (const { pattern, message } of INTL_CODE_PATTERNS) {
    for (const m of code.matchAll(pattern)) hits.push([m.index, message]);
  }
  for (const m of code.matchAll(DATE_CALL_ARG)) {
    const names = m[2].replace(/\[[^\]\n]*\]/g, ".").split(/[^\w$]+/).filter(Boolean);
    if (!names.some(isDateName)) continue;
    const call = m[1].startsWith("new") ? "new Date" : "Date.parse";
    hits.push([m.index, `${call}(${m[2].replace(/\s+/g, "")}…) is not allowed; Rate Dates stay ISO strings and are formatted with formatRateDate (AD-7)`]);
  }
  return hits;
}
const notSelf = (entry, full) => full !== self && isSource(entry);
for (const dir of SOURCE_DIRS) walk(join(root, dir), notSelf, (f) => scanFile(f, [], [intlCheck]));
for (const entry of readdirSync(root)) {
  if (ROOT_CONFIG.test(entry)) scanFile(join(root, entry), [], [intlCheck]);
}

// 8. Plot only in lazy draw modules. Whole-file check, comments blanked (line numbers kept).
const CHARTS_DIR = join(root, "src", "components", "charts");
const DRAW_MODULE = /-draw\.(?:ts|js|mjs)$/;
const PLOT_RULE = "Observable Plot is imported only by src/components/charts/*-draw modules, loaded with import() (AD-9, AD-17)";
const isDrawModule = (full) => dirname(full) === CHARTS_DIR && DRAW_MODULE.test(full);
const isPlotSpecifier = (specifier) => specifier === "@observablehq/plot" || specifier.startsWith("@observablehq/plot/");
/** True when `specifier`, imported from `file`, names a chart draw module (with or without extension). */
function isDrawSpecifier(file, specifier) {
  if (!specifier.startsWith(".")) return false;
  const target = resolve(dirname(file), specifier);
  return dirname(target) === CHARTS_DIR && /-draw(?:\.(?:ts|js|mjs))?$/.test(target);
}
const DYNAMIC_IMPORT = /\b(?:import|require)\s*\(\s*(["'`])([^"'`]*)\1/g;
function plotImportCheck(raw, full) {
  const text = blankComments(blankHtmlComments(raw));
  const drawModule = isDrawModule(full);
  const hits = [];
  for (const m of text.matchAll(STATIC_IMPORT)) {
    const [, , clause, , specifier] = m;
    if (isPlotSpecifier(specifier) && !drawModule) {
      hits.push([m.index, `"${specifier}" imported outside a chart draw module; ${PLOT_RULE}`]);
    } else if (isDrawSpecifier(full, specifier) && !/^\s*type\b/.test(clause)) {
      hits.push([m.index, `chart draw module "${specifier}" statically imported; load it with import(); ${PLOT_RULE}`]);
    }
  }
  for (const m of text.matchAll(SIDE_EFFECT_IMPORT)) {
    const specifier = m[2];
    if (isPlotSpecifier(specifier) && !drawModule) {
      hits.push([m.index, `"${specifier}" imported outside a chart draw module; ${PLOT_RULE}`]);
    } else if (isDrawSpecifier(full, specifier)) {
      hits.push([m.index, `chart draw module "${specifier}" statically imported; load it with import(); ${PLOT_RULE}`]);
    }
  }
  for (const m of text.matchAll(DYNAMIC_IMPORT)) {
    if (isPlotSpecifier(m[2]) && !drawModule) {
      hits.push([m.index, `"${m[2]}" imported outside a chart draw module; ${PLOT_RULE}`]);
    }
  }
  return hits;
}
for (const dir of SOURCE_DIRS) walk(join(root, dir), notSelf, (f) => scanFile(f, [], [plotImportCheck]));

const isText = (entry, full) => full !== self && TEXT_EXT.test(entry) && !FORBIDDEN_SKIP_FILES.has(entry);
walk(
  root,
  isText,
  (f) => {
    const exempt = NON_USE_STATEMENT.test(relative(root, f).split(sep).join("/"));
    scanFile(f, [exempt ? nonUseStatementCheck : forbiddenSourceCheck]);
  },
  FORBIDDEN_SKIP_DIRS,
);

// 9. One site origin. The siteUrl comes from LINT_ROOT's site.config.ts when it has one (the lint's
//    own fixture trees may not), so the host scan follows the repository it lints.
const SITE_CONFIG = join(root, "site.config.ts");
let siteHost = "";
if (existsSync(SITE_CONFIG)) {
  let siteConfig;
  try {
    ({ siteConfig } = await import(pathToFileURL(SITE_CONFIG).href));
  } catch (e) {
    errors.push(`site.config.ts: could not be loaded to read siteUrl (${e instanceof Error ? e.message.split("\n")[0] : e})`);
  }
  // Loaded but without a `siteConfig` export: say so rather than silently skip the checks below.
  if (siteConfig === undefined && !errors.some((e) => e.startsWith("site.config.ts: could not be loaded"))) {
    errors.push("site.config.ts: has no `siteConfig` export, so siteUrl cannot be checked");
  }
  if (siteConfig !== undefined) {
    const shape = siteUrlShapeProblems(siteConfig?.siteUrl);
    for (const p of shape) errors.push(`site.config.ts: ${p}`);
    if (shape.length === 0) siteHost = new URL(siteConfig.siteUrl).hostname;
  }
}

/** Repository-relative files ("/" separators): git's list, or a walk outside a git work tree. */
function domainScanFiles() {
  try {
    const out = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 64 * 1024 * 1024,
    });
    return [...new Set(out.split("\0").filter((f) => f !== ""))];
  } catch {
    // Same scope as the git branch: every file, minus what isDomainScanSkipped drops (checked later).
    const files = [];
    const DOMAIN_SKIP_DIRS = new Set(["node_modules", ".astro", ".wrangler", ".git"]);
    const walkAll = (dir) => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        const st = lstatSync(full);
        if (st.isSymbolicLink()) continue;
        if (st.isDirectory()) {
          if (!DOMAIN_SKIP_DIRS.has(entry) && !/^dist(-[\w-]+)?$/.test(entry)) walkAll(full);
        } else files.push(relative(root, full).split(sep).join("/"));
      }
    };
    walkAll(root);
    return files;
  }
}
for (const rel of domainScanFiles()) {
  if (isDomainScanAllowed(rel) || isDomainScanSkipped(rel)) continue;
  const full = join(root, rel);
  let st;
  try {
    st = lstatSync(full);
  } catch {
    continue; // deleted in the work tree
  }
  if (!st.isFile()) continue;
  scanFile(full, [], [(text) => hardCodedDomainHits(text, siteHost)]);
}

// 10. Umami only through src/lib/track.ts. Whole-file check, comments blanked (line numbers kept).
const TRACK_FILE = join(root, "src", "lib", "track.ts");
const UMAMI_CALL = /\b(?:(?:window|globalThis|self)\s*(?:\?\.|\.)\s*umami\b|(?:window|globalThis|self)\s*\[\s*(["'`])umami\1\s*\]|\bumami\s*(?:\?\.|\.)\s*track\b)/g;
function umamiCheck(raw, full) {
  if (full === TRACK_FILE) return [];
  const text = blankComments(blankHtmlComments(raw));
  return [...text.matchAll(UMAMI_CALL)].map((m) => [
    m.index,
    `"${m[0].replace(/\s+/g, "")}" outside src/lib/track.ts; send analytics events only with track() (Story 8.2)`,
  ]);
}
for (const dir of ["src", "scripts"]) walk(join(root, dir), notSelf, (f) => scanFile(f, [], [umamiCheck]));

// 11. Ad and consent scripts only through src/lib/consent/. Whole-file check, comments blanked.
const CONSENT_DIR = join(root, "src", "lib", "consent") + sep;
const MONETIZATION_CHECK = join(root, "scripts", "check-monetization.ts");
const AD_SCRIPT_USE = /\b(?:llAdNetwork|scriptUrl)\b/g;
function adScriptCheck(raw, full) {
  if (full.startsWith(CONSENT_DIR)) return [];
  const text = blankComments(blankHtmlComments(raw));
  return [...text.matchAll(AD_SCRIPT_USE)].filter((m) => !(full === MONETIZATION_CHECK && m[0] === "scriptUrl")).map((m) => [
    m.index,
    `"${m[0].replace(/\s+/g, "")}" outside src/lib/consent/; only the consent gate may load an ad or consent-tool script (Story 8.4)`,
  ]);
}
for (const dir of ["src", "scripts"]) walk(join(root, dir), notSelf, (f) => scanFile(f, [], [adScriptCheck]));

if (errors.length > 0) {
  console.error(`lint: ${errors.length} problem(s)`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("lint: ok");
