import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// scripts/check-learn.ts end to end (Story 6.1) on the synthetic fixtures in tests/fixtures/learn
// (invalid cases) and tests/fixtures/site-learn/learn (the e2e fixture tree, all valid).
const root = fileURLToPath(new URL("../..", import.meta.url));
const invalid = join(root, "tests", "fixtures", "learn", "invalid");
const valid = join(root, "tests", "fixtures", "site-learn", "learn");
/** The pinned build clock: "today" in Istanbul is 2026-12-01 (correction dates are checked against it). */
const BUILD_NOW = "2026-12-01T12:00:00+03:00";
/** The fixture build's data directory: it has series/cpi-yoy.json and series/policy-rate.json (Story 6.6). */
const SITE_DATA = join(root, "tests", "fixtures", "site-data");
const run = (dir: string, dataDir = SITE_DATA) =>
  spawnSync(process.execPath, [join(root, "scripts", "check-learn.ts")], {
    cwd: root,
    env: { ...process.env, LEARN_DIR: dir, LL_BUILD_NOW: BUILD_NOW, LL_DATA_DIR: dataDir },
    encoding: "utf8",
  });

/** For each invalid fixture: what follows its id in the expected error (file and rule). */
const EXPECTED: Record<string, string> = {
  "Foo_Bar": ': Article id "Foo_Bar" is not kebab-case',
  "bad-chart": "/meta.yaml: charts.0.series: Invalid option",
  "bad-citation": '/en.md: citation (#src-nope): "nope" is not a listed source id',
  "bad-extra-key": '/meta.yaml: (root): Unrecognized key: "excerpt"',
  "bad-field": "/en.md: frontmatter factChecked: Invalid input: expected boolean",
  "bad-lang": "/de.md: unexpected file",
  "bad-order": "/meta.yaml: order: Too small",
  "body-h1": '/en.md: line 9: h1 heading "# A second title"',
  "corr-future": '/en.md: correction "fix-later": date 2999-01-01 is in the future (today is 2026-12-01)',
  "corr-missing-note": '/en.md: correction "fix-typo": missing note in this published language file',
  "corr-unknown-note": '/en.md: correction "fix-other": unknown correction id (not in meta.yaml)',
  "dup-source": '/meta.yaml: sources.2.id: Duplicate source id "fixture-data"',
  "empty-body": "/en.md: empty body",
  "mdx-file": "/en.mdx: unexpected file",
  "missing-description": "/en.md: frontmatter description: Invalid input",
  "no-meta": "/meta.yaml: missing",
  "no-text": ": has no {lang}.md text",
  "raw-link-autolink": '/en.md: raw external link "https://example.org/auto"',
  "raw-link-bare": '/en.md: raw external link "http://example.org/bare"',
  "raw-link-markdown": '/en.md: raw external link "https://example.org/bank"',
  "raw-link-mailto": '/en.md: raw external link "mailto:someone@example.org"',
  "order-dup-a": ", order-dup-b: meta.yaml: order 900 is used by more than one Article (order-dup-a and order-dup-b)",
  "order-dup-b": ": meta.yaml: order 900 is used by more than one Article",
  "page-link-hand-written": '/en.md: site link "/en/outlook/usd/" written by hand: use [text](#page-{key})',
  "page-link-unknown": '/en.md: page link (#page-nope): "nope" is not a known page (outlook-usd-try, sources, events-tcmb-decision, ahead)',
  "raw-link-protocol-relative": '/en.md: raw external link "//example.org/rel"',
  "raw-link-www": '/en.md: raw external link "www.example.org"',
  "unused-source": '/tr.md: source "fixture-data": listed in meta.yaml but never cited in this language',
  "zero-sources": "/meta.yaml: sources: An Article needs at least one source",
};

describe("check-learn", () => {
  it("passes the valid fixture tree", () => {
    const res = run(valid);
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain("check-learn: ok");
  });

  it("fails the invalid tree, naming every Article id, file and rule", () => {
    const res = run(invalid);
    expect(res.status).toBe(1);
    for (const [id, rule] of Object.entries(EXPECTED)) expect(res.stderr).toContain(`${id}${rule}`);
    expect(Object.keys(EXPECTED).sort()).toEqual(readdirSync(invalid).filter((f) => !f.startsWith(".")).sort());
    // The unused-source case cites both sources in en.md: only tr.md is named.
    expect(res.stderr).not.toContain("unused-source/en.md");
    // A known key in a reference definition ([m]: #page-sources) is fine.
    expect(res.stderr).not.toContain("#page-sources");
  });

  it("falls back to LL_LEARN_DIR when LEARN_DIR is unset", () => {
    const env: NodeJS.ProcessEnv = { ...process.env, LL_LEARN_DIR: invalid, LL_BUILD_NOW: BUILD_NOW };
    delete env.LEARN_DIR;
    const res = spawnSync(process.execPath, [join(root, "scripts", "check-learn.ts")], { cwd: root, env, encoding: "utf8" });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("bad-citation/en.md");
  });

  it("fails a published Article whose chart series has no data file, naming the Article, series and path (Story 6.6)", () => {
    const seriesDir = join(root, "tests", "fixtures", "learn", "series");
    const dataDir = join(root, "tests", "fixtures", "learn", "series-data");
    const res = run(seriesDir, dataDir);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("check-learn: 1 problem(s)");
    expect(res.stderr).toContain(
      `series-missing-published/meta.yaml: charts[0].series "cpi-yoy" has no data file (${join(dataDir, "series", "cpi-yoy.json")})`,
    );
    // Unpublished: not checked. Present file: ok.
    expect(res.stderr).not.toContain("series-missing-unpublished");
    expect(res.stderr).not.toContain("series-present");
  });

  it("falls back to the data directory data/ when LL_DATA_DIR is unset (Story 6.6)", () => {
    const env: NodeJS.ProcessEnv = { ...process.env, LEARN_DIR: join(root, "tests", "fixtures", "learn", "series"), LL_BUILD_NOW: BUILD_NOW };
    delete env.LL_DATA_DIR;
    // Run from an empty directory, so a real data/series/ file in the repo never changes the outcome.
    const cwd = mkdtempSync(join(tmpdir(), "check-learn-"));
    try {
      const res = spawnSync(process.execPath, [join(root, "scripts", "check-learn.ts")], { cwd, env, encoding: "utf8" });
      expect(res.status).toBe(1);
      expect(res.stderr).toContain(`charts[0].series "cpi-yoy" has no data file (${join("data", "series", "cpi-yoy.json")})`);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("passes a missing directory and the real src/content/learn", () => {
    expect(run(join(root, "does-not-exist")).status).toBe(0);
    const res = run(join(root, "src", "content", "learn"));
    expect(res.status, res.stderr).toBe(0);
  });
});
