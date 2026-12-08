import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  BUDGETS,
  budgetProblems,
  checkBudgets,
  homePages,
  initialAssets,
  measurePage,
  stylesheetFonts,
  TOTAL_BUDGET_BYTES,
} from "../../scripts/check-budgets.ts";
import { gzipSize } from "../../scripts/check-dist.mjs";
import { siteConfig } from "../../site.config";

// Story 1.17: the Home budgets (initial JS 50 KB, inline data 20 KB, total initial transfer 300 KB,
// all gzip), checked on temporary dist trees.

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
  it("has the NFR budgets and checks every enabled Home", () => {
    expect(BUDGETS).toEqual({ js: 50 * 1024, inlineData: 20 * 1024, total: TOTAL_BUDGET_BYTES });
    expect(TOTAL_BUDGET_BYTES).toBe(300 * 1024);
    expect(homePages()).toEqual(["tr/index.html", "en/index.html"]);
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

  it("passes within budget and prints the sizes of both pages", () => {
    const out = run(dist(baseFiles()));
    expect(out.status).toBe(0);
    expect(out.stdout).toMatch(/tr\/index\.html: initial JS [\d.]+ KB, inline data [\d.]+ KB, total initial transfer [\d.]+ KB/);
    expect(out.stdout).toMatch(/en\/index\.html: initial JS/);
    expect(out.stdout).toContain("all 2 Home pages are within budget");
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

  it("fails with the path when a Home page is missing", () => {
    const files = baseFiles();
    delete files["tr/index.html"];
    const dir = dist(files);
    const out = run(dir);
    expect(out.status).toBe(1);
    expect(out.stderr).toContain(`tr/index.html: missing: no ${join(dir, "tr/index.html")}`);
    expect(checkBudgets(dir).find((r) => r.file === "tr/index.html")?.sizes).toBeNull();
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
    const arHome = home().replace(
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
