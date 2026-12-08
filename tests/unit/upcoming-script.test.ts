import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

// scripts/check-upcoming.ts end to end (Story 4.2) on the synthetic fixtures in tests/fixtures/upcoming.
const root = fileURLToPath(new URL("../..", import.meta.url));
const fixtures = join(root, "tests", "fixtures", "upcoming");
/** The pinned build clock: "today" in Istanbul is 2026-12-01. */
const BUILD_NOW = "2026-12-01T12:00:00+03:00";
const run = (notes: string, data = join(fixtures, "data"), extra: Record<string, string> = {}) =>
  spawnSync(process.execPath, [join(root, "scripts", "check-upcoming.ts")], {
    cwd: root,
    env: { ...process.env, LL_UPCOMING_DIR: notes, LL_DATA_DIR: data, LL_BUILD_NOW: BUILD_NOW, LL_I18N_DIR: "", ...extra },
    encoding: "utf8",
  });

/** For each invalid fixture: what follows its id in the expected error (file and rule). */
const EXPECTED: Record<string, string> = {
  "bad-citation": '/en.md: citation (#src-nope): "nope" is not a listed source id',
  "bad-lang": "/de.md: unexpected file",
  "date-in-md": "/en.md: frontmatter date: notes never carry a date: dates come only from data/calendar/events.json",
  "date-in-meta": "/meta.yaml: date: notes never carry a date: dates come only from data/calendar/events.json",
  "decimal-en": '/en.md: body: no-prediction lint: rate-level number: "34.82"',
  "decimal-tr": '/tr.md: body: no-prediction lint: rate-level number: "34,82"',
  "empty-body": "/en.md: empty body",
  "expected-en": '/en.md: body: no-prediction lint: expectation phrase: "expected to"',
  "expected-tr": '/tr.md: body: no-prediction lint: expectation phrase: "bekleniyor"',
  "forecast-en": '/en.md: body: no-prediction lint: prediction: "will weaken"',
  "forecast-tr": '/tr.md: body: no-prediction lint: prediction: "değer kaybedecek"',
  "four-sentences": "/en.md: body has 4 sentence(s); a note is 1 to 3 sentences",
  "hype-exclamation": '/en.md: body: no-prediction lint: exclamation mark: "!"',
  "no-meta": "/meta.yaml: missing",
  // Story 7.8: AR has a word list now, so a published AR note is linted like TR/EN (was "no word list for ar").
  "published-ar": '/ar.md: body: no-prediction lint: expectation phrase: "من المتوقع ان"',
  "src-duplicate-id": '/meta.yaml: sources.2.id: Duplicate source id "official-page"',
  "src-news-first": '/meta.yaml: sources: the first source must be official (it is "news-report", kind news)',
  "src-no-official": "/meta.yaml: sources: needs at least one official source",
  // Story 6.8: the street-rate lint (an ISO code in the body; a suffixed TR name in the title, on its own line).
  "street-figure-en": '/en.md:7: street-rate figure for a restricted currency: "In 2025 the IRR parallel market rate passed 1 million per dollar."',
  "street-figure-tr": '/tr.md:2: street-rate figure for a restricted currency: "Suriye lirasının karaborsa kuru 2025\'te"',
};

describe("check-upcoming", () => {
  let tmp: string | undefined;
  afterEach(() => {
    if (tmp) rmSync(tmp, { recursive: true, force: true });
    tmp = undefined;
  });

  it("passes the valid tree: drafts warn, EN-only published passes, the past entry needs no note, an orphan warns", () => {
    const res = run(join(fixtures, "valid"));
    expect(res.status, res.stderr).toBe(0);
    expect(res.stdout).toContain("check-upcoming: ok");
    expect(res.stderr).toContain("check-upcoming: cpi-release-2026-12-03: unpublished");
    expect(res.stderr).not.toContain("tcmb-decision-2026-12-10");
    expect(res.stderr).not.toContain("tcmb-decision-2026-11-19");
    expect(res.stderr).toContain("check-upcoming: tcmb-decision-2099-01-01: note has no calendar entry");
  });

  it("fails the invalid tree, naming every note id with its file and rule", () => {
    const res = run(join(fixtures, "invalid"));
    expect(res.status).toBe(1);
    for (const [id, rule] of Object.entries(EXPECTED)) expect(res.stderr).toContain(`${id}${rule}`);
    expect(res.stderr).toContain('hype-exclamation/en.md: body: no-prediction lint: hype word: "skyrocket"');
    expect(Object.keys(EXPECTED).sort()).toEqual(readdirSync(join(fixtures, "invalid")).sort());
  });

  it("fails a future calendar entry with no note folder, naming the id", () => {
    const res = run(join(fixtures, "valid"), join(fixtures, "data-extra"));
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('tcmb-decision-2027-01-21: calendar entry on 2027-01-21 has no "why it matters" note');
  });

  it("fails an entry dated exactly today with no note (today is still upcoming)", () => {
    const res = run(join(fixtures, "valid"), join(fixtures, "data-extra"), { LL_BUILD_NOW: "2027-01-21T09:00:00+03:00" });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('tcmb-decision-2027-01-21: calendar entry on 2027-01-21 has no "why it matters" note');
  });

  it("passes once the date has passed (no note needed for a past entry)", () => {
    const res = run(join(fixtures, "valid"), join(fixtures, "data-extra"), { LL_BUILD_NOW: "2027-01-22T09:00:00+03:00" });
    expect(res.status, res.stderr).toBe(0);
  });

  it("fails a future entry whose only note files are AR/RU (TR or EN is needed)", () => {
    tmp = mkdtempSync(join(tmpdir(), "check-upcoming-"));
    cpSync(join(fixtures, "valid"), tmp, { recursive: true });
    rmSync(join(tmp, "cpi-release-2026-12-03", "en.md"));
    rmSync(join(tmp, "cpi-release-2026-12-03", "tr.md"));
    writeFileSync(join(tmp, "cpi-release-2026-12-03", "ar.md"), '---\ntitle: "x"\nfactChecked: false\nlanguageReviewed: false\n---\n\nنص.\n');
    const res = run(tmp);
    expect(res.status).toBe(1);
    expect(res.stderr).toContain("cpi-release-2026-12-03: calendar entry on 2026-12-03 has no");
  });

  it("fails when data/calendar/events.json is missing", () => {
    const res = run(join(fixtures, "valid"), join(fixtures, "does-not-exist"));
    expect(res.status).toBe(1);
    expect(res.stderr).toMatch(/calendar\/events\.json: missing/);
  });

  it("lints Calendar.* and Ahead.* strings in each locale JSON", () => {
    const res = run(join(fixtures, "valid"), join(fixtures, "data"), { LL_I18N_DIR: join(fixtures, "i18n-bad") });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('en.json: Ahead.hint: no-prediction lint: exclamation mark: "!"');
    expect(res.stderr).toContain('en.json: Ahead.hint: no-prediction lint: prediction: "will weaken"');
    expect(res.stderr).toContain('tr.json: Ahead.hint: no-prediction lint: rate-level number: "34,82"');
    expect(res.stderr).toContain('en.json: Home.comingUpHint: no-prediction lint: expectation phrase: "expected to"');
    expect(res.stderr).not.toContain("Other.key");
    expect(res.stderr).not.toContain("Calendar.sourceTcmb");
  });

  it("passes the real repository with the six notes published (fact-check of 2026-12-08)", () => {
    const res = spawnSync(process.execPath, [join(root, "scripts", "check-upcoming.ts")], {
      cwd: tmpdir(),
      env: { ...process.env, LL_UPCOMING_DIR: "", LL_DATA_DIR: "", LL_I18N_DIR: "", LL_BUILD_NOW: BUILD_NOW },
      encoding: "utf8",
    });
    expect(res.status, res.stderr).toBe(0);
    expect(res.stderr).not.toContain(": unpublished");
    expect(res.stderr).not.toContain("no calendar entry");
  });
});
