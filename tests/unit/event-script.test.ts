import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// scripts/check-events.ts end to end (Story 2.4) on the synthetic fixtures in tests/fixtures/events.
const root = fileURLToPath(new URL("../..", import.meta.url));
const fixtures = join(root, "tests", "fixtures", "events");
/** The pinned build clock: "today" in Istanbul is 2026-12-01 (correction dates are checked against it). */
const BUILD_NOW = "2026-12-01T12:00:00+03:00";
const run = (events: string, data: string) =>
  spawnSync(process.execPath, [join(root, "scripts", "check-events.ts")], {
    cwd: root,
    env: { ...process.env, EVENTS_DIR: join(fixtures, events), LL_DATA_DIR: join(fixtures, data), LL_BUILD_NOW: BUILD_NOW },
    encoding: "utf8",
  });

/** For each invalid fixture: what follows its id in the expected error (file and rule). */
const EXPECTED: Record<string, string> = {
  "Foo_Bar": ': Event id "Foo_Bar" is not kebab-case',
  "bad-citation": '/en.md: citation (#src-nope): "nope" is not a listed source id',
  "bad-extra-key": '/meta.yaml: (root): Unrecognized key: "excerpt"',
  "bad-lang": "/de.md: unexpected file",
  "bad-pair": "/meta.yaml: pairs.0: Expected CODE/TRY",
  "corr-bad-date": "/meta.yaml: corrections.0.date: Expected a calendar date as YYYY-MM-DD",
  "corr-future": '/en.md: correction "fix-later": date 2999-01-01 is in the future (today is 2026-12-01)',
  "corr-note-lint": '/en.md: correction "fix-typo": editorial lint: exclamation mark: "!"',
  "corr-missing-note": '/en.md: correction "fix-typo": missing note in this published language file',
  "corr-unknown-note": '/en.md: correction "fix-other": unknown correction id (not in meta.yaml)',
  "bad-scope-pairs": '/meta.yaml: pairs: scope "pairs" needs a non-empty pairs list',
  "empty-body": "/en.md: empty body",
  "lint-blockquote": "/en.md: body: editorial lint: quote (Markdown blockquote of 2 or more lines)",
  "lint-exclamation": '/en.md: body: editorial lint: exclamation mark: "!"',
  "lint-html-image": "/en.md: body: editorial lint: image (HTML <img)",
  "lint-hype-en": '/en.md: body: editorial lint: hype word: "soar"',
  "lint-hype-tr": '/tr.md: body: editorial lint: hype word: "çöktü"',
  "lint-md-image": "/en.md: body: editorial lint: image (Markdown ![)",
  "lint-prediction-en": '/en.md: title: editorial lint: prediction: "will rise"',
  "lint-prediction-tr": '/tr.md: body: editorial lint: prediction: "yükselecek"',
  "no-meta": "/meta.yaml: missing",
  "no-text": ": has no {lang}.md text",
  "rd-holiday": "/meta.yaml: rateDate 2026-10-29 is not a TCMB publishing day (a TCMB holiday)",
  "rd-not-first": "/meta.yaml: rateDate 2026-11-30 is not the first TCMB publishing day on or after 2026-11-27 (expected 2026-11-27)",
  "rd-usd-missing": "/meta.yaml: rateDate 2019-03-10 has no TCMB_EVDS USD Rate",
  "rd-usd-not-first": "/meta.yaml: rateDate 2019-03-11 is not the first TCMB publishing day on or after 2019-03-08 (expected 2019-03-08)",
  "rd-weekend": "/meta.yaml: rateDate 2026-11-28 is not a TCMB publishing day (a weekend day)",
  "src-news-first": '/meta.yaml: sources: the first source must be official (it is "news", kind news)',
  "src-no-news": "/meta.yaml: sources: needs at least one news source",
  "src-no-official": "/meta.yaml: sources: needs at least one official source",
  // Story 6.8: the street-rate lint (EN and TR, a figure in a sentence over two lines).
  "street-figure-en": '/en.md:9: street-rate figure for a restricted currency: "The Iranian rial\'s black-market rate was 1 million per dollar in 2025."',
  "street-figure-title": '/en.md:2: street-rate figure for a restricted currency: "The Syrian lira\'s unofficial exchange rate passed 15,000"',
  "street-figure-tr": '/tr.md:7: street-rate figure for a restricted currency: "Suriye lirasının sokak kuru 15.000 oldu."',
};

describe("check-events", () => {
  it("passes the valid tree with no warnings", () => {
    const res = run("valid", "data");
    expect(res.status, res.stderr).toBe(0);
    expect(res.stderr).not.toMatch(/not verified/);
  });

  it("fails the invalid tree, naming every Event id", () => {
    const res = run("invalid", "data");
    expect(res.status).toBe(1);
    for (const id of readdirSync(join(fixtures, "invalid"))) expect(res.stderr).toContain(`${id}`);
    for (const [id, rule] of Object.entries(EXPECTED)) expect(res.stderr).toContain(`${id}${rule}`);
    expect(Object.keys(EXPECTED).sort()).toEqual(readdirSync(join(fixtures, "invalid")).sort());
  });

  it("still reports Event errors when a data file is invalid (only the rateDate check is skipped)", () => {
    const data = mkdtempSync(join(tmpdir(), "check-events-data-"));
    try {
      mkdirSync(join(data, "calendar"));
      writeFileSync(join(data, "calendar", "tcmb.json"), "not json");
      const res = spawnSync(process.execPath, [join(root, "scripts", "check-events.ts")], {
        cwd: root,
        env: { ...process.env, EVENTS_DIR: join(fixtures, "invalid"), LL_DATA_DIR: data },
        encoding: "utf8",
      });
      expect(res.status).toBe(1);
      expect(res.stderr).toMatch(/tcmb\.json: not valid JSON/);
      expect(res.stderr).toContain(`lint-hype-en${EXPECTED["lint-hype-en"]}`);
      expect(res.stderr).not.toMatch(/rd-holiday/);
    } finally {
      rmSync(data, { recursive: true, force: true });
    }
  });

  it("skips the rateDate check with a warning when USD.json is absent", () => {
    const res = run("valid", "data-no-usd");
    expect(res.status, res.stderr).toBe(0);
    expect(res.stderr).toContain(
      `check-events: 2019-03-usd-covered: rateDate not verified — ${join(fixtures, "data-no-usd", "rates", "USD.json")} absent (no EVDS history yet)`,
    );
  });

  it("passes a missing events directory", () => {
    const res = run("does-not-exist", "data");
    expect(res.status, res.stderr).toBe(0);
  });
});

describe("check-events: quoted headline of a declared source (Story 8.9, exemption ii)", () => {
  const meta = `type: other
scope: lira-wide
date: "2026-11-27"
rateDate: "2026-11-27"
causeUnclear: false
sources:
  - {id: off, kind: official, title: "Synthetic official source", url: "https://example.org/official", accessed: "2026-12-01"}
  - {id: news, kind: news, title: "The lira will rise, says a synthetic analyst", outlet: "Example News", url: "https://example.org/news", accessed: "2026-12-01"}
corrections: []
`;
  const check = (body: string) => {
    const dir = mkdtempSync(join(tmpdir(), "check-events-quote-"));
    try {
      mkdirSync(join(dir, "2026-11-quoted"));
      writeFileSync(join(dir, "2026-11-quoted", "meta.yaml"), meta);
      writeFileSync(join(dir, "2026-11-quoted", "en.md"), `---\ntitle: "Synthetic event"\nfactChecked: false\nlanguageReviewed: false\n---\n\nAs the press put it, ${body} ([official](#src-off)).\n`);
      return spawnSync(process.execPath, [join(root, "scripts", "check-events.ts")], {
        cwd: root,
        env: { ...process.env, EVENTS_DIR: dir, LL_DATA_DIR: join(fixtures, "data") },
        encoding: "utf8",
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it('passes a quoted declared-source headline holding "will rise"', () => {
    const res = check('["The lira will rise"](https://example.org/news)');
    expect(res.status, res.stderr).toBe(0);
  });

  it("fails the same headline unquoted", () => {
    const res = check("[The lira will rise](https://example.org/news)");
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('2026-11-quoted/en.md: body: editorial lint: prediction: "will rise"');
  });
});
