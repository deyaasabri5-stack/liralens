import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

// scripts/lint.mjs check 8 (Story 2.1): Observable Plot only in chart draw modules, and those only
// loaded with import().
const root = fileURLToPath(new URL("../..", import.meta.url));
const lint = join(root, "scripts", "lint.mjs");
let dirs: string[] = [];

function fixture(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "lint-plot-"));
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

const runLint = (dir: string) =>
  spawnSync(process.execPath, [lint], { env: { ...process.env, LINT_ROOT: dir }, encoding: "utf8" });

afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});

// Built by concatenation so this file does not itself trip the rule.
const PLOT = "@observablehq/" + "plot";
const DRAW = "./rate-chart-" + "draw";

describe("lint: Plot only in lazy chart draw modules", () => {
  it("passes Plot in a draw module that is loaded with import()", () => {
    const res = runLint(
      fixture({
        "src/components/charts/rate-chart-draw.ts": `import * as Plot from "${PLOT}";\nexport const p = Plot;\n`,
        "src/components/charts/rate-chart-controller.ts":
          `type M = typeof import("${DRAW}");\nimport type { X } from "${DRAW}";\nexport const load = () => import("${DRAW}");\n`,
        "src/components/charts/note.ts": `// import * as Plot from "${PLOT}";\nexport const n = 1;\n`,
      }),
    );
    expect(res.status, res.stderr).toBe(0);
  });

  it.each([
    ["src/lib/x.ts", `import * as Plot from "${PLOT}";\n`],
    ["src/components/charts/rate-chart-controller.ts", `import { plot } from "${PLOT}";\n`],
    ["src/components/Thing.astro", `---\nimport * as Plot from "${PLOT}";\n---\n<p>x</p>\n`],
    ["src/lib/y.ts", `export const load = () => import("${PLOT}");\n`],
    ["src/lib/z.ts", `import "${PLOT}/dist/plot.js";\n`],
    ["tests/unit/a.test.ts", `import * as Plot from "${PLOT}";\n`],
    ["src/components/charts/sub/rate-chart-draw.ts", `import * as Plot from "${PLOT}";\n`],
  ])("fails Plot imported by %s", (path, body) => {
    const res = runLint(fixture({ [path]: body }));
    expect(res.status).toBe(1);
    expect(res.stderr).toContain(`${path}:`);
    expect(res.stderr).toMatch(/imported outside a chart draw module/);
  });

  it.each([
    ["src/components/charts/rate-chart-controller.ts", `import { renderChart } from "${DRAW}";\n`],
    ["src/components/charts/RateChart.astro", `---\nimport { renderChart } from "${DRAW}.ts";\n---\n<p>x</p>\n`],
    ["src/components/charts/index.ts", `export * from "${DRAW}";\n`],
    ["src/lib/side.ts", `import "../components/charts/${DRAW.slice(2)}";\n`],
    ["tests/unit/draw.test.ts", `import { loadRates } from "../../src/components/charts/${DRAW.slice(2)}";\n`],
  ])("fails a static import of the draw module in %s", (path, body) => {
    const res = runLint(
      fixture({ "src/components/charts/rate-chart-draw.ts": `import * as Plot from "${PLOT}";\n`, [path]: body }),
    );
    expect(res.status).toBe(1);
    expect(res.stderr).toContain(`${path}:`);
    expect(res.stderr).toMatch(/statically imported; load it with import\(\)/);
  });
});
