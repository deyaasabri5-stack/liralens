import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../..", import.meta.url));
const lint = join(root, "scripts", "lint.mjs");
let dirs: string[] = [];

/** A minimal passing tree for scripts/lint.mjs, plus `files`. */
function fixture(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "lint-fixture-"));
  dirs.push(dir);
  cpSync(join(root, ".nvmrc"), join(dir, ".nvmrc"));
  const { engines } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  writeFileSync(join(dir, "package.json"), JSON.stringify({ engines }));
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), body);
  }
  return dir;
}

function runLint(dir: string) {
  return spawnSync(process.execPath, [lint], { env: { ...process.env, LINT_ROOT: dir }, encoding: "utf8" });
}

afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});

// Built by concatenation so this test file does not itself trip the lint.
const FORBIDDEN = [
  "https://example.org/" + "today" + ".xml",
  "https://www.tcmb.gov.tr" + "/" + "kurlar/202611/27112026.xml",
  "https://api.n" + "bp.pl/api/exchangerates",
  "Data from " + "N" + "BP",
  "Banca " + "d'Italia",
  "api." + "frank" + "furter.app/latest",
  "TODAY" + ".XML",
  "Frank" + "furter",
  "n" + "bp",
  "banca" + "ditalia.it",
  "Banca d’" + "Italia",
];

// Built by concatenation so this file does not trip the zod-import check.
const ZOD_IMPORT_LINE = 'import { z } from "' + 'zod";\n';

describe("lint: forbidden data sources", () => {
  it("passes a clean tree", () => {
    const res = runLint(fixture({ "src/lib/ok.ts": 'export const x = "ECB";\n' }));
    expect(res.status, res.stderr).toBe(0);
  });

  it.each(FORBIDDEN)("fails on %s and names the file and line", (ref) => {
    const res = runLint(fixture({ "README.md": "# Readme\n\n" + ref + "\n" }));
    expect(res.status).toBe(1);
    expect(res.stderr).toMatch(/README\.md:3: forbidden data source reference/);
  });

  it("scans files outside the source directories too", () => {
    const res = runLint(fixture({ ".github/workflows/x.yml": "url: " + "today" + ".xml\n" }));
    expect(res.status).toBe(1);
    expect(res.stderr).toContain(".github/workflows/x.yml:1:");
  });

  it("ignores .env, symlinks, data/ and binary files, but scans .env.example", () => {
    const ref = "today" + ".xml\n";
    const clean = fixture({ ".env": ref, "data/x.json": ref, "src/bin.txt": "\0" + ref });
    symlinkSync(join(clean, ".env"), join(clean, "src", "link.md"));
    expect(runLint(clean).status, runLint(clean).stderr).toBe(0);
    const res = runLint(fixture({ ".env.example": ref }));
    expect(res.status).toBe(1);
    expect(res.stderr).toContain(".env.example:1:");
  });
});

describe("lint: zod imports", () => {
  it("fails on a zod import under src/", () => {
    const res = runLint(fixture({ "src/lib/x.ts": ZOD_IMPORT_LINE }));
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('src/lib/x.ts:1: import Zod from "astro/zod"');
  });

  it("fails on a zod import in a root *.config.ts", () => {
    const res = runLint(fixture({ "site.config.ts": ZOD_IMPORT_LINE }));
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('site.config.ts:1: import Zod from "astro/zod"');
  });
});

describe("lint: analytics import boundary", () => {
  const ok = [
    'import { byCode } from "../currencies.ts";\n',
    'import { byCode } from "../currencies";\n',
    'import type { Rate } from "../data/schemas.ts";\n',
    'import type {\n  Rate,\n  MetaFile,\n} from "../data/schemas";\n',
    'export type { Rate } from "../data/schemas.ts";\n',
    'import * as d from "./derive.ts";\n',
    'export { pctChange } from "./change";\n',
    '// import { readFileSync } from "node:fs";\n',
    '/* fetch(url); process.env; import.meta */\nexport const x = 1;\n',
    'const s = "https://example.org"; // comment after a string with //\n',
  ];
  const bad: [string, string][] = [
    ['import { Rate } from "../data/schemas.ts";\n', "only `import type` is allowed"],
    ['import { type Rate } from "../data/schemas.ts";\n', "only `import type` is allowed"],
    ['import { z } from "astro/zod";\n', 'analytics import "astro/zod" not allowed'],
    ['import { readFileSync } from "node:fs";\n', 'analytics import "node:fs" not allowed'],
    ['import { SOURCES } from "../sources.ts";\n', 'analytics import "../sources.ts" not allowed'],
    ['import /* c */ { readFileSync } from "node:fs";\n', 'analytics import "node:fs" not allowed'],
    ['import { /* x */ readFileSync } from /* y */ "node:fs";\n', 'analytics import "node:fs" not allowed'],
    ['import { byCode } from "../currencies/";\n', 'analytics import "../currencies/" has a trailing slash'],
    ['const r = fetch("https://example.org");\n', "fetch( is not allowed"],
    ['const k = process.env.KEY;\n', "process. is not allowed"],
    ['const u = import.meta.url;\n', "import.meta is not allowed"],
    ['export { x } from "../routes.ts";\n', 'analytics import "../routes.ts" not allowed'],
    ['import "../polyfill.ts";\n', 'analytics import "../polyfill.ts" not allowed'],
    ['const m = await import("../currencies.ts");\n', "dynamic import or require"],
    ['const fs = require("node:fs");\n', "dynamic import or require"],
  ];

  it.each(ok)("allows %j", (body) => {
    const res = runLint(fixture({ "src/lib/analytics/x.ts": body }));
    expect(res.status, res.stderr).toBe(0);
  });

  it.each(bad)("fails on %j", (body, message) => {
    const res = runLint(fixture({ "src/lib/analytics/x.ts": "// header\n" + body }));
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("src/lib/analytics/x.ts:2: ");
    expect(res.stderr).toContain(message);
  });

  it("checks nested files, resolving paths from their own folder", () => {
    const good = runLint(fixture({ "src/lib/analytics/sub/y.ts": 'import { byCode } from "../../currencies.ts";\n' }));
    expect(good.status, good.stderr).toBe(0);
    const res = runLint(fixture({ "src/lib/analytics/sub/y.ts": 'import { SOURCES } from "../../sources.ts";\n' }));
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("src/lib/analytics/sub/y.ts:1:");
  });

  it("does not apply outside src/lib/analytics", () => {
    const res = runLint(fixture({ "src/lib/other.ts": 'import { SOURCES } from "./sources.ts";\n' }));
    expect(res.status, res.stderr).toBe(0);
  });
});
