import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DEFAULT_DIRS, DEFAULT_LOG, checkTranslations, optionsFromEnv } from "../../scripts/check-translations";
import {
  externalUrls,
  logBindingErrors,
  parseReviewLog,
  publicationCounts,
  publicationReport,
  sourceHash,
  sourceIntegrityErrors,
  sourceOf,
  stalenessErrors,
  type TextFile,
} from "../../src/lib/content/translation-checks";

// Story 7.8: the translation checks (source integrity, review staleness, log binding, publication
// report), pure functions plus scripts/check-translations.ts on tests/fixtures/translations.
const root = fileURLToPath(new URL("../..", import.meta.url));
const fixtures = join(root, "tests", "fixtures", "translations");
const none = join(fixtures, "does-not-exist");
const logFile = join(fixtures, "language-review.md");

const file = (over: Partial<TextFile>): TextFile => ({
  collection: "events",
  id: "x",
  lang: "ar",
  path: "x/ar.md",
  title: "t",
  body: "",
  publishable: false,
  ...over,
});

describe("sourceHash()", () => {
  it("hashes title + newline + body, LF-normalised and trimmed", () => {
    const h = sourceHash("Title", "\nBody line.\n");
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(sourceHash("Title", "\r\nBody line.\r\n\r\n")).toBe(h);
    expect(sourceHash("Title", "Body line, edited.")).not.toBe(h);
    expect(sourceHash("Other", "Body line.")).not.toBe(h);
    // No title (fixed texts, trust pages): the body alone.
    expect(sourceHash(undefined, "\nBody.\n")).toBe(sourceHash(undefined, "Body."));
  });

  it("covers a description and correction notes when present, without changing title+body hashes", () => {
    const base = sourceHash("Title", "Body.");
    expect(sourceHash("Title", "Body.", {})).toBe(base);
    expect(sourceHash("Title", "Body.", { description: undefined, notes: [] })).toBe(base);
    const described = sourceHash("Title", "Body.", { description: "Desc." });
    expect(described).not.toBe(base);
    expect(sourceHash("Title", "Body.", { description: "Desc, edited." })).not.toBe(described);
    const noted = sourceHash("Title", "Body.", { notes: ["Fixed a date."] });
    expect(noted).not.toBe(base);
    expect(sourceHash("Title", "Body.", { notes: ["Fixed a date, edited."] })).not.toBe(noted);
  });

  it("is NFC-normalised", () => {
    expect(sourceHash("Çöktü", "é".normalize("NFD"))).toBe(sourceHash("Çöktü".normalize("NFD"), "é".normalize("NFC")));
  });
});

describe("sourceIntegrityErrors()", () => {
  const meta = new Set(["a", "b", "c"]);
  const en = file({ lang: "en", path: "x/en.md", body: "One ([a](#src-a)). Two ([b](#src-b)). See https://x.org/data." });

  it("passes the same sources and links", () => {
    const ar = file({ body: "واحد ([أ](#src-a)). اثنان [ب][r]. https://x.org/data\n\n[r]: #src-b" });
    expect(sourceIntegrityErrors(ar, en, meta)).toEqual([]);
  });

  it("fails a dropped source, an extra source, an unresolved citation and a new external link", () => {
    expect(sourceIntegrityErrors(file({ body: "([a](#src-a)) https://x.org/data" }), en, meta)).toEqual([
      "x/ar.md: dropped source: #src-b cited in x/en.md but not here",
    ]);
    expect(sourceIntegrityErrors(file({ body: "([a](#src-a)) ([b](#src-b)) ([c](#src-c)) https://x.org/data" }), en, meta)).toEqual([
      "x/ar.md: extra source: #src-c not cited in x/en.md",
    ]);
    expect(sourceIntegrityErrors(file({ body: "([a](#src-a)) ([b](#src-b)) ([n](#src-nope)) https://x.org/data" }), en, meta)).toContain(
      "x/ar.md: unresolved citation: #src-nope not listed in meta.yaml",
    );
    expect(sourceIntegrityErrors(file({ body: "([a](#src-a)) ([b](#src-b)) https://x.org/data [n](https://evil.org/new)" }), en, meta)).toEqual([
      "x/ar.md: external link not in source: https://evil.org/new (not linked in x/en.md)",
    ]);
  });

  it("names a missing source file", () => {
    expect(sourceIntegrityErrors(file({ body: "" }), undefined, meta)).toEqual(["x/ar.md: no source file (en.md or tr.md) to compare its sources with"]);
  });

  it("finds the source: reviewedAgainst.lang, else en, else tr", () => {
    const tr = file({ lang: "tr", path: "x/tr.md" });
    expect(sourceOf(file({}), { en, tr })).toBe(en);
    expect(sourceOf(file({}), { tr })).toBe(tr);
    expect(sourceOf(file({ reviewedAgainst: { lang: "tr", sha256: "0".repeat(64) } }), { en, tr })).toBe(tr);
    expect(sourceOf(file({}), {})).toBeUndefined();
  });

  it("extracts http(s) URLs only", () => {
    expect([...externalUrls("[a](https://x.org/a) <http://y.org> (#src-a) mailto:z@x.org")]).toEqual(["https://x.org/a", "http://y.org"]);
  });
});

describe("stalenessErrors()", () => {
  const en = file({ lang: "en", path: "x/en.md", title: "Title", body: "Body." });
  const hash = sourceHash("Title", "Body.");

  it("needs nothing from drafts and TR/EN files", () => {
    expect(stalenessErrors(file({}), { en })).toEqual([]);
    expect(stalenessErrors({ ...en, publishable: true }, { en })).toEqual([]);
  });

  it("passes a publishable translation whose hash matches the current source", () => {
    expect(stalenessErrors(file({ publishable: true, reviewedAgainst: { lang: "en", sha256: hash } }), { en })).toEqual([]);
  });

  it("fails a missing hash, a missing source and a stale hash (naming expected and current)", () => {
    expect(stalenessErrors(file({ publishable: true }), { en })[0]).toMatch(/^x\/ar\.md: missing reviewedAgainst/);
    expect(stalenessErrors(file({ publishable: true, reviewedAgainst: { lang: "tr", sha256: hash } }), { en })).toEqual([
      "x/ar.md: reviewedAgainst names tr, but the item has no tr.md",
    ]);
    const edited = { ...en, body: "Body, edited after the review." };
    const [error] = stalenessErrors(file({ publishable: true, reviewedAgainst: { lang: "en", sha256: hash } }), { en: edited });
    expect(error).toContain("x/ar.md: stale review");
    expect(error).toContain(`${hash} (expected)`);
    expect(error).toContain(`${sourceHash("Title", edited.body)} (current)`);
  });
});

describe("review log", () => {
  it("parses the Reviews table rows only (backticks unwrapped)", () => {
    const rows = parseReviewLog(readFileSync(logFile, "utf8"));
    expect(rows.map((r) => [r.itemId, r.collection, r.language, r.reviewer])).toEqual([
      ["reviewed-ok", "events", "ar", "Claude"],
      ["reviewed-ok", "events", "ru", "Claude"],
      ["rehashed", "events", "ar", "Claude"],
      ["stale", "upcoming", "ar", "Claude"],
    ]);
    expect(rows[0]?.source).toBe("en 123fa0ccd287");
    expect(rows[0]?.nativeSpotCheck).toBe("");
  });

  it("the real log has the D1 columns", () => {
    const real = readFileSync(join(root, "docs", "language-review.md"), "utf8");
    expect(real).toContain("| item id | collection | language | date | reviewer | source (lang + sha256 first 12) | native spot-check |");
    expect(real).toContain("## Pending review");
  });

  it("needs the row's source to match reviewedAgainst, and a date and reviewer", () => {
    const sha = "abcdef0123456789".repeat(4);
    const f = file({ id: "a", publishable: true, reviewedAgainst: { lang: "en", sha256: sha } });
    const row = { itemId: "a", collection: "events", language: "ar", date: "2026-12-08", reviewer: "Claude", source: "en abcdef012345", nativeSpotCheck: "" };
    expect(logBindingErrors([f], [row], "log.md")).toEqual([]);
    for (const bad of [{ source: "en 0123456789ab" }, { source: "tr abcdef012345" }, { date: "" }, { reviewer: "" }]) {
      const [error] = logBindingErrors([f], [{ ...row, ...bad }], "log.md");
      expect(error).toContain('x/ar.md: review log row does not match: log.md needs a row "a | events | ar" with a date, a reviewer and source "en abcdef012345"');
    }
    // An older row with the old hash next to a new row with the new one passes.
    expect(logBindingErrors([f], [{ ...row, source: "en 0123456789ab" }, row], "log.md")).toEqual([]);
  });

  it("binds every publishable ar/ru file to a row with its id, collection and language", () => {
    const rows = parseReviewLog(readFileSync(logFile, "utf8"));
    const files = [
      file({ id: "reviewed-ok", publishable: true, reviewedAgainst: { lang: "en", sha256: `123fa0ccd287${"0".repeat(52)}` } }),
      file({ id: "reviewed-ok", lang: "ru", path: "x/ru.md", publishable: true }),
      file({ id: "stale", publishable: true }), // logged under upcoming, not events
      file({ id: "draft", publishable: false }),
      file({ id: "base", lang: "en", path: "x/en.md", publishable: true }),
    ];
    expect(logBindingErrors(files, rows, "log.md")).toEqual([
      'x/ar.md: publishable but not in the review log: add a Reviews row "stale | events | ar | …" to log.md (only after a separate review pass)',
    ]);
  });
});

describe("publicationCounts() and publicationReport()", () => {
  const p = { publishable: true };
  const d = { publishable: false };
  const items = [
    { tr: p, en: p, ar: p }, // ar native, ru fallback
    { tr: p, ar: d }, // ar/ru fallback to tr
    { ar: p, ru: p }, // no base: not built anywhere
    { en: d, tr: d }, // not built
  ];

  it("counts native, fallback and not built per language", () => {
    expect(publicationCounts(items, ["tr", "en", "ar", "ru"])).toEqual({
      tr: { native: 2, fallback: 0, notBuilt: 2 },
      en: { native: 1, fallback: 1, notBuilt: 2 },
      ar: { native: 1, fallback: 1, notBuilt: 2 },
      ru: { native: 0, fallback: 2, notBuilt: 2 },
    });
  });

  it("prints one line per language, marking disabled ones", () => {
    expect(
      publicationReport(
        [
          { label: "Event Summaries", items },
          { label: "Learn Articles", items: [] },
        ],
        [
          { code: "tr", enabled: true },
          { code: "ar", enabled: false },
        ],
      ),
    ).toEqual([
      "tr: Event Summaries 2 native, 0 fallback, 2 not built; Learn Articles 0 native, 0 fallback, 0 not built",
      "ar (disabled): Event Summaries 1 native, 1 fallback, 2 not built; Learn Articles 0 native, 0 fallback, 0 not built",
    ]);
  });
});

describe("checkTranslations() on the fixtures", () => {
  const run = (log: string | null) =>
    checkTranslations({ eventsDir: join(fixtures, "events"), upcomingDir: none, learnDir: none, fixedDir: none, pagesDir: none, logFile: log });
  const errorsFor = (errors: string[], id: string): string[] => errors.filter((e) => e.includes(`/events/${id}/ar.md:`));

  it("reports each matrix case on its own fixture", () => {
    const { errors } = run(logFile);
    expect(errorsFor(errors, "dropped")).toEqual([expect.stringMatching(/dropped source: #src-news-report cited in .*dropped\/en\.md/)]);
    expect(errorsFor(errors, "extra")).toEqual([expect.stringMatching(/extra source: #src-other-report not cited/)]);
    expect(errorsFor(errors, "unresolved")).toContainEqual(expect.stringContaining("unresolved citation: #src-nope not listed in meta.yaml"));
    expect(errorsFor(errors, "raw-link")).toEqual([expect.stringContaining("external link not in source: https://example.org/new")]);
    expect(errorsFor(errors, "stale")).toContainEqual(expect.stringMatching(/stale review: .* sha256 123fa0ccd287\w+ \(expected\), but it now hashes to \w{64} \(current\)/));
    expect(errorsFor(errors, "missing-hash")).toContainEqual(expect.stringContaining("missing reviewedAgainst"));
    expect(errorsFor(errors, "unlogged")).toEqual([expect.stringContaining("publishable but not in the review log")]);
    expect(errorsFor(errors, "rehashed")).toEqual([expect.stringContaining('review log row does not match: ')]);
    expect(errorsFor(errors, "rehashed")[0]).toContain('source "en 123fa0ccd287"');
    expect(errorsFor(errors, "draft-ok")).toEqual([]);
    expect(errorsFor(errors, "reviewed-ok")).toEqual([]);
  });

  it("skips the log binding without a log", () => {
    expect(run(null).errors.some((e) => e.includes("review log"))).toBe(false);
  });

  it("reports per language, with ar native only where publishable", () => {
    const { report } = run(null);
    expect(report).toHaveLength(4);
    expect(report[0]).toMatch(/^tr: Event Summaries 0 native, 10 fallback, 0 not built; Upcoming notes 0 native/);
    expect(report.find((l) => l.startsWith("ar"))).toMatch(/Event Summaries 5 native, 5 fallback, 0 not built/);
  });

  it("passes the real content and checks the reviewed fixture AR/RU pages and fixed texts", () => {
    expect(checkTranslations().errors).toEqual([]);
    const fixture = checkTranslations({
      eventsDir: join(root, "tests/fixtures/site-events/events"),
      upcomingDir: join(root, "tests/fixtures/site-upcoming/upcoming"),
      learnDir: join(root, "tests/fixtures/site-learn/learn"),
      fixedOverlayDir: join(root, "tests/fixtures/site-fixed"),
      pagesDir: join(root, "tests/fixtures/site-pages"),
      logFile: null,
    });
    expect(fixture.errors).toEqual([]);
  });
});

describe("checkTranslations() staleness on trust pages and fixed texts", () => {
  const { errors } = checkTranslations({
    eventsDir: none,
    upcomingDir: none,
    learnDir: none,
    pagesDir: join(fixtures, "pages"),
    fixedDir: join(fixtures, "fixed"),
    fixedOverlayDir: join(fixtures, "fixed-overlay"),
    logFile: null,
  });
  const at = (dir: string, id: string): string[] => errors.filter((e) => e.includes(`/${dir}/${id}/ar.md:`));

  it("fails a stale hash and a missing hash on a page and a fixed text", () => {
    for (const dir of ["pages", "fixed"]) {
      expect(at(dir, "stale")).toEqual([expect.stringMatching(new RegExp(`stale review: reviewed against .*/${dir}/stale/en\\.md with sha256 0{64} \\(expected\\), but it now hashes to [0-9a-f]{64} \\(current\\)`))]);
      expect(at(dir, "missing-hash")).toEqual([expect.stringContaining("missing reviewedAgainst")]);
    }
  });

  it("takes an overlay item's source from the base fixed dir, and skips the replaced base item", () => {
    expect(at("fixed-overlay", "overlay-no-en")).toEqual([]);
    expect(at("fixed-overlay", "overlay-stale")).toEqual([expect.stringMatching(/stale review: reviewed against .*\/fixed\/overlay-stale\/en\.md/)]);
    // The base overlay-no-en/ar.md (publishable, no hash) is replaced by the overlay, so not checked.
    expect(at("fixed", "overlay-no-en")).toEqual([]);
    expect(errors).toHaveLength(5);
  });
});

describe("optionsFromEnv()", () => {
  it("binds the log with no override", () => {
    const o = optionsFromEnv({});
    expect(o.overridden).toBe(false);
    expect(o.logFile).toBe(DEFAULT_LOG);
    expect(o.fixedOverlayDir).toBeUndefined();
  });

  it("still binds the log when an override names the default directory", () => {
    const o = optionsFromEnv({ EVENTS_DIR: "src/content/events", LL_PAGES_DIR: DEFAULT_DIRS.pages, LL_FIXED_DIR: "./src/content/fixed" });
    expect(o.overridden).toBe(false);
    expect(o.logFile).toBe(DEFAULT_LOG);
    expect(o.fixedOverlayDir).toBeUndefined();
  });

  it("skips the log binding for a real override", () => {
    const o = optionsFromEnv({ LL_EVENTS_DIR: "tests/fixtures/site-events/events" });
    expect(o.overridden).toBe(true);
    expect(o.logFile).toBeNull();
    expect(o.eventsDir).toBe("tests/fixtures/site-events/events");
    expect(optionsFromEnv({ LL_FIXED_DIR: "tests/fixtures/site-fixed" })).toMatchObject({ overridden: true, logFile: null, fixedOverlayDir: "tests/fixtures/site-fixed" });
  });
});

describe("readCollection() errors", () => {
  it("reports an ar/ru file without parseable frontmatter and ignores a BOM", async () => {
    const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const dir = mkdtempSync(join(tmpdir(), "ll-translations-"));
    try {
      mkdirSync(join(dir, "a"));
      writeFileSync(join(dir, "a", "meta.yaml"), "{}\n");
      writeFileSync(join(dir, "a", "en.md"), "---\nfactChecked: true\nlanguageReviewed: true\n---\n\nText.\n");
      writeFileSync(join(dir, "a", "ar.md"), "no frontmatter\n");
      writeFileSync(join(dir, "a", "ru.md"), "---\nfactChecked: [\n---\n\nТекст.\n");
      mkdirSync(join(dir, "b"));
      writeFileSync(join(dir, "b", "meta.yaml"), "{}\n");
      writeFileSync(join(dir, "b", "en.md"), "---\nfactChecked: true\nlanguageReviewed: true\n---\n\nText.\n");
      writeFileSync(join(dir, "b", "ar.md"), "\uFEFF---\nfactChecked: true\nlanguageReviewed: true\n---\n\nنص.\n");
      const { errors } = checkTranslations({ eventsDir: none, upcomingDir: none, learnDir: none, fixedDir: none, pagesDir: dir, logFile: null });
      expect(errors).toEqual([
        expect.stringMatching(/a\/ar\.md: missing or malformed frontmatter/),
        expect.stringMatching(/a\/ru\.md: frontmatter is not valid YAML/),
        // The BOM file is read: publishable, so its missing hash is reported.
        expect.stringMatching(/b\/ar\.md: missing reviewedAgainst/),
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
