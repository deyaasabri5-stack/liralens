import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  arabicFontErrors,
  BUDGETS,
  budgetProblems,
  checkBudgets,
  FONT_FILE_MAX_BYTES,
  fontFileErrors,
  htmlPages,
  initialAssets,
  measurePage,
  PLOT_MARKER,
  plotInInitialJs,
  stylesheetFonts,
  templateOf,
  templateSummary,
  TOTAL_BUDGET_BYTES,
} from "../../scripts/check-budgets.ts";
import { gzipSize, initialJs, pagePathFor } from "../../scripts/check-dist.mjs";
import { siteConfig } from "../../site.config";

// Story 1.17: the budgets (initial JS 50 KB, inline data 20 KB, total initial transfer 300 KB, all
// gzip), checked on temporary dist trees. Story 8.6: every HTML page, Plot never in initial JS, the
// Arabic font only on lang="ar" pages, font files are subsets; then the real builds, when present.

const CLI = fileURLToPath(new URL("../../scripts/check-budgets.ts", import.meta.url));
const ORIGIN = siteConfig.siteUrl;

/** About `kb` KB of incompressible text. */
const noise = (kb: number) => randomBytes(Math.ceil(kb * 1024 * 1.05)).toString("base64");

const home = (extra = "") =>
  `<!doctype html><html lang="en"><head><title>Home</title><link rel="stylesheet" href="/_astro/site.css">` +
  `<link rel="preload" as="font" href="/fonts/a.woff2" crossorigin><link rel="icon" href="/favicon.svg">` +
  `<script type="module" src="/_astro/home.js"></script></head><body><main><h1>Home</h1>` +
  `<img src="/img/x.png" alt=""><img src="https://cdn.example/y.png" alt="">${extra}</main></body></html>`;

const baseFiles = (): Record<string, string> => ({
  "_astro/site.css": "body{margin:0}",
  "_astro/home.js": `import"./shared.js";`,
  "_astro/shared.js": "export const a=1;",
  "fonts/a.woff2": "font",
  "img/x.png": "png",
  "favicon.svg": noise(400),
  "tr/index.html": home(),
  "en/index.html": home(),
  "ar/index.html": home(),
  "ru/index.html": home(),
});

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function dist(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "check-budgets-"));
  dirs.push(dir);
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), body);
  }
  return dir;
}

const run = (dir: string) => spawnSync(process.execPath, [CLI, dir], { encoding: "utf8" });

describe("check-budgets", () => {
  it("has the NFR budgets and checks every HTML page, the root and 404 pages included (Story 8.6)", () => {
    expect(BUDGETS).toEqual({ js: 50 * 1024, inlineData: 20 * 1024, total: TOTAL_BUDGET_BYTES });
    expect(TOTAL_BUDGET_BYTES).toBe(300 * 1024);
    const dir = dist({ ...baseFiles(), "index.html": home(), "404.html": home(), "en/404.html": home(), "en/currency/usd/index.html": home() });
    expect(htmlPages(dir)).toEqual(["404.html", "ar/index.html", "en/404.html", "en/currency/usd/index.html", "en/index.html", "index.html", "ru/index.html", "tr/index.html"]);
    expect(checkBudgets(dir).map((r) => r.file)).toEqual(htmlPages(dir));
    const out = run(dir);
    expect(out.status).toBe(0);
    for (const file of htmlPages(dir)) expect(out.stdout).toContain(`check-budgets: ${file}: initial JS`);
    expect(out.stdout).toContain("all 8 pages are within budget");
  });

  it("counts stylesheets, preloaded fonts and same-origin images once each, never other links", () => {
    const html = home(`<img src="/img/x.png" alt="">`);
    expect(initialAssets(html, "/en/", ORIGIN).sort()).toEqual(["_astro/site.css", "fonts/a.woff2", "img/x.png"]);
  });

  it("total = HTML + stylesheets + initial JS + fonts + images, gzip", () => {
    const files = baseFiles();
    const html = files["en/index.html"]!;
    const sizes = measurePage(html, "/en/", (f) => files[f] ?? null, ORIGIN);
    const js = gzipSize(files["_astro/home.js"]!) + gzipSize(files["_astro/shared.js"]!);
    expect(sizes.js).toBe(js);
    expect(sizes.inlineData).toBe(0);
    const assets = ["_astro/site.css", "fonts/a.woff2", "img/x.png"].reduce((n, f) => n + gzipSize(files[f]!), 0);
    expect(sizes.total).toBe(gzipSize(html) + js + assets);
  });

  it("passes within budget and prints the sizes of every page", () => {
    const out = run(dist(baseFiles()));
    expect(out.status).toBe(0);
    expect(out.stdout).toMatch(/tr\/index\.html: initial JS [\d.]+ KB, inline data [\d.]+ KB, total initial transfer [\d.]+ KB/);
    expect(out.stdout).toMatch(/en\/index\.html: initial JS/);
    expect(out.stdout).toContain("all 4 pages are within budget");
  });

  it("fails naming the page and the JS budget", () => {
    const files = { ...baseFiles(), "_astro/shared.js": noise(55) };
    const out = run(dist(files));
    expect(out.status).toBe(1);
    expect(out.stderr).toMatch(/en\/index\.html: initial JS is [\d.]+ KB gzip, over the 50\.0 KB budget/);
    expect(out.stderr).toMatch(/tr\/index\.html: initial JS is/);
  });

  it("fails naming the page and the inline-data budget", () => {
    const files = {
      ...baseFiles(),
      "en/index.html": home(`<script type="application/json" data-inline-slice>${JSON.stringify(noise(25))}</script>`),
    };
    const out = run(dist(files));
    expect(out.status).toBe(1);
    expect(out.stderr).toMatch(/en\/index\.html: inline data is [\d.]+ KB gzip, over the 20\.0 KB budget/);
    expect(out.stderr).not.toMatch(/tr\/index\.html/);
  });

  it("fails naming en/index.html when the total initial transfer is over 300 KB", () => {
    const files: Record<string, string> = { ...baseFiles(), "img/x.png": noise(310) };
    files["tr/index.html"] = files["tr/index.html"]!.replace('<img src="/img/x.png" alt="">', "");
    const out = run(dist(files));
    expect(out.status).toBe(1);
    expect(out.stderr).toMatch(/en\/index\.html: total initial transfer is [\d.]+ KB gzip, over the 300\.0 KB budget/);
    expect(out.stderr).not.toMatch(/tr\/index\.html/);
    expect(out.stderr).not.toMatch(/initial JS is|inline data is/);
  });

  it("fails naming an enabled language's Home when it is missing from the dist", () => {
    const files = baseFiles();
    delete files["tr/index.html"];
    const dir = dist(files);
    const tr = checkBudgets(dir).find((r) => r.file === "tr/index.html");
    expect(tr).toEqual({ file: "tr/index.html", sizes: null, errors: [`missing: no ${join(dir, "tr/index.html")}`] });
    const out = run(dir);
    expect(out.status).toBe(1);
    expect(out.stderr).toContain(`  tr/index.html: missing: no ${join(dir, "tr/index.html")}`);
    expect(out.stderr).not.toMatch(/en\/index\.html:/);
  });

  it("reports a listed page that is missing, and fails a dist with no pages", () => {
    const files = baseFiles();
    delete files["tr/index.html"];
    const dir = dist(files);
    const [tr] = checkBudgets(dir, { pages: ["tr/index.html"] });
    expect(tr).toEqual({ file: "tr/index.html", sizes: null, errors: [`missing: no ${join(dir, "tr/index.html")}`] });
    const empty = run(dist({ "_astro/site.css": "body{}" }));
    expect(empty.status).toBe(1);
    expect(empty.stderr).toMatch(/no HTML pages/);
  });

  it("budgetProblems lists each budget exceeded", () => {
    expect(budgetProblems({ js: 1, inlineData: 1, total: 1, missing: [] })).toEqual([]);
    expect(budgetProblems({ js: 51 * 1024, inlineData: 21 * 1024, total: 301 * 1024, missing: [] })).toHaveLength(3);
  });

  it("fails naming the page and the file when a referenced asset is missing from dist", () => {
    const files = baseFiles();
    delete files["_astro/site.css"];
    const out = run(dist(files));
    expect(out.status).toBe(1);
    expect(out.stderr).toMatch(/en\/index\.html: references _astro\/site\.css, which is not in dist/);
    expect(out.stderr).toMatch(/tr\/index\.html: references _astro\/site\.css/);
  });

  it("decodes percent-encoded asset paths, so the file is found and measured", () => {
    const html = home().replace('href="/fonts/a.woff2"', 'href="/fonts/a%20b.woff2"');
    expect(initialAssets(html, "/en/", ORIGIN)).toContain("fonts/a b.woff2");
    const files: Record<string, string> = { ...baseFiles(), "fonts/a b.woff2": "font" };
    const sizes = measurePage(html, "/en/", (f) => files[f] ?? null, ORIGIN);
    expect(sizes.missing).toEqual([]);
    // A malformed escape keeps the raw path, which is then reported as missing.
    const bad = home().replace('href="/fonts/a.woff2"', 'href="/fonts/a%E0.woff2"');
    expect(measurePage(bad, "/en/", (f) => files[f] ?? null, ORIGIN).missing).toEqual(["fonts/a%E0.woff2"]);
  });

  describe("fonts referenced by a linked stylesheet (Story 7.5, D5)", () => {
    const FONT_CSS =
      `@font-face{font-family:"Noto Sans Arabic";font-weight:400;src:url(./a-400.woff2) format("woff2")}\n` +
      `@font-face{font-family:"Noto Sans Arabic";font-weight:700;src:url("/fonts/a-700.woff2") format("woff2")}\n` +
      `@font-face{font-family:x;src:url('a-400.woff2'),url(https://cdn.example/z.woff2),url(data:font/woff2;base64,AA==)}` +
      `.x{background:url(/img/bg.png)}`;
    const arHome = home().replace('<html lang="en">', '<html lang="ar">').replace(
      '<link rel="stylesheet" href="/_astro/site.css">',
      '<link rel="stylesheet" href="/fonts/noto-sans-arabic.css"><link rel="stylesheet" href="/_astro/site.css">',
    ).replace(/<link rel="preload"[^>]*>/, "");

    it("lists same-origin font files once, resolved against the stylesheet, never images, data: or other origins", () => {
      expect(stylesheetFonts(FONT_CSS, "fonts/noto-sans-arabic.css", ORIGIN)).toEqual(["fonts/a-400.woff2", "fonts/a-700.woff2"]);
      expect(stylesheetFonts("body{margin:0}", "_astro/site.css", ORIGIN)).toEqual([]);
    });

    it("counts every font of the Arabic font stylesheet in the total (worst case)", () => {
      const files: Record<string, string> = {
        ...baseFiles(),
        "fonts/noto-sans-arabic.css": FONT_CSS,
        "fonts/a-400.woff2": noise(5),
        "fonts/a-700.woff2": noise(6),
      };
      const sizes = measurePage(arHome, "/ar/", (f) => files[f] ?? null, ORIGIN);
      const js = gzipSize(files["_astro/home.js"]!) + gzipSize(files["_astro/shared.js"]!);
      const assets = ["fonts/noto-sans-arabic.css", "_astro/site.css", "fonts/a-400.woff2", "fonts/a-700.woff2", "img/x.png"].reduce(
        (n, f) => n + gzipSize(files[f]!),
        0,
      );
      expect(sizes.missing).toEqual([]);
      expect(sizes.total).toBe(gzipSize(arHome) + js + assets);
    });

    it("reports a font the stylesheet references that is not in dist", () => {
      const files: Record<string, string> = { ...baseFiles(), "fonts/noto-sans-arabic.css": FONT_CSS, "fonts/a-400.woff2": "f" };
      expect(measurePage(arHome, "/ar/", (f) => files[f] ?? null, ORIGIN).missing).toEqual(["fonts/a-700.woff2"]);
    });

    it("fails the Arabic Home when the font takes the total over 300 KB", () => {
      const files: Record<string, string> = {
        ...baseFiles(),
        "ar/index.html": arHome,
        "fonts/noto-sans-arabic.css": FONT_CSS,
        "fonts/a-400.woff2": noise(160),
        "fonts/a-700.woff2": noise(160),
      };
      const dir = dist(files);
      const [ar] = checkBudgets(dir, { pages: ["ar/index.html"], origin: ORIGIN });
      expect(ar?.errors).toEqual([expect.stringMatching(/^total initial transfer is [\d.]+ KB gzip, over the 300\.0 KB budget$/)]);
      files["fonts/a-700.woff2"] = noise(20);
      const [ok] = checkBudgets(dist(files), { pages: ["ar/index.html"], origin: ORIGIN });
      expect(ok?.errors).toEqual([]);
    });
  });
});

describe("check-budgets: every page (Story 8.6)", () => {
  it("fails naming a non-Home page and each budget it exceeds (51 KB JS, 21 KB data, 301 KB total)", () => {
    const deep = (extra: string) => home(extra).replace('src="/_astro/home.js"', 'src="/_astro/deep.js"');
    const files: Record<string, string> = {
      ...baseFiles(),
      "_astro/deep.js": noise(51),
      "en/currency/usd/index.html": deep(`<script type="application/json">${JSON.stringify(noise(21))}</script>`),
      "img/big.png": noise(301),
      "en/404.html": home(`<img src="/img/big.png" alt="">`),
    };
    const out = run(dist(files));
    expect(out.status).toBe(1);
    expect(out.stderr).toMatch(/ {2}en\/currency\/usd\/index\.html: initial JS is [\d.]+ KB gzip, over the 50\.0 KB budget/);
    expect(out.stderr).toMatch(/ {2}en\/currency\/usd\/index\.html: inline data is [\d.]+ KB gzip, over the 20\.0 KB budget/);
    expect(out.stderr).toMatch(/ {2}en\/404\.html: total initial transfer is [\d.]+ KB gzip, over the 300\.0 KB budget/);
    expect(out.stderr).not.toMatch(/(?:tr|en)\/index\.html:/);
  });

  it("prints the largest value per template", () => {
    expect(templateOf("index.html")).toBe("index.html");
    expect(templateOf("404.html")).toBe("404.html");
    expect(templateOf("en/index.html")).toBe("{lang}/");
    expect(templateOf("ar/404.html")).toBe("{lang}/404");
    expect(templateOf("ru/ahead/index.html")).toBe("{lang}/ahead");
    expect(templateOf("tr/currency/usd/index.html")).toBe("{lang}/currency/*");
    expect(templateOf("en/learn/index.html")).toBe("{lang}/learn");
    // Only the site's known languages become {lang}; any other two-letter folder stays.
    expect(templateOf("xx/index.html")).toBe("xx/");
    const sizes = (js: number) => ({ js, inlineData: js * 2, total: js * 3, missing: [] });
    expect(
      templateSummary([
        { file: "tr/currency/usd/index.html", sizes: sizes(1), errors: [] },
        { file: "en/currency/eur/index.html", sizes: sizes(5), errors: [] },
        { file: "en/index.html", sizes: sizes(2), errors: [] },
        { file: "ar/index.html", sizes: null, errors: ["missing"] },
      ]),
    ).toEqual([
      { template: "{lang}/currency/*", pages: 2, js: 5, inlineData: 10, total: 15 },
      { template: "{lang}/", pages: 1, js: 2, inlineData: 4, total: 6 },
    ]);
    const out = run(dist(baseFiles()));
    expect(out.stdout).toMatch(/largest per template/);
    expect(out.stdout).toMatch(/\{lang\}\/ \(4 page\(s\)\): initial JS [\d.]+ KB, inline data [\d.]+ KB, total [\d.]+ KB/);
  });
});

describe("check-budgets: Plot never in initial JS (Story 8.6, AD-9, AD-17)", () => {
  const PLOT = `export const plot=()=>"var(${PLOT_MARKER})";`;
  const chartPage = home().replace('src="/_astro/home.js"', 'src="/_astro/chart.js"');

  it("passes when Plot is reachable only by dynamic import()", () => {
    const files: Record<string, string> = {
      ...baseFiles(),
      "_astro/chart.js": `import"./shared.js";const go=()=>import("./rate-chart-draw.js");`,
      "_astro/rate-chart-draw.js": `import{plot}from"./range.js";export{plot};`,
      "_astro/range.js": PLOT,
      "en/currency/usd/index.html": chartPage,
    };
    expect(plotInInitialJs(chartPage, "/en/currency/usd/", (f) => files[f] ?? null, ORIGIN)).toEqual([]);
    expect(run(dist(files)).status).toBe(0);
  });

  it("fails naming the page and the module when Plot is in the static module graph", () => {
    const files: Record<string, string> = {
      ...baseFiles(),
      "_astro/chart.js": `import"./shared.js";import{plot}from"./range.js";plot();`,
      "_astro/range.js": PLOT,
      "en/currency/usd/index.html": chartPage,
    };
    expect(plotInInitialJs(chartPage, "/en/currency/usd/", (f) => files[f] ?? null, ORIGIN)).toEqual(["_astro/range.js"]);
    const out = run(dist(files));
    expect(out.status).toBe(1);
    expect(out.stderr).toMatch(/ {2}en\/currency\/usd\/index\.html: Plot in initial JS: _astro\/range\.js contains Observable Plot/);
    expect(out.stderr).not.toMatch(/(?:tr|en)\/index\.html:/);
  });
});

describe("check-budgets: the Arabic font (Story 8.6, Story 7.5)", () => {
  const LINK = '<link rel="stylesheet" href="/fonts/noto-sans-arabic.css">';
  const page = (lang: string, link: boolean) =>
    `<!doctype html><html lang="${lang}"><head>${link ? LINK : ""}<link rel="stylesheet" href="/_astro/site.css"></head><body><h1>x</h1></body></html>`;

  it("a lang=ar page links the stylesheet once; others never", () => {
    expect(arabicFontErrors(page("ar", true), "ar/index.html", ORIGIN)).toEqual([]);
    expect(arabicFontErrors(page("en", false), "en/index.html", ORIGIN)).toEqual([]);
    expect(arabicFontErrors(page("ar", false), "ar/index.html", ORIGIN)).toEqual([
      'Arabic font: a lang="ar" page must link /fonts/noto-sans-arabic.css exactly once, found 0',
    ]);
    expect(arabicFontErrors(page("ar", true).replace(LINK, LINK + LINK), "ar/index.html", ORIGIN)).toHaveLength(1);
    expect(arabicFontErrors(page("ru", true), "ru/index.html", ORIGIN)).toEqual([
      'Arabic font: a page that is not lang="ar" links /fonts/noto-sans-arabic.css',
    ]);
    // A relative href that resolves to the stylesheet counts.
    expect(arabicFontErrors(page("en", false).replace("<head>", '<head><link rel="stylesheet" href="../fonts/noto-sans-arabic.css">'), "en/index.html", ORIGIN)).toHaveLength(1);
  });

  it("fails the build naming the page", () => {
    const files: Record<string, string> = {
      ...baseFiles(),
      "fonts/noto-sans-arabic.css": "@font-face{font-family:x}",
      "ar/index.html": page("ar", false),
      "ru/index.html": page("ru", true),
    };
    const out = run(dist(files));
    expect(out.status).toBe(1);
    expect(out.stderr).toMatch(/ {2}ar\/index\.html: Arabic font: a lang="ar" page must link/);
    expect(out.stderr).toMatch(/ {2}ru\/index\.html: Arabic font: a page that is not lang="ar" links/);
    files["ar/index.html"] = page("ar", true);
    files["ru/index.html"] = page("ru", false);
    expect(run(dist(files)).status).toBe(0);
  });

  it("fails a fonts/*.woff2 over 80 KB, naming the file", () => {
    expect(FONT_FILE_MAX_BYTES).toBe(80 * 1024);
    const ok = dist({ ...baseFiles(), "fonts/a.woff2": "x".repeat(FONT_FILE_MAX_BYTES) });
    expect(fontFileErrors(ok)).toEqual([]);
    expect(run(ok).status).toBe(0);
    const big = dist({ ...baseFiles(), "fonts/b.woff2": "x".repeat(FONT_FILE_MAX_BYTES + 1) });
    expect(fontFileErrors(big)).toEqual([
      { file: "fonts/b.woff2", sizes: null, errors: [`font file is ${FONT_FILE_MAX_BYTES + 1} bytes, over the ${FONT_FILE_MAX_BYTES}-byte (80.0 KB) limit for a subset font`] },
    ]);
    const out = run(big);
    expect(out.status).toBe(1);
    expect(out.stderr).toContain(`  fonts/b.woff2: font file is ${FONT_FILE_MAX_BYTES + 1} bytes, over the ${FONT_FILE_MAX_BYTES}-byte (80.0 KB) limit`);
  });
});

// The real builds, when present (as seo-build.test.ts): `npm test` before any build skips them; CI runs
// this file again after the builds with LL_REQUIRE_BUILDS=1 (ci.yml, deploy.yml), so a missing build fails instead.
describe("check-budgets on the built dist/ and dist-fixtures/ (Story 8.6)", () => {
  const root = fileURLToPath(new URL("../..", import.meta.url));
  const REQUIRE_BUILDS = process.env.LL_REQUIRE_BUILDS === "1";

  for (const name of ["dist", "dist-fixtures"]) {
    it(`${name}/: every page within budget, no Plot in any page's initial JS, fonts are subsets`, () => {
      const dir = join(root, name);
      if (!existsSync(join(dir, "index.html"))) {
        if (REQUIRE_BUILDS) throw new Error(`${name}/ is not built; LL_REQUIRE_BUILDS=1 needs it (run npm run build and npm run test:e2e first)`);
        return;
      }
      const results = checkBudgets(dir);
      expect(results.length).toBeGreaterThan(0);
      expect(results.filter((r) => r.errors.length > 0).flatMap((r) => r.errors.map((e) => `${r.file}: ${e}`))).toEqual([]);
      expect(fontFileErrors(dir)).toEqual([]);
      // The Plot marker: present in the built Plot chunk, absent from every page's initial JS.
      const cache = new Map<string, Buffer | null>();
      const read = (f: string) => {
        if (!cache.has(f)) cache.set(f, existsSync(join(dir, f)) ? readFileSync(join(dir, f)) : null);
        return cache.get(f)!;
      };
      const chunks = readdirSync(join(dir, "_astro")).filter((f) => f.endsWith(".js"));
      const plotChunks = chunks.filter((f) => readFileSync(join(dir, "_astro", f), "utf8").includes(PLOT_MARKER));
      // The marker finds the Plot chunk (the charts' draw modules import it), and only that chunk.
      expect(plotChunks).toHaveLength(1);
      expect(chunks.filter((f) => /-chart-draw\./.test(f)).length).toBeGreaterThan(0);
      let initialModules = 0;
      for (const file of htmlPages(dir)) {
        const html = readFileSync(join(dir, file), "utf8");
        const modules = initialJs(html, pagePathFor(file), read, undefined, () => 0).files as string[];
        initialModules += modules.length;
        for (const module of modules) expect(read(module)!.toString().includes(PLOT_MARKER), `${file}: ${module}`).toBe(false);
      }
      expect(initialModules).toBeGreaterThan(0);
    }, 60_000);
  }
});
