import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

// scripts/lint.mjs rule 10 (Story 8.2): Umami is called only from src/lib/track.ts.
const root = fileURLToPath(new URL("../..", import.meta.url));
const lint = join(root, "scripts", "lint.mjs");
let dirs: string[] = [];

function fixture(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "lint-umami-"));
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

const runLint = (dir: string) => spawnSync(process.execPath, [lint], { env: { ...process.env, LINT_ROOT: dir }, encoding: "utf8" });

afterEach(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
  dirs = [];
});

// Built by concatenation so this file reads clearly as a fixture (tests are exempt anyway).
const UMAMI = "umami";

describe("lint: Umami only through src/lib/track.ts", () => {
  it("passes Umami calls inside src/lib/track.ts, in comments, and in tests", () => {
    const res = runLint(
      fixture({
        "src/lib/track.ts": `const g = globalThis as any;\ng.${UMAMI}?.track("x");\nwindow.${UMAMI}.track("x");\n`,
        "src/lib/other.ts": `// window.${UMAMI}.track("chart_view") is not allowed here\nexport const n = 1;\n`,
        "tests/unit/a.test.ts": `window.${UMAMI}.track("x");\n`,
      }),
    );
    expect(res.status, res.stderr).toBe(0);
  });

  it.each([
    ["src/components/charts/rate-chart-controller.ts", `${UMAMI}.track("chart_view");\n`],
    ["src/lib/x.ts", `export const u = window.${UMAMI};\n`],
    ["src/lib/y.ts", `globalThis.${UMAMI}?.track("x");\n`],
    ["src/lib/z.ts", `window["${UMAMI}"].track("x");\n`],
    ["src/components/Thing.astro", `<p>x</p>\n<script>\n  window.${UMAMI}?.track("language_switch");\n</script>\n`],
    ["scripts/s.ts", `${UMAMI} . track("x");\n`],
  ])("fails a call in %s, naming file:line", (path, body) => {
    const res = runLint(fixture({ [path]: body }));
    expect(res.status).toBe(1);
    expect(res.stderr).toMatch(new RegExp(`${path.replace(/[.]/g, "\\.")}:\\d+: .*outside src/lib/track\\.ts`));
  });

  it("the real repository passes", () => {
    const res = spawnSync(process.execPath, [lint], { encoding: "utf8", cwd: root });
    expect(res.stderr).not.toContain("outside src/lib/track.ts");
  });
});
