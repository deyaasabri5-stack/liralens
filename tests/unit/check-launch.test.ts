import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  analyticsProblems,
  checklistProblems,
  dataProblems,
  DEFAULT_CHECKLIST_FILE,
  DEFAULT_PAGES_DIR,
  launchErrorGroups,
  launchNotes,
  legalReviewProblems,
  markerAlertsProblems,
  registryProblems,
  EVENT_COVERAGE_WINDOWS,
  eventCoverageErrors,
  launchErrors,
  MIN_PUBLISHED_EVENTS,
  placeholderTextErrors,
  publishedEventDatesIn,
  readPageItems,
  siteUrlProblems,
} from "../../scripts/check-launch.ts";
import { DEFAULT_DATA_DIR } from "../../scripts/check-upcoming.ts";
import { contactPlaceholderFields, siteContact } from "../../src/lib/contact.ts";
import { CURRENCIES, type Currency } from "../../src/lib/currencies.ts";
import { CONFIGURED_ANALYTICS, siteConfig } from "../../site.config.ts";

// Story 3.1: `npm run check:launch`, the launch gate (docs/pre-launch-checklist.md).

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CLI = join(ROOT, "scripts", "check-launch.ts");
const PUBLISHED = join(ROOT, "tests", "fixtures", "site-pages");
const UPCOMING_FIXTURES = join(ROOT, "tests", "fixtures", "upcoming");
/** Story 8.2: analytics on with a UUID-shaped but obviously fake (sequential, test-only) Umami website id. */
const ANALYTICS_ON = { analytics: "umami", umami: { origin: "https://cloud.umami.is", websiteId: "12345678-1234-4234-8234-123456789abc" } } as const;
/** Story 4.2: no calendar entry is upcoming on this "today", so no note is owed (keeps the page tests focused). */
const NO_UPCOMING = { siteUrl: "https://launch-ready.com.tr", analytics: ANALYTICS_ON, upcomingDir: join(UPCOMING_FIXTURES, "valid"), dataDir: join(UPCOMING_FIXTURES, "data"), today: "2099-12-31" };
/** CLI env for the same: the fixture notes and calendar on a clock after every fixture entry. */
const NO_UPCOMING_ENV = { LL_UPCOMING_DIR: NO_UPCOMING.upcomingDir, LL_DATA_DIR: NO_UPCOMING.dataDir, LL_BUILD_NOW: "2099-12-31T12:00:00+03:00" };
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
    expect(launchErrors({ ...NO_UPCOMING, contact: REAL, pagesDir: PUBLISHED, langs: ["tr", "en"] })).toEqual([]);
  });

  it("names every placeholder contact field", () => {
    const errors = launchErrors({ ...NO_UPCOMING, contact: { ...REAL, phone: "[PLACEHOLDER] x", email: "a@placeholder.invalid" }, pagesDir: PUBLISHED });
    expect(errors).toEqual([
      "site.config.ts contact.email is still a placeholder: fill in the real value",
      "site.config.ts contact.phone is still a placeholder: fill in the real value",
    ]);
  });

  it("passes with TR only (EN falls back) and fails when nothing is published", () => {
    dir = mkdtempSync(join(tmpdir(), "check-launch-"));
    cpSync(PUBLISHED, dir, { recursive: true });
    writeFileSync(join(dir, "about", "en.md"), "---\nfactChecked: true\nlanguageReviewed: false\n---\n\nx\n");
    expect(launchErrors({ ...NO_UPCOMING, contact: REAL, pagesDir: dir, langs: ["tr", "en"] })).toEqual([]);
    writeFileSync(join(dir, "about", "tr.md"), "---\nfactChecked: false\nlanguageReviewed: true\n---\n\nx\n");
    expect(launchErrors({ ...NO_UPCOMING, contact: REAL, pagesDir: dir, langs: ["tr", "en"] })).toEqual([
      expect.stringContaining('trust page "about" has no published text for "tr"'),
      expect.stringContaining('trust page "about" has no published text for "en"'),
    ]);
  });

  it("reports invalid frontmatter, naming the file", () => {
    dir = mkdtempSync(join(tmpdir(), "check-launch-"));
    cpSync(PUBLISHED, dir, { recursive: true });
    writeFileSync(join(dir, "about", "en.md"), "---\nfactChecked: yes\n---\n\nx\n");
    expect(launchErrors({ ...NO_UPCOMING, contact: REAL, pagesDir: dir, langs: ["tr", "en"] })).toEqual([
      expect.stringMatching(/about\/en\.md: frontmatter /),
    ]);
  });

  it("lists each trust page Markdown file that still holds [PLACEHOLDER] text (Story 3.2)", () => {
    dir = mkdtempSync(join(tmpdir(), "check-launch-"));
    cpSync(PUBLISHED, dir, { recursive: true });
    writeFileSync(join(dir, "privacy", "en.md"), "---\nfactChecked: true\nlanguageReviewed: false\n---\n\nKept [PLACEHOLDER] x and [placeholder] y.\n");
    expect(placeholderTextErrors(dir)).toEqual([`${dir}/privacy/en.md: 2 [PLACEHOLDER] text(s) left: replace each with the confirmed fact`]);
    // An unpublished file counts too: the gate is about the text, not whether it is live yet.
    expect(launchErrors({ ...NO_UPCOMING, contact: REAL, pagesDir: dir, langs: ["tr", "en"] })).toEqual([
      `${dir}/privacy/en.md: 2 [PLACEHOLDER] text(s) left: replace each with the confirmed fact`,
    ]);
  });

  it("fails when Privacy is published without a native TR text (Story 3.2)", () => {
    dir = mkdtempSync(join(tmpdir(), "check-launch-"));
    cpSync(PUBLISHED, dir, { recursive: true });
    writeFileSync(join(dir, "privacy", "en.md"), "---\nfactChecked: true\nlanguageReviewed: true\n---\n\nx\n");
    writeFileSync(join(dir, "privacy", "tr.md"), "---\nfactChecked: true\nlanguageReviewed: false\n---\n\nx\n");
    expect(launchErrors({ ...NO_UPCOMING, contact: REAL, pagesDir: dir, langs: ["tr", "en"] })).toEqual([
      // The fixture copy privacy/ar.md (Story 7.7) is published natively too.
      expect.stringContaining('trust page "privacy" is published in [en, ar] but not natively in "tr"'),
    ]);
  });

  it("an ar file of a legal page without its own requiresLegal is reported, naming the file, and never counts as native (Story 7.7, D1)", () => {
    dir = mkdtempSync(join(tmpdir(), "check-launch-"));
    cpSync(PUBLISHED, dir, { recursive: true });
    const file = join(dir, "privacy", "ar.md");
    const original = readFileSync(file, "utf8");
    expect(original).toMatch(/^requiresLegal: true\n/m);
    writeFileSync(file, original.replace(/^requiresLegal: true\n/m, ""));
    const errors: string[] = [];
    const items = readPageItems(dir, errors);
    expect(errors).toEqual([expect.stringMatching(new RegExp(`^${dir}/privacy/ar\\.md: .*must declare requiresLegal: true`))]);
    expect(items.get("privacy")?.ar).toBeUndefined();
    expect(items.get("privacy")?.tr?.publishable).toBe(true);
    expect(launchErrors({ ...NO_UPCOMING, contact: REAL, pagesDir: dir, langs: ["tr", "en"] })).toContainEqual(
      expect.stringContaining("privacy/ar.md: its item requires a legal review"),
    );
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

  it("the real Sources & Method intro is published (fact-check of 2026-12-08), so check:launch no longer names sources coverage", () => {
    const errors = launchErrors();
    for (const lang of ["tr", "en"]) {
      expect(errors).not.toContainEqual(expect.stringContaining(`trust page "sources" has no published text for "${lang}"`));
    }
  });

  it("fails naming sources when the Sources & Method texts are unpublished (Story 3.4)", () => {
    dir = mkdtempSync(join(tmpdir(), "check-launch-"));
    cpSync(PUBLISHED, dir, { recursive: true });
    for (const lang of ["tr", "en"]) {
      writeFileSync(join(dir, "sources", `${lang}.md`), "---\nfactChecked: true\nlanguageReviewed: false\n---\n\nx\n");
    }
    expect(launchErrors({ ...NO_UPCOMING, contact: REAL, pagesDir: dir, langs: ["tr", "en"] })).toEqual([
      expect.stringContaining('trust page "sources" has no published text for "tr"'),
      expect.stringContaining('trust page "sources" has no published text for "en"'),
    ]);
  });

  it("fails naming terms when the Terms texts are unpublished (Story 3.3)", () => {
    dir = mkdtempSync(join(tmpdir(), "check-launch-"));
    cpSync(PUBLISHED, dir, { recursive: true });
    writeFileSync(join(dir, "terms", "meta.yaml"), "requiresLegal: true\nlegalReviewed: false\n");
    expect(launchErrors({ ...NO_UPCOMING, contact: REAL, pagesDir: dir, langs: ["tr", "en"] })).toEqual([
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
    // Story 8.1: so is a placeholder siteUrl.
    for (const problem of siteUrlProblems(siteConfig.siteUrl)) expect(expected).toContain(problem);
    // Story 8.2: and the analytics problems (analytics off, placeholder website id).
    const analytics = analyticsProblems({ analytics: CONFIGURED_ANALYTICS, umami: siteConfig.umami });
    expect(analytics.length).toBeGreaterThan(0);
    for (const problem of analytics) expect(expected).toContain(problem);
    const env = { ...process.env, LL_PAGES_DIR: "" };
    const run = spawnSync(process.execPath, [CLI], { cwd: tmpdir(), encoding: "utf8", env });
    expect(run.status).toBe(expected.length > 0 ? 1 : 0);
    for (const problem of expected) expect(run.stderr).toContain(problem);
  });

  it("reads LL_PAGES_DIR instead of src/content/pages", () => {
    const env = { ...process.env, ...NO_UPCOMING_ENV, LL_PAGES_DIR: PUBLISHED };
    const run = spawnSync(process.execPath, [CLI], { cwd: tmpdir(), encoding: "utf8", env });
    expect(run.stderr).not.toContain("trust page");
    expect(run.stderr).not.toContain("upcoming note");
    const placeholders = [
      ...contactPlaceholderFields(siteContact()),
      ...siteUrlProblems(siteConfig.siteUrl),
      ...analyticsProblems({ analytics: CONFIGURED_ANALYTICS, umami: siteConfig.umami }),
    ];
    expect(run.status).toBe(placeholders.length > 0 ? 1 : 0);
  });

  it("names every upcoming calendar entry with no published TR or EN note (Story 4.2)", () => {
    const base = { siteUrl: "https://launch-ready.com.tr", analytics: ANALYTICS_ON, contact: REAL, pagesDir: PUBLISHED, langs: ["tr", "en"] as const, upcomingDir: join(UPCOMING_FIXTURES, "valid") };
    // cpi-release-2026-12-03 has drafts only; tcmb-decision-2026-12-10 is published in EN; the past entry needs nothing.
    expect(launchErrors({ ...base, dataDir: join(UPCOMING_FIXTURES, "data"), today: "2026-12-01" })).toEqual([
      expect.stringContaining('upcoming note "cpi-release-2026-12-03" (2026-12-03) has no published TR or EN text'),
    ]);
    // A future entry with no note folder at all is named too.
    expect(launchErrors({ ...base, dataDir: join(UPCOMING_FIXTURES, "data-extra"), today: "2026-12-01" })).toEqual([
      expect.stringContaining('upcoming note "cpi-release-2026-12-03"'),
      expect.stringContaining("tcmb-decision-2027-01-21: calendar entry on 2027-01-21 has no \"why it matters\" note"),
    ]);
    // A missing calendar file blocks the launch.
    expect(launchErrors({ ...base, dataDir: join(UPCOMING_FIXTURES, "does-not-exist"), today: "2026-12-01" })).toEqual([
      expect.stringMatching(/calendar\/events\.json: missing/),
    ]);
  });

  it("for the real repository, names only upcoming ids that are calendar entries dated today or later (Story 4.2)", () => {
    const today = "2026-12-01";
    const calendar = JSON.parse(readFileSync(join(DEFAULT_DATA_DIR, "calendar", "events.json"), "utf8")) as { id: string; date: string }[];
    const upcoming = new Set(calendar.filter((e) => e.date >= today).map((e) => e.id));
    const named = launchErrors({ today })
      .map((e) => /^upcoming note "([^"]+)"/.exec(e)?.[1] ?? /^([a-z0-9-]+): calendar entry on /.exec(e)?.[1])
      .filter((id): id is string => id !== undefined);
    for (const id of named) expect(upcoming.has(id), id).toBe(true);
  });

  it("reads LL_UPCOMING_DIR and LL_DATA_DIR instead of the real notes and calendar (Story 4.2)", () => {
    const env = {
      ...process.env,
      LL_PAGES_DIR: PUBLISHED,
      LL_UPCOMING_DIR: join(UPCOMING_FIXTURES, "valid"),
      LL_DATA_DIR: join(UPCOMING_FIXTURES, "data"),
      LL_BUILD_NOW: "2026-12-01T12:00:00+03:00",
    };
    const run = spawnSync(process.execPath, [CLI], { cwd: tmpdir(), encoding: "utf8", env });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('upcoming note "cpi-release-2026-12-03"');
    expect(run.stderr).not.toContain("tcmb-decision-2027-01-21");
    expect(run.stderr).not.toContain(join(ROOT, "src", "content", "upcoming"));
  });
});

describe("analyticsProblems() (Story 8.2)", () => {
  it("passes analytics on with a real website id", () => {
    expect(analyticsProblems(ANALYTICS_ON)).toEqual([]);
  });

  it("names analytics off and the all-zero placeholder id (the real config)", () => {
    expect(analyticsProblems({ analytics: "none", umami: { origin: "https://cloud.umami.is", websiteId: "00000000-0000-0000-0000-000000000000" } })).toEqual([
      expect.stringContaining('site.config.ts analytics is "none", not "umami"'),
      expect.stringContaining("site.config.ts umami.websiteId is a placeholder"),
    ]);
  });

  it("treats an id containing \"placeholder\", an empty id and a missing block as placeholders", () => {
    for (const websiteId of ["placeholder-id", "PLACEHOLDER", "", "0000"]) {
      expect(analyticsProblems({ analytics: "umami", umami: { origin: "https://cloud.umami.is", websiteId } }), websiteId).toEqual([
        expect.stringContaining("umami.websiteId is a placeholder"),
      ]);
    }
    expect(analyticsProblems({ analytics: "umami" })).toEqual([
      expect.stringContaining("umami.websiteId is a placeholder"),
      expect.stringContaining("umami.origin undefined must be a bare https:// origin"),
    ]);
  });

  it("rejects a website id that is not a lowercase UUID", () => {
    for (const websiteId of ["not-a-uuid", "12345678-1234-4234-8234-123456789ABC", "12345678123442348234123456789abc", " 12345678-1234-4234-8234-123456789abc"]) {
      expect(analyticsProblems({ ...ANALYTICS_ON, umami: { ...ANALYTICS_ON.umami, websiteId } }), websiteId).toEqual([
        expect.stringContaining("is not a lowercase UUID"),
      ]);
    }
  });

  it("judges the configured analytics value: the test-only fixture switch cannot hide \"analytics off\"", () => {
    const env = { ...process.env, LL_PAGES_DIR: "", PUBLIC_LL_FIXTURE_ANALYTICS: "umami" };
    const run = spawnSync(process.execPath, [CLI], { cwd: tmpdir(), encoding: "utf8", env });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('site.config.ts analytics is "none", not "umami"');
  });

  it("rejects an origin with a path or plain http", () => {
    for (const origin of ["https://cloud.umami.is/", "http://cloud.umami.is", "cloud.umami.is"]) {
      expect(analyticsProblems({ ...ANALYTICS_ON, umami: { ...ANALYTICS_ON.umami, origin } }), origin).toEqual([
        expect.stringContaining("must be a bare https:// origin"),
      ]);
    }
  });

  it("the real config blocks the launch on analytics, through the CLI too", () => {
    const run = spawnSync(process.execPath, [CLI], { cwd: tmpdir(), encoding: "utf8", env: { ...process.env, LL_PAGES_DIR: "" } });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain('site.config.ts analytics is "none", not "umami"');
    expect(run.stderr).toContain("site.config.ts umami.websiteId is a placeholder");
  });
});

describe("eventCoverageErrors() (Story 8.9, D3)", () => {
  /** `n` dates, one in each required period, the rest in 2024. */
  const covered = (n: number): string[] => ["2018-08-10", "2021-12-20", "2023-06-22", ...Array.from({ length: Math.max(0, n - 3) }, (_, i) => `2024-01-${String((i % 28) + 1).padStart(2, "0")}`)];

  it("passes with 20 published Events covering 2018, Sep 2021 to Mar 2022 and Jun 2023 on", () => {
    expect(MIN_PUBLISHED_EVENTS).toBe(20);
    expect(eventCoverageErrors(covered(20))).toEqual([]);
  });

  it("fails with 19 published Events, giving the actual count", () => {
    expect(eventCoverageErrors(covered(19))).toEqual([
      "published Event Summaries: 19, needs at least 20 (fact-check and language-review the drafts in src/content/events/)",
    ]);
  });

  it("fails when no published Event is in 2018, naming the period", () => {
    const dates = covered(21).filter((d) => !d.startsWith("2018"));
    expect(eventCoverageErrors(dates)).toEqual(["no published Event Summary in 2018 (Event coverage, Story 8.9)"]);
  });

  it("checks each period at its edges", () => {
    expect(EVENT_COVERAGE_WINDOWS.map((w) => [w.from, w.to])).toEqual([
      ["2018-01-01", "2018-12-31"],
      ["2021-09-01", "2022-03-31"],
      ["2023-06-01", "9999-12-31"],
    ]);
    const base = covered(20).filter((d) => d !== "2021-12-20");
    expect(eventCoverageErrors([...base, "2021-09-01"])).toEqual([]);
    expect(eventCoverageErrors([...base, "2022-03-31"])).toEqual([]);
    expect(eventCoverageErrors([...base, "2021-08-31"])).toEqual(["no published Event Summary between September 2021 and March 2022 (Event coverage, Story 8.9)"]);
    const before = ["2018-08-10", "2021-10-01", "2023-05-31", ...Array.from({ length: 17 }, (_, i) => `2019-02-${String(i + 1).padStart(2, "0")}`)];
    expect(eventCoverageErrors(before)).toEqual(["no published Event Summary from June 2023 on (Event coverage, Story 8.9)"]);
    expect(eventCoverageErrors([...before, "2023-06-01"])).toEqual([]);
  });

  it("check:launch prints the real published Event count and names the coverage problems exactly when there are any", () => {
    const expected = eventCoverageErrors(publishedEventDatesIn());
    const run = spawnSync(process.execPath, [CLI], { cwd: tmpdir(), encoding: "utf8", env: { ...process.env, EVENTS_DIR: "", LL_EVENTS_DIR: "" } });
    expect(run.stdout).toContain(`check-launch: ${publishedEventDatesIn().length} published Event Summaries (needs at least 20)`);
    for (const problem of expected) expect(run.stderr).toContain(problem);
    if (expected.length === 0) expect(run.stderr).not.toMatch(/published Event Summar/);
  });

  it("launchErrors() runs the rule when given an eventsDir: the fixture Events are too few", () => {
    const eventsDir = join(ROOT, "tests", "fixtures", "site-events", "events");
    const count = publishedEventDatesIn(eventsDir).length;
    expect(count).toBeGreaterThan(0);
    const errors = launchErrors({ ...NO_UPCOMING, contact: REAL, pagesDir: PUBLISHED, langs: ["tr", "en"], eventsDir });
    expect(errors).toContain(`published Event Summaries: ${count}, needs at least 20 (fact-check and language-review the drafts in src/content/events/)`);
    expect(errors).toContain("no published Event Summary in 2018 (Event coverage, Story 8.9)");
  });
});

// Story 8.11: the rest of the launch blockers, run by the CLI (launchErrors() only with `extended`).
describe("Story 8.11 launch checks", () => {
  let dir: string | undefined;
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  const FIXTURE_DATA = join(ROOT, "tests", "fixtures", "site-data");

  it("dataProblems(): the synthetic fixture data is complete; an empty data dir lists latest.json, the Rate files and the Outlook files", () => {
    const launchWithEvds = CURRENCIES.filter((c) => c.kind === "launch" && c.evdsSeries !== null);
    // The fixture has Rate files for every launch currency it uses; check only latest.json and Outlook there.
    expect(dataProblems(FIXTURE_DATA, CURRENCIES.filter((c) => c.outlook && c.evdsSeries === null))).toEqual([]);
    dir = mkdtempSync(join(tmpdir(), "check-launch-data-"));
    expect(dataProblems(dir)).toEqual([
      `${dir}/latest.json is missing: no Rates yet. Run the EVDS probe and the first backfill (LIVE STEP, docs/launch/go-live.md)`,
      `${dir}/rates/ has no Rate file for ${launchWithEvds.map((c) => c.code).join(", ")}: run the first backfill (\`npm run pipeline\`)`,
      `${dir}/derived/ has no Outlook backtest file for usd, eur, gbp, basket: the pipeline writes them after the backfill (NFR-L6)`,
    ]);
  });

  it("registryProblems(): names unverified EVDS series and pegs with no verifiedOn", () => {
    const usd = CURRENCIES.find((c) => c.code === "USD") as Currency;
    const jod = CURRENCIES.find((c) => c.code === "JOD") as Currency;
    const verified: Currency = { ...usd, evdsSeries: { code: "TP.DK.USD.A", unit: 1, verified: true } };
    expect(registryProblems([verified, jod])).toEqual(jod.peg?.verifiedOn ? [] : [expect.stringContaining("the JOD peg")]);
    const unconfirmedPeg: Currency = { ...jod, peg: { base: "USD", per: 0.709, verifiedOn: null } };
    const unverified: Currency = { ...usd, evdsSeries: { code: "TP.DK.USD.A", unit: 1, verified: false } };
    expect(registryProblems([unverified, unconfirmedPeg])).toEqual([
      "src/lib/currencies.ts: the EVDS series for USD are not confirmed by the live probe (`npm run probe:evds`, then set verified: true)",
      "src/lib/currencies.ts: the JOD peg has no verifiedOn date: re-verify it against its central bank and set verifiedOn (NFR-C6)",
    ]);
  });

  it("registryProblems(): the real registry still lists the OMR peg (verifiedOn null until re-verified)", () => {
    const omr = CURRENCIES.find((c) => c.code === "OMR");
    const problems = registryProblems();
    expect(problems.some((p) => p.includes("the OMR peg"))).toBe(omr?.peg?.verifiedOn === null);
  });

  it("markerAlertsProblems(): null and a malformed date block; a date passes", () => {
    expect(markerAlertsProblems(null)).toEqual([expect.stringContaining("MARKER_ALERTS_FROM is null: set it to the launch date")]);
    expect(markerAlertsProblems("2027-02-01")).toEqual([]);
    expect(markerAlertsProblems("1 Feb 2027")).toEqual(['pipeline/config.ts MARKER_ALERTS_FROM "1 Feb 2027" is not a YYYY-MM-DD date']);
  });

  it("legalReviewProblems(): names requiresLegal pages without legalReviewed; the fixture pages pass", () => {
    expect(legalReviewProblems(PUBLISHED)).toEqual([]);
    expect(legalReviewProblems(DEFAULT_PAGES_DIR)).toEqual(
      expect.arrayContaining([expect.stringContaining("privacy/meta.yaml: legalReviewed is not true"), expect.stringContaining("terms/meta.yaml: legalReviewed is not true")]),
    );
    dir = mkdtempSync(join(tmpdir(), "check-launch-"));
    cpSync(PUBLISHED, dir, { recursive: true });
    writeFileSync(join(dir, "terms", "meta.yaml"), "requiresLegal: true\nlegalReviewed: false\n");
    expect(legalReviewProblems(dir)).toEqual([
      `${dir}/terms/meta.yaml: legalReviewed is not true: a lawyer must review the terms page first (docs/launch/legal-signoff.md)`,
    ]);
  });

  it("checklistProblems(): one line per section of open items; blocked items; Monetization, go-live-tagged and check:launch items skipped", () => {
    const md = [
      "# Launch checklist",
      "- [ ] **Not in a section.** Status: ____",
      "## NFR-L1: the name is free",
      "- [x] **TÜRKPATENT, `LIRA LENS`.** Date: 2027-01-02 · Status: done",
      "- [ ] **WIPO.** Date: ____",
      "  · Status: ____",
      "- [x] **USPTO.** Result: conflict",
      "  Status: blocked",
      "- [ ] **NFR-L1 overall.** Status (done / blocked): ____",
      "## Automated gate",
      "- [ ] **`npm run check:launch` exits 0.** Date: ____",
      "## Monetization gate (PRD §7.2): stays off at launch",
      "- [ ] **Monetization gate passed (PRD §7.2).** Status: ____",
      "  - [ ] **AdSense account holder is 18+.** Status: ____",
      "## Go-live",
      "- [ ] **Deploy `main` to production (at or after go-live).** SHA: ____",
      "- [ ] **Field data**",
      "",
      "  once traffic exists (at or after go-live). Date: ____",
      "- [ ] Plain item without bold text that is long enough to be cut at eighty characters for the summary line here",
    ].join("\n");
    expect(checklistProblems(md)).toEqual([
      'docs/launch/checklist.md "NFR-L1: the name is free": "USPTO" is marked blocked',
      'docs/launch/checklist.md "(top)": 1 open item(s): Not in a section',
      'docs/launch/checklist.md "NFR-L1: the name is free": 2 open item(s): WIPO; NFR-L1 overall',
      'docs/launch/checklist.md "Go-live": 1 open item(s): Plain item without bold text that is long enough to be cut at eighty characters',
    ]);
    expect(checklistProblems("## Done\n- [x] **A.** Status: done\n")).toEqual([]);
    expect(checklistProblems("## S\n- [ ] **A.** Status: **blocked** (no adult holder)\n")).toEqual([
      'docs/launch/checklist.md "S": "A" is marked blocked',
      'docs/launch/checklist.md "S": 1 open item(s): A',
    ]);
  });

  it("checklistProblems(): the real checklist lists open items and never the Monetization gate", () => {
    const problems = checklistProblems(readFileSync(DEFAULT_CHECKLIST_FILE, "utf8"));
    expect(problems.length).toBeGreaterThan(0);
    expect(problems.some((p) => p.includes("Monetization gate"))).toBe(false);
    expect(problems.some((p) => p.includes("is marked blocked"))).toBe(false);
  });

  it("launchErrors() runs the extended checks only when given `extended`, after the older groups", () => {
    const base = { ...NO_UPCOMING, contact: REAL, pagesDir: PUBLISHED, langs: ["tr", "en"] as const };
    expect(launchErrors(base)).toEqual([]);
    const extended = { siteDataDir: FIXTURE_DATA, currencies: [] as Currency[], markerAlertsFrom: null, checklist: "## S\n- [ ] **A.**\n" };
    const groups = launchErrorGroups({ ...base, extended });
    expect(groups.map((g) => g.title)).toEqual([
      "Production domain and analytics (accounts, domain, Umami)",
      "İletişim contact details (Law 5651)",
      "Trust pages (review flags, [PLACEHOLDER] facts)",
      "Content (Upcoming notes, Event coverage)",
      "Legal review (docs/launch/legal-signoff.md)",
      "Data and pipeline (EVDS probe, backfill, pegs, alerts)",
      "Launch checklist (docs/launch/checklist.md: items you tick by hand)",
    ]);
    expect(launchErrors({ ...base, extended })).toEqual([
      expect.stringContaining("MARKER_ALERTS_FROM is null"),
      'docs/launch/checklist.md "S": 1 open item(s): A',
    ]);
    expect(launchErrors({ ...base, extended: { ...extended, markerAlertsFrom: "2027-02-01", checklist: null } })).toEqual(["docs/launch/checklist.md is missing"]);
  });

  it("launchNotes(): survey hidden, Learn series, AR/RU off and the street-rate Article", () => {
    expect(launchNotes({ surveyVerified: true, officialSeriesVerified: true, enabledLocales: ["tr", "en", "ar"], streetArticleLegalReviewed: true })).toEqual([]);
    const notes = launchNotes({ surveyVerified: false, officialSeriesVerified: false, enabledLocales: ["tr", "en"], streetArticleLegalReviewed: false });
    expect(notes).toHaveLength(4);
    expect(notes[0]).toMatch(/^NFR-L5: .*Survey Marker panel stays hidden/);
    expect(notes[2]).toContain("not applicable until enabled");
    expect(notes[3]).toMatch(/^NFR-L7: /);
  });

  it("the CLI prints grouped problems, every real blocker and the notes", () => {
    const run = spawnSync(process.execPath, [CLI], { cwd: tmpdir(), encoding: "utf8", env: { ...process.env, LL_PAGES_DIR: "", EVENTS_DIR: "", LL_EVENTS_DIR: "", LL_DATA_DIR: "", LL_CHECKLIST_FILE: "" } });
    expect(run.status).toBe(1);
    expect(run.stderr).toMatch(/^Launch checklist \(docs\/launch\/checklist\.md: items you tick by hand\): \d+$/m);
    for (const p of checklistProblems(readFileSync(DEFAULT_CHECKLIST_FILE, "utf8"))) expect(run.stderr).toContain(p);
    for (const p of registryProblems()) expect(run.stderr).toContain(p);
    for (const p of legalReviewProblems(DEFAULT_PAGES_DIR)) expect(run.stderr).toContain(p);
    expect(run.stdout).toContain("check-launch: note (not blocking):");
  });

  it("the CLI reads LL_CHECKLIST_FILE", () => {
    dir = mkdtempSync(join(tmpdir(), "check-launch-"));
    const file = join(dir, "checklist.md");
    writeFileSync(file, "## Only section\n- [ ] **The one open item.**\n");
    const run = spawnSync(process.execPath, [CLI], { cwd: tmpdir(), encoding: "utf8", env: { ...process.env, LL_CHECKLIST_FILE: file } });
    expect(run.stderr).toContain('docs/launch/checklist.md "Only section": 1 open item(s): The one open item');
  });
});
