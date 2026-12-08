import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_CONTENT_DIRS, dirsFromEnv, readContent } from "../../scripts/check-content.ts";

// Story 8.9 (D2): scripts/check-content.ts end to end, on the real content and the fixture content.

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CLI = join(ROOT, "scripts", "check-content.ts");
/** The fixture build's directories (playwright.config.ts FIXTURE_ENV). */
const FIXTURE_ENV = {
  LL_EVENTS_DIR: join(ROOT, "tests/fixtures/site-events/events"),
  LL_PAGES_DIR: join(ROOT, "tests/fixtures/site-pages"),
  LL_UPCOMING_DIR: join(ROOT, "tests/fixtures/site-upcoming/upcoming"),
  LL_FIXED_DIR: join(ROOT, "tests/fixtures/site-fixed"),
  LL_LEARN_DIR: join(ROOT, "tests/fixtures/site-learn/learn"),
};
/** Environment without any content directory override inherited from the caller. */
const CLEAN = Object.fromEntries(
  Object.entries(process.env).filter(([k]) => !["EVENTS_DIR", "LEARN_DIR", "LL_EVENTS_DIR", "LL_PAGES_DIR", "LL_UPCOMING_DIR", "LL_FIXED_DIR", "LL_LEARN_DIR", "LL_I18N_DIR"].includes(k)),
);
const run = (env: Record<string, string> = {}) => spawnSync(process.execPath, [CLI], { cwd: tmpdir(), encoding: "utf8", env: { ...CLEAN, ...env } });

describe("scripts/check-content.ts (Story 8.9)", () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it("passes on the real content from any cwd and prints the summary (shape only: counts change as content is published)", () => {
    const r = run();
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    for (const c of ["events", "upcoming", "learn", "fixed", "pages"]) {
      expect(r.stdout).toMatch(new RegExp(`^  ${c}: \\d+ published item\\(s\\); files by language: tr \\d+, en \\d+, ar \\d+, ru \\d+$`, "m"));
    }
    expect(r.stdout).toMatch(/^  Event Markers published: \d+( \(\d{4}–\d{4}\))?$/m);
    expect(r.stdout).toContain("check-content: ok");
  });

  it("reads the real Events and every UI locale file, with no read problem", () => {
    const content = readContent(dirsFromEnv({}));
    expect(content.items.some((i) => i.collection === "events")).toBe(true);
    expect(content.ui.map((u) => u.lang).sort()).toEqual(["ar", "en", "ru", "tr"]);
    expect(content.problems).toEqual([]);
  });

  it("fails when a locale's UI file is missing, naming the path", () => {
    dir = mkdtempSync(join(tmpdir(), "ll-content-i18n-"));
    for (const lang of ["tr", "en", "ar"]) writeFileSync(join(dir, `${lang}.json`), readFileSync(join(ROOT, "src", "i18n", `${lang}.json`)));
    const r = run({ LL_I18N_DIR: dir });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`${join(dir, "ru.json")}: missing`);
  });

  it("passes on the fixture build's published content, overlay included", () => {
    const r = run(FIXTURE_ENV);
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/events: [1-9]\d* published item\(s\)/);
    expect(r.stdout).toMatch(/Event Markers published: [1-9]\d* \(\d{4}–\d{4}\)/);
  });

  it("reads the overlay as the site does: an overlay item replaces the src/content/fixed item of its id", () => {
    const content = readContent(dirsFromEnv(FIXTURE_ENV));
    const disclaimer = content.items.filter((i) => i.collection === "fixed" && i.id === "disclaimer");
    expect(disclaimer.map((i) => i.replaced === true).sort()).toEqual([false, true]);
    expect(DEFAULT_CONTENT_DIRS.fixed).toBe(join(ROOT, "src/content/fixed"));
  });

  it('fails a "will rise" in a Learn body, naming the file, line, language and phrase', () => {
    dir = mkdtempSync(join(tmpdir(), "ll-content-"));
    mkdirSync(join(dir, "x"));
    writeFileSync(join(dir, "x", "meta.yaml"), "order: 1\nsources:\n  - {id: tcmb, kind: official, title: TCMB, url: 'https://www.tcmb.gov.tr/', accessed: '2026-12-01'}\ncorrections: []\n");
    writeFileSync(join(dir, "x", "en.md"), "---\ntitle: T\ndescription: D\nfactChecked: false\nlanguageReviewed: false\n---\n\nThe lira will rise [(1)](#src-tcmb).\n");
    const r = run({ LL_LEARN_DIR: dir });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`${join(dir, "x", "en.md")}:8: [en] body: editorial lint: prediction: "will rise"`);
  });

  it("fails a published Event with no news source", () => {
    dir = mkdtempSync(join(tmpdir(), "ll-content-"));
    mkdirSync(join(dir, "e"));
    writeFileSync(
      join(dir, "e", "meta.yaml"),
      "type: tcmb-decision\nscope: lira-wide\ndate: '2018-08-10'\nrateDate: '2018-08-10'\ncauseUnclear: false\nsources:\n  - {id: tcmb, kind: official, title: TCMB, url: 'https://www.tcmb.gov.tr/', accessed: '2026-12-01'}\ncorrections: []\n",
    );
    writeFileSync(join(dir, "e", "en.md"), "---\ntitle: T\nfactChecked: true\nlanguageReviewed: true\n---\n\nText [(1)](#src-tcmb).\n");
    const r = run({ LL_EVENTS_DIR: dir });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("published Event Summary: sources: needs at least one news source");
  });

  it("is part of npm run lint and npm run build, next to the other check-* scripts", () => {
    const { scripts } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { scripts: Record<string, string> };
    for (const name of ["lint", "build"]) expect(scripts[name]).toContain("node scripts/check-translations.ts && node scripts/check-content.ts");
  });
});
