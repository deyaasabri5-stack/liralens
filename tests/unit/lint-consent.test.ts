import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

// scripts/lint.mjs rule 11 (Story 8.4, D3): only src/lib/consent/ may use `llAdNetwork` or
// any `scriptUrl` identifier (the consent gate is the only code that creates an ad script);
// scripts/check-monetization.ts may use `scriptUrl` only.
const root = fileURLToPath(new URL("../..", import.meta.url));
const lint = join(root, "scripts", "lint.mjs");
let dirs: string[] = [];

function fixture(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "lint-consent-"));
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

const NET = "llAdNetwork";
const URL_KEY = "adNetwork.scriptUrl";

describe("lint: ad and consent scripts only through src/lib/consent/", () => {
  it("passes uses inside src/lib/consent/, in comments, in scripts/check-monetization.ts and in tests", () => {
    const res = runLint(
      fixture({
        "src/lib/consent/gate.ts": `window.${NET}?.fill(b, n);\nconst u = siteConfig.${URL_KEY};\n`,
        "src/lib/consent/sub/x.ts": `export const k = "${NET}";\n`,
        "src/lib/other.ts": `// window.${NET} is not allowed here\nexport const n = 1;\n`,
        "scripts/check-monetization.ts": `const u = config.${URL_KEY};\n`,
        "tests/e2e/a.spec.ts": `window.${NET} = {};\n`,
      }),
    );
    expect(res.status, res.stderr).toBe(0);
  });

  it.each([
    ["src/components/AdSlot.astro", `<div>x</div>\n<script>\n  window.${NET}.fill(document.body, "x");\n</script>\n`],
    ["src/lib/x.ts", `const s = document.createElement("script");\ns.src = siteConfig.${URL_KEY};\n`],
    ["src/lib/y.ts", `const s = siteConfig.adNetwork?.scriptUrl;\n`],
    ["src/lib/z.ts", `const s = siteConfig.adNetwork["scriptUrl"];\n`],
    ["src/lib/consentish.ts", `export const g = globalThis.${NET};\n`],
    ["scripts/other.ts", `const u = config.${URL_KEY};\n`],
    ["src/lib/destructure.ts", `const { scriptUrl } = siteConfig.adNetwork;\n`],
    ["src/lib/renamed.ts", `const { scriptUrl: u } = siteConfig.adNetwork;\n`],
    ["scripts/check-monetization.ts", `const n = window.${NET};\n`],
  ])("fails a use in %s, naming file:line", (path, body) => {
    const res = runLint(fixture({ [path]: body }));
    expect(res.status).toBe(1);
    expect(res.stderr).toMatch(new RegExp(`${path.replace(/[.]/g, "\\.")}:\\d+: .*outside src/lib/consent/`));
  });

  it("the real repository passes", () => {
    const res = spawnSync(process.execPath, [lint], { encoding: "utf8", cwd: root });
    expect(res.stderr).not.toContain("outside src/lib/consent/");
  });
});
