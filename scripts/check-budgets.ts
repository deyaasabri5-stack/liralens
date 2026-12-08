#!/usr/bin/env node
// Performance budgets (Story 1.17, extended to every page by Story 8.6; NFR-1, NFR-2, AD-9, AD-17),
// run by `npm run build` after check-dist and on the e2e fixture build. For every built HTML page
// ({dist}/**/*.html: the root index.html, every {lang}/ page and the 404 pages) it measures, gzip:
//   - initial JS: every <script type="module" src> plus the /_astro/ modules it imports statically,
//     transitively, each counted once (the same measure as check-dist): at most 50 KB;
//   - inline data: every inline <script type="application/json"> body: at most 20 KB;
//   - total initial transfer: the HTML + linked stylesheets + initial JS + preloaded fonts + <img>
//     sources + every font file a linked stylesheet references with url() (Story 7.5, D5: an Arabic
//     page links the Noto Sans Arabic stylesheet, so both of its weights count, the worst case), each
//     file counted once: at most 300 KB.
// And it checks (Story 8.6):
//   - Plot: no module of a page's initial JS contains PLOT_MARKER, a string only the Observable Plot
//     chunk has. Plot loads only by dynamic import() of a chart draw module (AD-9, AD-17);
//   - the Arabic font: a lang="ar" page links /fonts/noto-sans-arabic.css exactly once, any other
//     page never links it;
//   - every fonts/*.woff2 in dist is at most FONT_FILE_MAX_BYTES (a subset, not a whole font).
// It prints one line per page, then the largest value per template, and fails (exit 1) naming the
// page (dist-relative file) and the rule it breaks.
// check-dist keeps its own per-page JS and inline-data checks (budgetErrors).
//
// Usage: node scripts/check-budgets.ts [path/to/dist]   (default: $LL_OUT_DIR, else dist)
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { LOCALE_CODES, siteConfig } from "../site.config.ts";
import { ARABIC_FONT_CSS_PATH } from "../src/lib/arabic-font.ts";
import {
  decodeEntities,
  descendants,
  distFileFor,
  gzipSize,
  htmlLang,
  initialJs,
  inlineJsonBodies,
  INLINE_DATA_BUDGET_BYTES,
  JS_BUDGET_BYTES,
  pagePathFor,
  parseHtml,
} from "./check-dist.mjs";

/** Total initial transfer per page, gzip (NFR-1). */
export const TOTAL_BUDGET_BYTES = 300 * 1024;

/**
 * A string present in the built Observable Plot chunk and in no Plot-free module: Plot's own CSS
 * variable, which its marks write as `var(--plot-background)`. Checked against dist/ and
 * dist-fixtures/ (tests/unit/check-budgets.test.ts).
 */
export const PLOT_MARKER = "--plot-background";

/** The largest a self-hosted font file may be (raw bytes; woff2 is already compressed). */
export const FONT_FILE_MAX_BYTES = 80 * 1024;

export interface PageSizes {
  /** Initial JS, gzip bytes. */
  js: number;
  /** Inline JSON data, gzip bytes. */
  inlineData: number;
  /** HTML + stylesheets + initial JS + preloaded fonts + stylesheet fonts + images, gzip bytes. */
  total: number;
  /** Initial stylesheets, fonts and images the page references that are not in dist. */
  missing: string[];
}

export interface PageResult {
  /** The dist-relative file, e.g. `en/index.html` (or a font file for the font-size check). */
  file: string;
  /** `null` when the page is missing (or for a font file). */
  sizes: PageSizes | null;
  errors: string[];
}

export interface Budgets {
  js: number;
  inlineData: number;
  total: number;
}

export const BUDGETS: Budgets = { js: JS_BUDGET_BYTES, inlineData: INLINE_DATA_BUDGET_BYTES, total: TOTAL_BUDGET_BYTES };

export const kb = (bytes: number): string => `${(bytes / 1024).toFixed(1)} KB`;

/** Every dist-relative file under `dir` ending in `ext`, "/"-separated, sorted. */
function filesWith(dir: string, ext: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith(ext))
    .map((e) => relative(dir, join(e.parentPath, e.name)).split(sep).join("/"))
    .sort();
}

/** Every built HTML page of `distDir`, dist-relative (root index.html and 404 pages included). */
export function htmlPages(distDir: string): string[] {
  return filesWith(distDir, ".html");
}

/**
 * The template a page file belongs to, for the summary: the language folder becomes `{lang}` and,
 * below a section, the page's own folder becomes `*` (`en/currency/usd/index.html` →
 * `{lang}/currency/*`, `ar/ahead/index.html` → `{lang}/ahead`, `index.html` → `index.html`).
 */
export function templateOf(file: string): string {
  const parts = file.split("/");
  if (parts.length === 1) return file;
  const [first, ...rest] = parts;
  const lang = (LOCALE_CODES as readonly string[]).includes(first!) ? "{lang}" : first!;
  const leaf = rest.pop()!;
  if (leaf !== "index.html") rest.push(leaf.replace(/\.html$/, ""));
  if (rest.length >= 2) rest[rest.length - 1] = "*";
  return rest.length > 0 ? [lang, ...rest].join("/") : `${lang}/`;
}

/** The largest js, inline-data and total value per template, in first-seen order. */
export function templateSummary(results: readonly PageResult[]): { template: string; pages: number; js: number; inlineData: number; total: number }[] {
  const out = new Map<string, { template: string; pages: number; js: number; inlineData: number; total: number }>();
  for (const { file, sizes } of results) {
    if (!sizes) continue;
    const template = templateOf(file);
    const row = out.get(template) ?? { template, pages: 0, js: 0, inlineData: 0, total: 0 };
    row.pages += 1;
    row.js = Math.max(row.js, sizes.js);
    row.inlineData = Math.max(row.inlineData, sizes.inlineData);
    row.total = Math.max(row.total, sizes.total);
    out.set(template, row);
  }
  return [...out.values()];
}

/**
 * The dist files besides the HTML and its JS that load initially: `<link rel="stylesheet">`,
 * `<link rel="preload" as="font">` and `<img src>` on the site's own origin, each once.
 */
export function initialAssets(html: string, pagePath: string, origin: string = siteConfig.siteUrl): string[] {
  const base = new URL(pagePath, origin);
  const files = new Set<string>();
  for (const node of descendants(parseHtml(html))) {
    const rel = (node.attrs.rel ?? "").toLowerCase().split(/\s+/);
    let address: string | undefined;
    if (node.tag === "link" && rel.includes("stylesheet")) address = node.attrs.href;
    else if (node.tag === "link" && rel.includes("preload") && (node.attrs.as ?? "").toLowerCase() === "font") address = node.attrs.href;
    else if (node.tag === "img") address = node.attrs.src;
    if (address === undefined) continue;
    const href = decodeEntities(address).trim();
    if (href === "" || href.startsWith("data:")) continue;
    let url: URL;
    try {
      url = new URL(href, base);
    } catch {
      continue;
    }
    if (url.origin !== base.origin) continue;
    let path = url.pathname;
    try {
      path = decodeURIComponent(path);
    } catch {
      // Keep the raw path; it will not match a file and is reported as missing.
    }
    files.add(distFileFor(path));
  }
  return [...files];
}

/** A font file extension (url() references in stylesheets). */
const FONT_FILE = /\.(?:woff2?|ttf|otf)$/i;

/**
 * The same-origin font files a stylesheet references with `url(...)` (Story 7.5, D5), as dist files,
 * each once. `cssFile` is the stylesheet's dist-relative path; relative URLs resolve against it.
 */
export function stylesheetFonts(css: string, cssFile: string, origin: string = siteConfig.siteUrl): string[] {
  const base = new URL(`/${cssFile}`, origin);
  const files = new Set<string>();
  for (const match of css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)/g)) {
    const href = (match[1] ?? match[2] ?? match[3] ?? "").trim();
    if (href === "" || href.startsWith("data:")) continue;
    let url: URL;
    try {
      url = new URL(href, base);
    } catch {
      continue;
    }
    if (url.origin !== base.origin || !FONT_FILE.test(url.pathname)) continue;
    let path = url.pathname;
    try {
      path = decodeURIComponent(path);
    } catch {
      // Keep the raw path; it will not match a file and is reported as missing.
    }
    files.add(distFileFor(path));
  }
  return [...files];
}

/**
 * Measures one built page's sizes (gzip). `readAsset` returns a dist file's bytes, or `null`;
 * `sizeOf` (optional) returns a dist file's gzip size, so a whole-dist check can cache it.
 */
export function measurePage(
  html: string,
  pagePath: string,
  readAsset: (distFile: string) => string | Buffer | null,
  origin: string = siteConfig.siteUrl,
  sizeOf?: (distFile: string) => number,
): PageSizes {
  const js = initialJs(html, pagePath, readAsset, origin, sizeOf).bytes;
  const inlineData = inlineJsonBodies(html).reduce((sum: number, body: string) => sum + gzipSize(body), 0);
  const missing: string[] = [];
  const files = initialAssets(html, pagePath, origin);
  // Fonts referenced by the linked stylesheets (Story 7.5, D5), after the page's own assets, each once.
  for (const file of [...files]) {
    if (!file.endsWith(".css")) continue;
    const css = readAsset(file);
    if (css === null) continue;
    for (const font of stylesheetFonts(css.toString(), file, origin)) if (!files.includes(font)) files.push(font);
  }
  const assets = files.reduce((sum, file) => {
    const content = readAsset(file);
    if (content === null) missing.push(file);
    return content === null ? sum : sum + (sizeOf ? sizeOf(file) : gzipSize(content));
  }, 0);
  return { js, inlineData, total: gzipSize(html) + js + assets, missing };
}

/** The budget problems of measured `sizes`. */
export function budgetProblems(sizes: PageSizes, budgets: Budgets = BUDGETS): string[] {
  const errors = sizes.missing.map((file) => `references ${file}, which is not in dist (its size cannot be measured)`);
  if (sizes.js > budgets.js) errors.push(`initial JS is ${kb(sizes.js)} gzip, over the ${kb(budgets.js)} budget`);
  if (sizes.inlineData > budgets.inlineData) {
    errors.push(`inline data is ${kb(sizes.inlineData)} gzip, over the ${kb(budgets.inlineData)} budget`);
  }
  if (sizes.total > budgets.total) {
    errors.push(`total initial transfer is ${kb(sizes.total)} gzip, over the ${kb(budgets.total)} budget`);
  }
  return errors;
}

/**
 * The modules of a page's initial JS (its static module graph) that contain Observable Plot
 * (PLOT_MARKER). Modules reached only by dynamic `import()` are not initial JS and never count.
 */
export function plotInInitialJs(
  html: string,
  pagePath: string,
  readAsset: (distFile: string) => string | Buffer | null,
  origin: string = siteConfig.siteUrl,
  sizeOf?: (distFile: string) => number,
): string[] {
  return initialJs(html, pagePath, readAsset, origin, sizeOf).files.filter((file: string) => {
    const content = readAsset(file);
    return content !== null && content.toString().includes(PLOT_MARKER);
  });
}

/**
 * The Arabic font errors of one page (Story 7.5, NFR-2): a lang="ar" page links the font stylesheet
 * (ARABIC_FONT_CSS_PATH) exactly once; any other page never links it. `file` is dist-relative.
 */
export function arabicFontErrors(html: string, file: string, origin: string = siteConfig.siteUrl): string[] {
  const base = new URL(pagePathFor(file), origin);
  const target = new URL(ARABIC_FONT_CSS_PATH, origin);
  let links = 0;
  for (const node of descendants(parseHtml(html))) {
    if (node.tag !== "link" || node.attrs.href === undefined) continue;
    if (!(node.attrs.rel ?? "").toLowerCase().split(/\s+/).includes("stylesheet")) continue;
    let url: URL;
    try {
      url = new URL(decodeEntities(node.attrs.href).trim(), base);
    } catch {
      continue;
    }
    if (url.origin === target.origin && url.pathname === target.pathname) links += 1;
  }
  if (htmlLang(html) === "ar") {
    return links === 1 ? [] : [`Arabic font: a lang="ar" page must link ${ARABIC_FONT_CSS_PATH} exactly once, found ${links}`];
  }
  return links > 0 ? [`Arabic font: a page that is not lang="ar" links ${ARABIC_FONT_CSS_PATH}`] : [];
}

/** Every `fonts/**\/*.woff2` in `distDir` over `maxBytes` (raw), as results naming the file. */
export function fontFileErrors(distDir: string, maxBytes: number = FONT_FILE_MAX_BYTES): PageResult[] {
  return filesWith(join(distDir, "fonts"), ".woff2").flatMap((name) => {
    const file = `fonts/${name}`;
    const size = statSync(join(distDir, "fonts", ...name.split("/"))).size;
    return size > maxBytes
      ? [{ file, sizes: null, errors: [`font file is ${size} bytes, over the ${maxBytes}-byte (${kb(maxBytes)}) limit for a subset font`] }]
      : [];
  });
}

/**
 * Checks every built HTML page of `distDir` (or `pages`): the budgets, Plot outside the initial JS
 * and the Arabic font link.
 */
export function checkBudgets(
  distDir: string,
  options: { pages?: readonly string[]; origin?: string; budgets?: Budgets } = {},
): PageResult[] {
  const { origin = siteConfig.siteUrl, budgets = BUDGETS } = options;
  // Without an explicit list: every built page, plus each enabled language's Home, so a missing Home
  // is reported (Story 1.17).
  const homes = siteConfig.locales.enabled.map((lang) => `${lang}/index.html`);
  const pages = options.pages ?? [...new Set([...htmlPages(distDir), ...homes])];
  // Every page shares most of its assets: read and gzip each dist file once.
  const contents = new Map<string, Buffer | null>();
  const readAsset = (file: string): Buffer | null => {
    if (!contents.has(file)) {
      const full = join(distDir, ...file.split("/"));
      contents.set(file, existsSync(full) && statSync(full).isFile() ? readFileSync(full) : null);
    }
    return contents.get(file)!;
  };
  const sizes = new Map<string, number>();
  const sizeOf = (file: string): number => {
    if (!sizes.has(file)) sizes.set(file, gzipSize(readAsset(file) ?? ""));
    return sizes.get(file)!;
  };
  return pages.map((file) => {
    const content = readAsset(file);
    if (content === null) return { file, sizes: null, errors: [`missing: no ${join(distDir, file)}`] };
    const html = content.toString("utf8");
    const pagePath = pagePathFor(file);
    const measured = measurePage(html, pagePath, readAsset, origin, sizeOf);
    const plot = plotInInitialJs(html, pagePath, readAsset, origin, sizeOf).map(
      (module) => `Plot in initial JS: ${module} contains Observable Plot and is in the page's static module graph; Plot loads only by import() (AD-9, AD-17)`,
    );
    return { file, sizes: measured, errors: [...budgetProblems(measured, budgets), ...plot, ...arabicFontErrors(html, file, origin)] };
  });
}

const isMain = (() => {
  try {
    return realpathSync(process.argv[1] ?? "") === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  // Default: the build's output directory, `LL_OUT_DIR` (as in astro.config.mjs) or dist.
  const root = fileURLToPath(new URL("..", import.meta.url));
  const distDir = process.argv[2] ? resolve(process.argv[2]) : resolve(root, process.env.LL_OUT_DIR || "dist");
  const results = checkBudgets(distDir);
  if (results.every((r) => r.sizes === null)) {
    console.error(`check-budgets: no HTML pages in ${distDir}`);
    for (const { file, errors } of results) for (const error of errors) console.error(`  ${file}: ${error}`);
    process.exit(1);
  }
  const budgets = `budgets ${kb(BUDGETS.js)} / ${kb(BUDGETS.inlineData)} / ${kb(BUDGETS.total)}`;
  for (const { file, sizes } of results) {
    if (sizes) {
      console.log(
        `check-budgets: ${file}: initial JS ${kb(sizes.js)}, inline data ${kb(sizes.inlineData)}, total initial transfer ${kb(sizes.total)}`,
      );
    }
  }
  console.log(`check-budgets: largest per template (gzip; ${budgets}):`);
  for (const row of templateSummary(results)) {
    console.log(
      `check-budgets:   ${row.template} (${row.pages} page(s)): initial JS ${kb(row.js)}, inline data ${kb(row.inlineData)}, total ${kb(row.total)}`,
    );
  }
  const failures = [...results, ...fontFileErrors(distDir)].filter((r) => r.errors.length > 0);
  if (failures.length > 0) {
    console.error(`check-budgets: ${failures.length} file(s) fail:`);
    for (const { file, errors } of failures) for (const error of errors) console.error(`  ${file}: ${error}`);
    process.exit(1);
  }
  console.log(`check-budgets: all ${results.length} pages are within budget`);
}
