import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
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
/** The fixture build's Events directory: the fixture copy of lira-in-2018-and-2021 links to these (Story 6.7). */
const SITE_EVENTS = join(root, "tests", "fixtures", "site-events", "events");
const run = (dir: string, dataDir = SITE_DATA, eventsDir = SITE_EVENTS) =>
  spawnSync(process.execPath, [join(root, "scripts", "check-learn.ts")], {
    cwd: root,
    env: { ...process.env, LEARN_DIR: dir, LL_BUILD_NOW: BUILD_NOW, LL_DATA_DIR: dataDir, EVENTS_DIR: eventsDir },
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
  "page-link-unknown": '/en.md: page link (#page-nope): "nope" is not a known page (outlook-usd-try, sources, events-tcmb-decision, ahead, currency-usd, event-{id})',
  "raw-link-protocol-relative": '/en.md: raw external link "//example.org/rel"',
  "raw-link-www": '/en.md: raw external link "www.example.org"',
  "unused-source": '/tr.md: source "fixture-data": listed in meta.yaml but never cited in this language',
  "zero-sources": "/meta.yaml: sources: An Article needs at least one source",
  // Story 6.8: the legal gate's id rule, the street-rate lint and the streetPremiums schema.
  "official-vs-street-rates": '/meta.yaml: Article "official-vs-street-rates" must set requiresLegal: true',
  "street-figure": '/en.md:11: street-rate figure for a restricted currency: "The Syrian pound\'s street rate was 15,000."',
  "street-figure-title": '/en.md:3: street-rate figure for a restricted currency: "Suriye lirasının sokak kuru 2025\'te"',
  "premium-syp": "/meta.yaml: streetPremiums.0.currency: SYP: Lira Lens never shows a street figure for this currency",
  "premium-not-news": '/meta.yaml: streetPremiums.0.sourceId: street premium EGP 2026-11-01: source "fixture-official" has kind "official"; a street premium needs a news source',
  "premium-stale": '/meta.yaml: streetPremiums.0.checkedOn: street premium EGP 2026-11-01: checkedOn 2026-11-02 is older than source "fixture-news" accessed 2026-11-03',
  "premium-no-checked-on": '/meta.yaml: streetPremiums.0.checkedOn: Expected a quoted calendar date as "YYYY-MM-DD"',
  "street-figure-description": '/en.md:4: street-rate figure for a restricted currency: "The Iranian rial\'s open-market rate was 42 in a synthetic report."',
  "street-source-title": '/meta.yaml:12: street-rate figure for a restricted currency: "The Syrian pound street rate hit 15,000"',
  "street-correction-note": '/en.md:7: street-rate figure for a restricted currency: "Corrected the Syrian pound\'s street rate to 15,000."',
  // Story 7.11: the per-file legal flag (D3) and the editorial lint (D4).
  "legal-own-flag-missing": "/ar.md: its item requires a legal review of this translation",
  "lint-body": '/en.md: body: editorial lint: prediction: "will rise"',
  "lint-title-ar": '/ar.md: title: editorial lint: hype word: "انهيار"',
  "lint-description-ru": '/ru.md: description: editorial lint: exclamation mark: "!"',
  "lint-correction-note": '/en.md: correction "fix-a": editorial lint: hype word: "crash"',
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
    // Story 6.8: a sentence naming the Syrian pound with no figure passes; only the figure sentence is named.
    expect(res.stderr).not.toContain("Lira Lens shows no street rate");
    expect(res.stderr.match(/street-rate figure/g)).toHaveLength(5);
    // Story 7.11 (D3): only the ar.md lacking its own flag is named, not the ru.md declaring it or en.md.
    expect(res.stderr).not.toContain("legal-own-flag-missing/ru.md");
    expect(res.stderr).not.toContain("legal-own-flag-missing/en.md");
    expect(res.stderr).toContain("legal-own-flag-missing/ar.md: its item requires a legal review of this translation (meta.yaml requiresLegal or translationsRequireLegal: true), so this ar file must declare requiresLegal: true");
    // D4: the editorial lint names only the broken fixtures (every other invalid fixture's text is clean).
    expect(res.stderr.match(/editorial lint/g)).toHaveLength(4);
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

  it("passes a missing directory and the real src/content/learn (with the real Events)", () => {
    expect(run(join(root, "does-not-exist")).status).toBe(0);
    const res = run(join(root, "src", "content", "learn"), SITE_DATA, join(root, "src", "content", "events"));
    expect(res.status, res.stderr).toBe(0);
  });

  // Story 6.7: Event Summary links `#page-event-{id}`.
  describe("linked Events", () => {
    const linkedDir = join(root, "tests", "fixtures", "learn", "linked-events");
    const linkedEvents = join(root, "tests", "fixtures", "learn", "linked-events-events");

    it("fails an unknown Event (also in a draft) and a published Article linking an unpublished Event; passes fallback and drafts", () => {
      const res = run(linkedDir, SITE_DATA, linkedEvents);
      expect(res.status).toBe(1);
      expect(res.stderr).toContain(
        `event-unknown/en.md: page link (#page-event-nope): Event "nope" does not exist (${join(linkedEvents, "nope")})`,
      );
      for (const lang of ["en", "tr"]) {
        expect(res.stderr).toContain(
          `event-unpublished-published/en.md: page link (#page-event-fixture-unreviewed): Event "fixture-unreviewed" is not published in ${lang} or its fallback`,
        );
      }
      // Only the enabled languages (whose Learn pages are built) are checked.
      expect(res.stderr).not.toContain("not published in ar");
      expect(res.stderr).not.toContain("not published in ru");
      expect(res.stderr).toContain("check-learn: 3 problem(s)");
      // EN-published Article linking a TR-only Event (resolves for EN through the fallback): ok.
      expect(res.stderr).not.toContain("event-fallback");
      // A draft linking an unpublished (but existing) Event: ok.
      expect(res.stderr).not.toContain("event-unpublished-draft");
    });

    it("falls back to LL_EVENTS_DIR when EVENTS_DIR is unset", () => {
      const env: NodeJS.ProcessEnv = { ...process.env, LEARN_DIR: valid, LL_EVENTS_DIR: SITE_EVENTS, LL_BUILD_NOW: BUILD_NOW, LL_DATA_DIR: SITE_DATA };
      delete env.EVENTS_DIR;
      const res = spawnSync(process.execPath, [join(root, "scripts", "check-learn.ts")], { cwd: root, env, encoding: "utf8" });
      expect(res.status, res.stderr).toBe(0);
    });

    it("defaults to src/content/events, where the fixture Events do not exist", () => {
      const env: NodeJS.ProcessEnv = { ...process.env, LEARN_DIR: valid, LL_BUILD_NOW: BUILD_NOW, LL_DATA_DIR: SITE_DATA };
      delete env.EVENTS_DIR;
      delete env.LL_EVENTS_DIR;
      const res = spawnSync(process.execPath, [join(root, "scripts", "check-learn.ts")], { cwd: root, env, encoding: "utf8" });
      expect(res.status).toBe(1);
      expect(res.stderr).toContain(
        `lira-in-2018-and-2021/en.md: page link (#page-event-2025-03-fixture-other): Event "2025-03-fixture-other" does not exist (${join("src", "content", "events", "2025-03-fixture-other")})`,
      );
    });
  });
});

describe("check-learn: quoted headline of a declared source (Story 8.9, exemption ii)", () => {
  const meta = `order: 1
sources:
  - {id: off, kind: official, title: "Synthetic official source", url: "https://example.org/official", accessed: "2026-12-01"}
  - {id: news, kind: news, title: "The lira will rise, says a synthetic analyst", outlet: "Example News", url: "https://example.org/news", accessed: "2026-12-01"}
corrections: []
`;
  const check = (body: string) => {
    const dir = mkdtempSync(join(tmpdir(), "check-learn-quote-"));
    try {
      mkdirSync(join(dir, "quoted"));
      writeFileSync(join(dir, "quoted", "meta.yaml"), meta);
      writeFileSync(
        join(dir, "quoted", "en.md"),
        `---\ntitle: "Synthetic article"\ndescription: "A draft."\nfactChecked: false\nlanguageReviewed: false\n---\n\nAs the press put it, ${body} ([a](#src-off), [b](#src-news)).\n`,
      );
      return run(dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  // A raw external link is its own Learn rule (checkRawLinks); here only the editorial lint matters.
  it('does not lint a quoted declared-source headline holding "will rise"', () => {
    expect(check('["The lira will rise"](https://example.org/news)').stderr).not.toContain("editorial lint");
  });

  it("lints the same headline unquoted", () => {
    const res = check("[The lira will rise](https://example.org/news)");
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('quoted/en.md: body: editorial lint: prediction: "will rise"');
  });
});
