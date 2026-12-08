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
  it("ignores the build outputs dist/ and dist-fixtures/, but scans a look-alike directory", () => {
    const ref = "today" + ".xml\n";
    const clean = fixture({ "dist/en/sources/index.html": ref, "dist-fixtures/en/sources/index.html": ref });
    expect(runLint(clean).status, runLint(clean).stderr).toBe(0);
    const res = runLint(fixture({ "dist-other/x.html": ref }));
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("dist-other/x.html:1:");
  });
});

describe("lint: Sources & Method non-use statement exemption (Story 3.4)", () => {
  const TODAY = "Never the TCMB " + "today" + ".xml file.\n";
  const KURLAR = "Never www.tcmb.gov.tr" + "/" + "kurlar pages.\n";

  it("lets src/content/fixed/sources-data/*.md name the TCMB file and pages it never uses", () => {
    const res = runLint(fixture({ "src/content/fixed/sources-data/en.md": TODAY, "src/content/fixed/sources-data/tr.md": KURLAR }));
    expect(res.status, res.stderr).toBe(0);
  });

  it("still forbids every other source in those files", () => {
    const res = runLint(fixture({ "src/content/fixed/sources-data/en.md": "# x\nData from " + "N" + "BP\n" }));
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("src/content/fixed/sources-data/en.md:2: forbidden data source reference (N" + "BP)");
  });

  it.each([
    "src/content/fixed/sources-data/meta.yaml",
    "src/content/fixed/sources-data/sub/en.md",
    "src/content/fixed/sources-calculations/en.md",
    "src/content/pages/sources/en.md",
    "tests/fixtures/src/content/fixed/sources-data/en.md",
  ])("does not apply to %s", (path) => {
    const res = runLint(fixture({ [path]: TODAY }));
    expect(res.status).toBe(1);
    expect(res.stderr).toContain(`${path}:1: forbidden data source reference (TCMB ${"today"}.xml)`);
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

describe("lint: hand-written internal paths", () => {
  const bad: [string, string][] = [
    ["src/components/Nav.astro", '<a href="/tr/currencies/">x</a>\n'],
    ["src/pages/x.astro", "<a href={`/en/currency/usd/`}>x</a>\n"],
    ["src/pages/x.astro", '<a href={"/en/"}>x</a>\n'],
    ["src/pages/y.astro", "<img src='/ru/x.png' />\n"],
    ["src/pages/z.astro", '<a href="/ar/">x</a>\n'],
    ["src/pages/w.astro", '<a href="/en">x</a>\n'],
    ["src/pages/u.astro", "<a href=/tr/currencies/>x</a>\n"],
    ["src/pages/i.astro", "<a href={`/${lang}/currencies/`}>x</a>\n"],
    ["src/pages/c.astro", '<a href={"/" + lang + "/"}>x</a>\n'],
    ["src/pages/s.astro", '<img srcset="/tr/a.png 1x" alt="" />\n'],
    ["src/pages/f.astro", '<form action="/en/search/"></form>\n'],
    ["src/pages/b.astro", '<button formaction="/tr/x/">x</button>\n'],
    ["src/components/Links.ts", 'export const link = { href: "/tr/currencies/" };\n'],
    ["src/components/Links.ts", 'export const link = { "href": `/${lang}/` };\n'],
    ["src/pages/r.astro", 'return Astro.redirect("/tr/");\n'],
    ["src/pages/r.astro", "return Astro.redirect(`/${lang}/`);\n"],
    ["src/layouts/Base.astro", '<link rel="alternate" href="/en/" />\n'],
  ];

  it.each(bad)("fails on %s %j and names the file and line", (path, body) => {
    const res = runLint(fixture({ [path]: "---\n---\n" + body }));
    expect(res.status).toBe(1);
    expect(res.stderr).toContain(`${path}:3: hand-written internal path`);
  });

  it("covers every locale in the locale table", async () => {
    const { LOCALES } = await import("../../src/i18n/locales");
    for (const { code } of LOCALES) {
      const res = runLint(fixture({ "src/pages/x.astro": `<a href="/${code}/">x</a>\n` }));
      expect(res.status, code).toBe(1);
    }
  });

  it("allows route helpers, the root, other paths, comments and files outside components/pages/layouts", () => {
    const res = runLint(
      fixture({
        "src/pages/a.astro":
          '<a href={homePath(lang)}>x</a>\n<a href="/">x</a>\n<a href="/trade/">x</a>\n<a href={"/" }>x</a>\n',
        "src/pages/comments.astro":
          '---\n// <a href="/tr/">\n/* redirect("/en/") */\n---\n<!-- <a href="/ru/">x</a>\n -->\n',
        "src/components/b.astro": '<a data-href="/tr/">x</a>\n',
        "src/lib/routes.ts": "export const p = `/tr/`;\n",
      }),
    );
    expect(res.status, res.stderr).toBe(0);
  });
});

describe("lint: format.ts is the only formatter (check 7)", () => {
  // Built by concatenation so this test file does not itself trip the lint.
  const INTL = "In" + "tl";
  const LOCALE_STRING = ".toLo" + "caleString(";
  const NEW_DATE = "new " + "Date(";
  const bad: [string, string, string][] = [
    ["src/lib/x.ts", `export const f = new ${INTL}.NumberFormat("tr-TR");\n`, `${INTL} is not allowed`],
    ["src/lib/x.ts", `export const f = ${INTL}\n  .DateTimeFormat;\n`, `${INTL} is not allowed`],
    ["src/lib/x.ts", `const f = ${INTL}["NumberFormat"];\n`, `${INTL} is not allowed`],
    ["src/lib/x.ts", `const f = ${INTL}?.NumberFormat;\n`, `${INTL} is not allowed`],
    ["src/lib/x.ts", `const f = globalThis["${INTL}"].NumberFormat;\n`, `${INTL} is not allowed`],
    ["src/lib/x.ts", `const f = window[ '${INTL}' ];\n`, `${INTL} is not allowed`],
    ["pipeline/run.ts", `const f = new ${INTL}.DateTimeFormat("en-CA");\n`, `${INTL} is not allowed`],
    ["pipeline/scripts/other.ts", `const f = new ${INTL}.DateTimeFormat("en-CA");\n`, `${INTL} is not allowed`],
    ["src/components/A.astro", `---\n---\n<p>{x${LOCALE_STRING}"tr")}</p>\n`, "toLocale*String("],
    ["src/pages/p.astro", `---\nconst s = d.toLo` + `caleDateString("en");\n---\n`, "toLocale*String("],
    ["src/lib/y.ts", `export const s = d.toLo` + `caleTimeString ();\n`, "toLocale*String("],
    ["src/lib/y.ts", `export const s = (1)${LOCALE_STRING});\n`, "toLocale*String("],
    ["src/lib/d.ts", "export const d = " + NEW_DATE + "rateDate);\n", NEW_DATE + "rateDate…)"],
    ["src/lib/d.ts", "export const d = " + NEW_DATE + " rate.date );\n", NEW_DATE + "rate.date…)"],
    ["src/lib/d.ts", "export const d = " + NEW_DATE + "r?.Date);\n", NEW_DATE + "r?.Date…)"],
    ["scripts/s.mjs", "const d = " + NEW_DATE + "DATE);\n", NEW_DATE + "DATE…)"],
    ["src/lib/d.ts", "const d = " + NEW_DATE + "RATE_DATE);\n", NEW_DATE + "RATE_DATE…)"],
    ["src/lib/d.ts", "const d = " + NEW_DATE + "rows[0].date);\n", NEW_DATE + "rows[0].date…)"],
    ["src/lib/d.ts", "const d = " + NEW_DATE + "rows[i]?.rateDate);\n", NEW_DATE + "rows[i]?.rateDate…)"],
    ["src/lib/d.ts", "const d = " + NEW_DATE + "`${rateDate}T00:00:00Z`);\n", NEW_DATE + "rateDate…)"],
    ["src/lib/d.ts", "const d = " + NEW_DATE + 'rate.date + "T00:00:00Z");\n', NEW_DATE + "rate.date…)"],
    ["src/lib/d.ts", "const t = Date" + ".parse(rate.date);\n", "Date" + ".parse(rate.date…)"],
    ["src/lib/d.ts", "const t = Date . parse(`${isoDate}Z`);\n", "Date" + ".parse(isoDate…)"],
    ["tests/unit/t.test.ts", `const f = new ${INTL}.Collator("tr");\n`, `${INTL} is not allowed`],
    ["src/lib/analytics/change.ts", `const f = new ${INTL}.NumberFormat("en");\n`, `${INTL} is not allowed`],
    ["src/i18n/other.ts", `const f = new ${INTL}.NumberFormat("en");\n`, `${INTL} is not allowed`],
    ["site.config.ts", `export const f = ${INTL}.NumberFormat;\n`, `${INTL} is not allowed`],
  ];

  it.each(bad)("fails on %s %j and names the file and line", (path, body, message) => {
    const res = runLint(fixture({ [path]: "// header\n" + body }));
    expect(res.status).toBe(1);
    expect(res.stderr).toMatch(new RegExp(`${path.replace(/[.?]/g, "\\$&")}:\\d+: `));
    expect(res.stderr).toContain(message);
  });

  it("reports the line of the call", () => {
    const res = runLint(fixture({ "src/lib/x.ts": "// a\n// b\nconst f = new " + INTL + ".NumberFormat();\n" }));
    expect(res.status).toBe(1);
    expect(res.stderr).toContain(`src/lib/x.ts:3: ${INTL} is not allowed`);
  });

  it("allows format.ts, the Istanbul-clock helpers, comments and harmless Date use", () => {
    const res = runLint(
      fixture({
        "src/i18n/format.ts": `export const f = new ${INTL}.NumberFormat("tr-TR");\nconst d = ${NEW_DATE}rateDate);\n`,
        "src/lib/analytics/freshness.ts": `const f = new ${INTL}.DateTimeFormat("en-US", { timeZone: "Europe/Istanbul" });\n`,
        "pipeline/evds.ts": `const f = new ${INTL}.DateTimeFormat("en-CA");\n`,
        "pipeline/scripts/probe-evds.ts": `const s = new Date()${LOCALE_STRING});\n`,
        "src/lib/names.ts":
          `const a = ${NEW_DATE}updatedAt);\nconst b = ${NEW_DATE}candidate);\nconst c = Date.parse(now);\n` +
          `const d = ${NEW_DATE}dates.length);\nconst e = ${NEW_DATE}Date.UTC(2026, 0, 1));\nconst f = ${NEW_DATE}Date.now());\n` +
          `const g = ${NEW_DATE}validate(x));\nconst h = ${NEW_DATE}mandated);\n`,
        "src/lib/strings.ts":
          `export const a = "${INTL}.NumberFormat is banned";\nexport const b = '${INTL}[x]';\n` +
          "export const c = `" + INTL + ".NumberFormat ${n} x.toLo" + "caleString()`;\nexport const I = " + INTL + ";\n",
        "src/lib/ok.ts":
          `// ${INTL}.NumberFormat and x${LOCALE_STRING})\n/* ${NEW_DATE}rateDate) */\n` +
          "const a = new Date();\nconst b = new Date(now);\nconst c = new Date(`${s}T00:00:00Z`);\nconst d = new Date(Date.UTC(2026, 0, 1));\n" +
          "const e = new Date(ms).toISOString();\nconst intlLocale = 'tr-TR';\nconst x = s.toLocaleUpperCase('tr');\n",
        "src/pages/c.astro": `---\n---\n<!-- ${INTL}.NumberFormat -->\n<p>ok</p>\n`,
      }),
    );
    expect(res.status, res.stderr).toBe(0);
  });
});
