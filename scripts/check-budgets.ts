#!/usr/bin/env node
// Home performance budgets (Story 1.17, NFR-1, AD-17), run by `npm run build` after check-dist and on
// the e2e fixture build. For the built Home of every enabled language ({dist}/{lang}/index.html) it
// measures, gzip:
//   - initial JS: every <script type="module" src> plus the /_astro/ modules it imports statically,
//     transitively, each counted once (the same measure as check-dist): at most 50 KB;
//   - inline data: every inline <script type="application/json"> body: at most 20 KB;
//   - total initial transfer: the HTML + linked stylesheets + initial JS + preloaded fonts + <img>
//     sources + every font file a linked stylesheet references with url() (Story 7.5, D5: the Arabic
//     Home links the Noto Sans Arabic stylesheet, so both of its weights count, the worst case), each
//     file counted once: at most 300 KB.
// It prints the sizes and fails (exit 1) naming the page and the budget it exceeds, or a missing page.
// check-dist keeps its per-page JS and inline-data checks for every page until Story 8.6.
//
// Usage: node scripts/check-budgets.ts [path/to/dist]   (default: $LL_OUT_DIR, else dist)
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { siteConfig } from "../site.config.ts";
import {
  decodeEntities,
  descendants,
  distFileFor,
  gzipSize,
  initialJs,
  inlineJsonBodies,
  INLINE_DATA_BUDGET_BYTES,
  JS_BUDGET_BYTES,
  pagePathFor,
  parseHtml,
} from "./check-dist.mjs";

/** Total initial transfer per page, gzip (NFR-1). */
export const TOTAL_BUDGET_BYTES = 300 * 1024;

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
  /** The dist-relative page file, e.g. `en/index.html`. */
  file: string;
  /** `null` when the page is missing. */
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

/** The Home page files checked: `{lang}/index.html` for every enabled language. */
export function homePages(enabled: readonly string[] = siteConfig.locales.enabled): string[] {
  return enabled.map((lang) => `${lang}/index.html`);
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

/** Measures one built page's sizes (gzip). `readAsset` returns a dist file's bytes, or `null`. */
export function measurePage(
  html: string,
  pagePath: string,
  readAsset: (distFile: string) => string | Buffer | null,
  origin: string = siteConfig.siteUrl,
): PageSizes {
  const js = initialJs(html, pagePath, readAsset, origin).bytes;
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
    return content === null ? sum : sum + gzipSize(content);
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

/** Checks the Home pages of `distDir`. */
export function checkBudgets(
  distDir: string,
  options: { pages?: readonly string[]; origin?: string; budgets?: Budgets } = {},
): PageResult[] {
  const { pages = homePages(), origin = siteConfig.siteUrl, budgets = BUDGETS } = options;
  const readAsset = (file: string): Buffer | null => {
    const full = join(distDir, ...file.split("/"));
    return existsSync(full) && statSync(full).isFile() ? readFileSync(full) : null;
  };
  return pages.map((file) => {
    const content = readAsset(file);
    if (content === null) return { file, sizes: null, errors: [`missing: no ${join(distDir, file)}`] };
    const sizes = measurePage(content.toString("utf8"), pagePathFor(file), readAsset, origin);
    return { file, sizes, errors: budgetProblems(sizes, budgets) };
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
  const budgets = `budgets ${kb(BUDGETS.js)} / ${kb(BUDGETS.inlineData)} / ${kb(BUDGETS.total)}`;
  for (const { file, sizes } of results) {
    if (sizes) {
      console.log(
        `check-budgets: ${file}: initial JS ${kb(sizes.js)}, inline data ${kb(sizes.inlineData)}, total initial transfer ${kb(sizes.total)} (gzip; ${budgets})`,
      );
    }
  }
  const failures = results.filter((r) => r.errors.length > 0);
  if (failures.length > 0) {
    console.error(`check-budgets: ${failures.length} Home page(s) fail:`);
    for (const { file, errors } of failures) for (const error of errors) console.error(`  ${file}: ${error}`);
    process.exit(1);
  }
  console.log(`check-budgets: all ${results.length} Home pages are within budget`);
}
