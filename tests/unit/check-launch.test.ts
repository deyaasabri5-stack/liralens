import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_PAGES_DIR, launchErrors } from "../../scripts/check-launch.ts";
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
