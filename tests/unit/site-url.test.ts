import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { siteConfig } from "../../site.config";
import { launchErrors, siteUrlProblems } from "../../scripts/check-launch.ts";
import {
  hardCodedDomainHits,
  isDomainScanAllowed,
  isDomainScanSkipped,
  isPlaceholderHost,
  siteUrlShapeProblems,
} from "../../scripts/site-url.mjs";

// Story 8.1: one public origin, `siteConfig.siteUrl`; a placeholder blocks the launch, and no other
// file hard-codes the host or a workers.dev address.

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
// Built by concatenation so this test file does not itself trip the hard-coded-domain lint.
const WD = "workers" + ".dev";
/** A real-looking origin that is not a placeholder (no real domain is named in the repository). */
const REAL_ORIGIN = "https://launch-ready.com.tr";
/** The placeholder host, split so this file does not name it. */
const HOST = "lira-lens" + ".example";
const PLACEHOLDER = `https://${HOST}`;

describe("siteUrlProblems() (check:launch)", () => {
  it.each([
    PLACEHOLDER,
    "https://site.invalid",
    "https://site.test",
    "https://site.localhost",
    "https://example.com",
    "https://www.example.net",
    "https://example.org",
    `https://lira-lens.acct.${WD}`,
    `https://pr-7-lira-lens.acct.${WD}`,
    "https://placeholder-domain.com.tr",
    "https://127.0.0.1",
    "https://[::1]",
  ])("%s is a placeholder", (url) => {
    expect(siteUrlProblems(url)).toEqual([expect.stringContaining("siteUrl is a placeholder")]);
  });

  it("a real origin has no problem", () => {
    expect(siteUrlProblems(REAL_ORIGIN)).toEqual([]);
    expect(siteUrlProblems("https://www.launch-ready.com")).toEqual([]);
    expect(isPlaceholderHost("examples.com")).toBe(false);
    expect(isPlaceholderHost("myexample.com")).toBe(false);
    expect(isPlaceholderHost(HOST.toUpperCase())).toBe(true);
  });

  it.each([
    ["http://launch-ready.com.tr", "must use https:"],
    ["https://launch-ready.com.tr/", "no trailing slash"],
    ["https://launch-ready.com.tr/tr", "no path"],
    ["https://launch-ready.com.tr?x=1", "must not have a query"],
    ["https://launch-ready.com.tr#top", "must not have a fragment"],
    ["https://user@launch-ready.com.tr", "must not hold credentials"],
    ["launch-ready.com.tr", "is not a valid URL"],
    ["", "non-empty string"],
    ["https://launch-ready.com.tr:8443", "must not name a port"],
    ["https://launch-ready.com.tr.", "must not end the host with a dot"],
    ["https://Launch-Ready.com.tr", "lowercase host"],
  ])("%s has a clear shape problem (%s)", (url, message) => {
    const problems = siteUrlProblems(url);
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.join("\n")).toContain(message);
    expect(siteUrlShapeProblems(url).join("\n")).toContain(message);
  });

  it("launchErrors() lists the siteUrl problem first, and only while it is a placeholder", () => {
    expect(launchErrors({ siteUrl: PLACEHOLDER })[0]).toContain("siteUrl is a placeholder");
    expect(launchErrors({ siteUrl: REAL_ORIGIN }).some((e) => e.includes("siteUrl"))).toBe(false);
  });

  it("the repository's siteUrl is a valid origin, and (until the domain is live) a placeholder that blocks check:launch", () => {
    expect(siteUrlShapeProblems(siteConfig.siteUrl)).toEqual([]);
    const placeholder = isPlaceholderHost(new URL(siteConfig.siteUrl).hostname);
    const run = spawnSync(process.execPath, [join(ROOT, "scripts", "check-launch.ts")], { cwd: tmpdir(), encoding: "utf8" });
    if (placeholder) {
      expect(run.status).toBe(1);
      expect(run.stderr).toContain("siteUrl is a placeholder");
    } else {
      // The config problem only: the checklist's own open "Set `siteUrl`" item may still be listed.
      expect(run.stderr).not.toContain("site.config.ts siteUrl");
    }
  });
});

describe("hard-coded domain scan", () => {
  it("flags the site host and any workers.dev host, with the position", () => {
    const text = `const a = "https://${HOST}/en/";\nconst b = "https://pr-7-lira-lens.acct.${WD}/";\n`;
    const hits = hardCodedDomainHits(text, HOST);
    expect(hits.map(([, m]) => m)).toEqual([
      expect.stringContaining(`hard-coded site host "${HOST}"`),
      expect.stringContaining(`hard-coded workers.dev address "pr-7-lira-lens.acct.${WD}"`),
    ]);
    expect(text.slice(hits[0]![0]).startsWith(HOST)).toBe(true);
    expect(hardCodedDomainHits(`x ${HOST.toUpperCase()} y`, HOST)).toHaveLength(1);
    // A regex-escaped host in a test (`/href="https:\/\/host\.tld\//`) is caught too.
    const escaped = (h: string) => h.replace(/\./g, "\\.");
    expect(hardCodedDomainHits(`/href="https:\\/\\/${escaped(HOST)}\\/en\\/"/`, HOST)).toHaveLength(1);
    expect(hardCodedDomainHits(`/https:\\/\\/${escaped(`lira-lens.acct.${WD}`)}\\//`, HOST)).toHaveLength(1);
  });

  it("flags a subdomain of the host; leaves other hosts, longer names and bare mentions of workers.dev alone", () => {
    expect(hardCodedDomainHits(`https://site.test/en/ ${HOST}x not-${HOST} ${HOST}2 the ${WD} subdomain, *.${WD}, <subdomain>.${WD}`, HOST)).toEqual([]);
    expect(hardCodedDomainHits(`www.${HOST}`, HOST)).toEqual([[4, expect.stringContaining("hard-coded site host")]]);
    expect(hardCodedDomainHits("plain text", "")).toEqual([]);
    // A longer, different domain is not the site host: `x.com` does not hit `x.com.tr` (plain or escaped).
    expect(hardCodedDomainHits(String.raw`https://x.com.tr/ x\.com\.tr`, "x.com")).toEqual([]);
    expect(hardCodedDomainHits("see https://x.com. or x.com/en/", "x.com")).toHaveLength(2);
  });

  it("allows site.config.ts, the _headers generator and documentation; skips build output, lockfiles and binaries", () => {
    for (const f of ["site.config.ts", "src/lib/headers.ts", "wrangler.jsonc", "docs/launch/checklist.md", "README.md", "pipeline/README.md"]) {
      expect(isDomainScanAllowed(f), f).toBe(true);
    }
    // Story 8.4: public/_headers is gone (generated from src/lib/headers.ts), so it is no longer allowed.
    for (const f of ["public/_headers", "src/lib/seo.ts", "tests/unit/seo.test.ts", ".github/workflows/ci.yml", "public/robots.txt", "src/content/learn/x/en.md"]) {
      expect(isDomainScanAllowed(f), f).toBe(false);
    }
    for (const f of ["node_modules/x/index.js", "dist/index.html", "dist-fixtures/en/index.html", "package-lock.json", "public/fonts/a.woff2", "public/x.png"]) {
      expect(isDomainScanSkipped(f), f).toBe(true);
    }
    expect(isDomainScanSkipped("src/lib/seo.ts")).toBe(false);
    // Only build folders named dist or dist-<name> are skipped, not files or folders that merely start with "dist".
    for (const f of ["src/lib/distance.ts", "distance.ts", "src/distill/x.ts"]) expect(isDomainScanSkipped(f), f).toBe(false);
  });
});

describe("lint: one site origin (Story 8.1)", () => {
  const lint = join(ROOT, "scripts", "lint.mjs");
  let dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
    dirs = [];
  });

  /** A minimal lint fixture tree with its own site.config.ts, plus `files`. */
  function fixture(siteUrl: string, files: Record<string, string>): string {
    const dir = mkdtempSync(join(tmpdir(), "lint-site-url-"));
    dirs.push(dir);
    cpSync(join(ROOT, ".nvmrc"), join(dir, ".nvmrc"));
    const { engines } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
    writeFileSync(join(dir, "package.json"), JSON.stringify({ engines }));
    writeFileSync(join(dir, "site.config.ts"), `export const siteConfig = { siteUrl: ${JSON.stringify(siteUrl)} };\n`);
    for (const [path, body] of Object.entries(files)) {
      mkdirSync(join(dir, path, ".."), { recursive: true });
      writeFileSync(join(dir, path), body);
    }
    return dir;
  }
  const run = (dir: string) => spawnSync(process.execPath, [lint], { env: { ...process.env, LINT_ROOT: dir }, encoding: "utf8" });

  it("passes when only site.config.ts, src/lib/headers.ts and docs name the host", () => {
    const res = run(
      fixture(PLACEHOLDER, {
        "src/lib/ok.ts": "export const origin = siteConfig.siteUrl;\n",
        "src/lib/headers.ts": `export const rule = "https://:a.:b.${WD}/*";\n`,
        "docs/launch/checklist.md": `Check https://pr-7-lira-lens.acct.${WD}/ and ${PLACEHOLDER}/.\n`,
      }),
    );
    expect(res.status, res.stderr).toBe(0);
  });

  it("fails naming file:line for the host or a workers.dev address elsewhere", () => {
    const res = run(
      fixture(PLACEHOLDER, {
        "src/lib/bad.ts": `\nexport const a = "${PLACEHOLDER}/en/";\n`,
        "tests/unit/bad.test.ts": `const b = "https://lira-lens.acct.${WD}";\n`,
      }),
    );
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("src/lib/bad.ts:2: hard-coded site host");
    expect(res.stderr).toContain("tests/unit/bad.test.ts:1: hard-coded workers.dev address");
  });

  it("fails when site.config.ts has no siteConfig export, instead of skipping the checks", () => {
    const dir = fixture(PLACEHOLDER, {});
    writeFileSync(join(dir, "site.config.ts"), "export const other = 1;\n");
    const res = run(dir);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("site.config.ts: has no `siteConfig` export");
  });

  it("in a git work tree, scans committed and untracked files but not ignored ones", () => {
    const dir = fixture(PLACEHOLDER, {
      "src/committed.ts": `\nexport const a = "${PLACEHOLDER}";\n`,
      ".gitignore": "ignored.ts\n",
    });
    const git = (...args: string[]) => {
      const r = spawnSync("git", args, { cwd: dir, encoding: "utf8" });
      expect(r.status, r.stderr).toBe(0);
    };
    git("init", "-q");
    git("add", "-A");
    git("-c", "user.name=t", "-c", "user.email=t@site.test", "commit", "-q", "-m", "fixture");
    writeFileSync(join(dir, "src", "untracked.ts"), `export const b = "${PLACEHOLDER}";\n`);
    writeFileSync(join(dir, "ignored.ts"), `export const c = "${PLACEHOLDER}";\n`);
    const res = run(dir);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("src/committed.ts:2: hard-coded site host");
    expect(res.stderr).toContain("src/untracked.ts:1: hard-coded site host");
    expect(res.stderr).not.toContain("ignored.ts");
  });

  it("fails on a badly shaped siteUrl with a clear message", () => {
    const res = run(fixture(`http://${HOST}/`, {}));
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("site.config.ts: siteUrl");
    expect(res.stderr).toContain("must use https:");
    expect(res.stderr).toContain("no trailing slash");
  });
});
