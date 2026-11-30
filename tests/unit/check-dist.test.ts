import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { checkDist, disclaimerErrors } from "../../scripts/check-dist.mjs";

const CLI = fileURLToPath(new URL("../../scripts/check-dist.mjs", import.meta.url));

const DISCLAIMER = `<section class="disclaimer" data-disclaimer aria-label="Disclaimer"><div lang="tr" dir="ltr"><p>Burada…</p></div></section>`;
const page = (footer: string, extra = "") =>
  `<!doctype html><html lang="en"><head><title>x</title><script type="module" src="/a.js"></script></head><body>` +
  `<header><nav><svg><path d="M0 0" /></svg></nav></header><main><p>Hi<br>there</p><img src="/x.png">${extra}</main>` +
  `<footer class="site-footer">${footer}</footer></body></html>`;

describe("disclaimerErrors()", () => {
  it("passes when the Disclaimer is the footer's last element with a lang=tr block", () => {
    expect(disclaimerErrors(page(DISCLAIMER))).toEqual([]);
    expect(disclaimerErrors(page(`<div class="shell-width"><a href="/x/">x</a></div>\n${DISCLAIMER}\n`))).toEqual([]);
    expect(disclaimerErrors(page(DISCLAIMER.replace("<p>Burada…</p>", `<p>a</p></div><div lang="en"><p>b</p>`)))).toEqual(
      [],
    );
  });

  it("fails when the Disclaimer is missing", () => {
    expect(disclaimerErrors(page(""))).toEqual(["expected exactly one [data-disclaimer], found 0"]);
  });

  it("fails when there are two", () => {
    expect(disclaimerErrors(page(DISCLAIMER, DISCLAIMER))).toEqual(["expected exactly one [data-disclaimer], found 2"]);
  });

  it("fails without a lang=tr block", () => {
    expect(disclaimerErrors(page(DISCLAIMER.replace('lang="tr"', 'lang="en"')))).toEqual([
      'the Disclaimer has no lang="tr" block',
    ]);
  });

  it("fails when an element follows it in the footer", () => {
    expect(disclaimerErrors(page(`${DISCLAIMER}<p>after</p>`))).toEqual([
      "the Disclaimer is not the last element of the <footer>",
    ]);
  });

  it("fails when it sits outside the footer or nested deeper in it", () => {
    expect(disclaimerErrors(page("<p>f</p>", DISCLAIMER))).toEqual([
      "the Disclaimer is not the last element of the <footer>",
    ]);
    expect(disclaimerErrors(page(`<div>${DISCLAIMER}</div>`))).toEqual([
      "the Disclaimer is not the last element of the <footer>",
    ]);
  });

  it("fails when the page has no footer", () => {
    expect(disclaimerErrors(`<html><body><main>${DISCLAIMER}</main></body></html>`)).toEqual([
      "expected exactly one site <footer> (a child of <body>), found 0",
    ]);
  });

  it("ignores markup inside comments and scripts", () => {
    expect(disclaimerErrors(page("<!-- " + DISCLAIMER + " -->"))).toEqual([
      "expected exactly one [data-disclaimer], found 0",
    ]);
    const scripted = page(DISCLAIMER).replace("</head>", `<script>const s = '<footer data-disclaimer></footer>';</script></head>`);
    expect(disclaimerErrors(scripted)).toEqual([]);
  });
});

describe("disclaimerErrors() edge cases", () => {
  it("skips scripts correctly after text with İ (which lowercases to two code units)", () => {
    // 200 × "İ": a lowercased copy is 200 code units longer, enough to skip past the Disclaimer.
    const html = page(DISCLAIMER).replace("<main>", `<main><p>${"İ".repeat(200)}</p><script>const s = "<footer data-disclaimer>";</script>`);
    expect(disclaimerErrors(html)).toEqual([]);
    const upper = page(DISCLAIMER).replace("<main>", `<main><p>${"İ".repeat(200)}</p><SCRIPT>x</SCRIPT>`);
    expect(disclaimerErrors(upper)).toEqual([]);
  });

  it("ignores footers inside articles or quotes", () => {
    const html = page(DISCLAIMER, `<article><p>a</p><footer>By someone</footer></article><blockquote><footer>x</footer></blockquote>`);
    expect(disclaimerErrors(html)).toEqual([]);
  });
});

describe("checkDist() and the CLI", () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  function fixture(files: Record<string, string>): string {
    dir = mkdtempSync(join(tmpdir(), "check-dist-"));
    for (const [path, html] of Object.entries(files)) {
      mkdirSync(join(dir, path, ".."), { recursive: true });
      writeFileSync(join(dir, path), html);
    }
    return dir;
  }

  it("lists every failing file", () => {
    const root = fixture({ "en/index.html": page(DISCLAIMER), "tr/index.html": page(""), "404.html": page(`${DISCLAIMER}<p>x</p>`) });
    expect(checkDist(root)).toEqual({
      files: 3,
      failures: [
        { file: "404.html", errors: ["the Disclaimer is not the last element of the <footer>"] },
        { file: join("tr", "index.html"), errors: ["expected exactly one [data-disclaimer], found 0"] },
      ],
    });
    const run = spawnSync(process.execPath, [CLI, root], { encoding: "utf8" });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("2 of 3 built pages fail");
    expect(run.stderr).toContain(join("tr", "index.html"));
  });

  it("exits 0 when every page passes, and 1 when there are no pages", () => {
    const root = fixture({ "index.html": page(DISCLAIMER), "en/index.html": page(DISCLAIMER), "sitemap-index.xml": "<x/>" });
    const ok = spawnSync(process.execPath, [CLI, root], { encoding: "utf8" });
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain("all 2 built pages");
    rmSync(root, { recursive: true, force: true });
    const empty = fixture({ "a.txt": "x" });
    expect(spawnSync(process.execPath, [CLI, empty], { encoding: "utf8" }).status).toBe(1);
  });
});
