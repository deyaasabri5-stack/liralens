import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_PAGES_DIR, launchErrors, placeholderTextErrors } from "../../scripts/check-launch.ts";
import { contactPlaceholderFields, siteContact } from "../../src/lib/contact.ts";

// Story 3.1: `npm run check:launch`, the launch gate (docs/pre-launch-checklist.md).

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CLI = join(ROOT, "scripts", "check-launch.ts");
const PUBLISHED = join(ROOT, "tests", "fixtures", "site-pages");
const REAL = {
  name: "Ad Soyad",
  residence: "Ankara, Türkiye",
  email: "iletisim@lira-lens.com.tr",
  phone: "+90 312 000 00 00",
  hosting: { name: "Cloudflare, Inc.", address: "101 Townsend St, San Francisco, CA 94107, USA" },
};

describe("launchErrors()", () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it("passes with real contact details and About published in TR and EN", () => {
    expect(launchErrors({ contact: REAL, pagesDir: PUBLISHED, langs: ["tr", "en"] })).toEqual([]);
  });

  it("names every placeholder contact field", () => {
    const errors = launchErrors({ contact: { ...REAL, phone: "[PLACEHOLDER] x", email: "a@placeholder.invalid" }, pagesDir: PUBLISHED });
    expect(errors).toEqual([
      "site.config.ts contact.email is still a placeholder: fill in the real value",
      "site.config.ts contact.phone is still a placeholder: fill in the real value",
    ]);
  });

  it("passes with TR only (EN falls back) and fails when nothing is published", () => {
    dir = mkdtempSync(join(tmpdir(), "check-launch-"));
    cpSync(PUBLISHED, dir, { recursive: true });
    writeFileSync(join(dir, "about", "en.md"), "---\nfactChecked: true\nlanguageReviewed: false\n---\n\nx\n");
    expect(launchErrors({ contact: REAL, pagesDir: dir, langs: ["tr", "en"] })).toEqual([]);
    writeFileSync(join(dir, "about", "tr.md"), "---\nfactChecked: false\nlanguageReviewed: true\n---\n\nx\n");
    expect(launchErrors({ contact: REAL, pagesDir: dir, langs: ["tr", "en"] })).toEqual([
      expect.stringContaining('trust page "about" has no published text for "tr"'),
      expect.stringContaining('trust page "about" has no published text for "en"'),
    ]);
  });

  it("reports invalid frontmatter, naming the file", () => {
    dir = mkdtempSync(join(tmpdir(), "check-launch-"));
    cpSync(PUBLISHED, dir, { recursive: true });
    writeFileSync(join(dir, "about", "en.md"), "---\nfactChecked: yes\n---\n\nx\n");
    expect(launchErrors({ contact: REAL, pagesDir: dir, langs: ["tr", "en"] })).toEqual([
      expect.stringMatching(/about\/en\.md: frontmatter /),
    ]);
  });

  it("lists each trust page Markdown file that still holds [PLACEHOLDER] text (Story 3.2)", () => {
    dir = mkdtempSync(join(tmpdir(), "check-launch-"));
    cpSync(PUBLISHED, dir, { recursive: true });
    writeFileSync(join(dir, "privacy", "en.md"), "---\nfactChecked: true\nlanguageReviewed: false\n---\n\nKept [PLACEHOLDER] x and [placeholder] y.\n");
    expect(placeholderTextErrors(dir)).toEqual([`${dir}/privacy/en.md: 2 [PLACEHOLDER] text(s) left: replace each with the confirmed fact`]);
    // An unpublished file counts too: the gate is about the text, not whether it is live yet.
    expect(launchErrors({ contact: REAL, pagesDir: dir, langs: ["tr", "en"] })).toEqual([
      `${dir}/privacy/en.md: 2 [PLACEHOLDER] text(s) left: replace each with the confirmed fact`,
    ]);
  });

  it("fails when Privacy is published without a native TR text (Story 3.2)", () => {
    dir = mkdtempSync(join(tmpdir(), "check-launch-"));
    cpSync(PUBLISHED, dir, { recursive: true });
    writeFileSync(join(dir, "privacy", "en.md"), "---\nfactChecked: true\nlanguageReviewed: true\n---\n\nx\n");
    writeFileSync(join(dir, "privacy", "tr.md"), "---\nfactChecked: true\nlanguageReviewed: false\n---\n\nx\n");
    expect(launchErrors({ contact: REAL, pagesDir: dir, langs: ["tr", "en"] })).toEqual([
      expect.stringContaining('trust page "privacy" is published in [en] but not natively in "tr"'),
    ]);
  });

  it("the real Privacy drafts are unpublished and still hold [PLACEHOLDER] texts in TR and EN", () => {
    const placeholders = placeholderTextErrors(DEFAULT_PAGES_DIR);
    expect(placeholders.length).toBeGreaterThan(0);
    for (const lang of ["tr", "en"]) {
      expect(placeholders.some((e) => e.startsWith(`${DEFAULT_PAGES_DIR}/privacy/${lang}.md:`)), `privacy/${lang}.md`).toBe(true);
    }
    const errors = launchErrors();
    for (const p of placeholders) expect(errors).toContain(p);
    expect(errors).toContainEqual(expect.stringContaining('trust page "privacy" has no published text for "tr"'));
  });

  it("the real Terms drafts are unpublished, so check:launch names terms coverage (Story 3.3)", () => {
    const errors = launchErrors();
    for (const lang of ["tr", "en"]) {
      expect(errors).toContainEqual(expect.stringContaining(`trust page "terms" has no published text for "${lang}"`));
    }
  });

  it("the real Sources & Method drafts are unpublished, so check:launch names sources coverage (Story 3.4)", () => {
    const errors = launchErrors();
    for (const lang of ["tr", "en"]) {
      expect(errors).toContainEqual(expect.stringContaining(`trust page "sources" has no published text for "${lang}"`));
    }
  });

  it("fails naming sources when the Sources & Method texts are unpublished (Story 3.4)", () => {
    dir = mkdtempSync(join(tmpdir(), "check-launch-"));
    cpSync(PUBLISHED, dir, { recursive: true });
    for (const lang of ["tr", "en"]) {
      writeFileSync(join(dir, "sources", `${lang}.md`), "---\nfactChecked: true\nlanguageReviewed: false\n---\n\nx\n");
    }
    expect(launchErrors({ contact: REAL, pagesDir: dir, langs: ["tr", "en"] })).toEqual([
      expect.stringContaining('trust page "sources" has no published text for "tr"'),
      expect.stringContaining('trust page "sources" has no published text for "en"'),
    ]);
  });

  it("fails naming terms when the Terms texts are unpublished (Story 3.3)", () => {
    dir = mkdtempSync(join(tmpdir(), "check-launch-"));
    cpSync(PUBLISHED, dir, { recursive: true });
    writeFileSync(join(dir, "terms", "meta.yaml"), "requiresLegal: true\nlegalReviewed: false\n");
    expect(launchErrors({ contact: REAL, pagesDir: dir, langs: ["tr", "en"] })).toEqual([
      expect.stringContaining('trust page "terms" has no published text for "tr"'),
      expect.stringContaining('trust page "terms" has no published text for "en"'),
    ]);
  });

  it("for the real repository, exits 1 exactly when placeholders or coverage errors remain, from any cwd", () => {
    expect(DEFAULT_PAGES_DIR).toBe(join(ROOT, "src", "content", "pages"));
    const expected = launchErrors();
    // Data-driven: every placeholder field in site.config.ts is among the problems.
    for (const field of contactPlaceholderFields(siteContact())) {
      expect(expected).toContain(`site.config.ts ${field} is still a placeholder: fill in the real value`);
    }
    const env = { ...process.env, LL_PAGES_DIR: "" };
    const run = spawnSync(process.execPath, [CLI], { cwd: tmpdir(), encoding: "utf8", env });
    expect(run.status).toBe(expected.length > 0 ? 1 : 0);
    for (const problem of expected) expect(run.stderr).toContain(problem);
  });

  it("reads LL_PAGES_DIR instead of src/content/pages", () => {
    const env = { ...process.env, LL_PAGES_DIR: PUBLISHED };
    const run = spawnSync(process.execPath, [CLI], { cwd: tmpdir(), encoding: "utf8", env });
    expect(run.stderr).not.toContain("trust page");
    const placeholders = contactPlaceholderFields(siteContact());
    expect(run.status).toBe(placeholders.length > 0 ? 1 : 0);
  });
});
