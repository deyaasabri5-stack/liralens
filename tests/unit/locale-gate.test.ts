import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CONFIGURED_LOCALES, parseLocaleList, siteConfig } from "../../site.config";
import ar from "../../src/i18n/ar.json";
import en from "../../src/i18n/en.json";
import { fixtureAdsErrors, fixtureAnalyticsErrors, fixtureDonationsErrors, localeGateErrors, reviewText, type LocaleGateInput, type Messages } from "../../src/i18n/locale-gate";
import ru from "../../src/i18n/ru.json";
import tr from "../../src/i18n/tr.json";
import review from "../../src/i18n/ui-review.json";

const root = fileURLToPath(new URL("../..", import.meta.url));
const sha = (text: string) => createHash("sha256").update(text).digest("hex");
const fileHash = (lang: string) => sha(reviewText(readFileSync(join(root, "src", "i18n", `${lang}.json`), "utf8")));

const DICTS: Record<string, Messages> = { tr, en, ar, ru };
const realInput = (over: Partial<LocaleGateInput> = {}): LocaleGateInput => ({
  configured: ["tr", "en"],
  review: { ar: null, ru: null },
  dicts: DICTS,
  hashes: { ar: fileHash("ar"), ru: fileHash("ru") },
  ...over,
});

describe("locale gate (pure)", () => {
  it("passes on the real files and config: all four enabled, ar and ru Language-Reviewed", () => {
    expect(CONFIGURED_LOCALES).toEqual(["tr", "en", "ar", "ru"]);
    expect(review).toEqual({ ar: fileHash("ar"), ru: fileHash("ru") });
    expect(localeGateErrors(realInput({ configured: CONFIGURED_LOCALES, review }))).toEqual([]);
  });

  it("fails when ar is enabled but not Language-Reviewed", () => {
    expect(localeGateErrors(realInput({ configured: ["tr", "en", "ar"] }))).toEqual([
      'ar.json is not Language-Reviewed (src/i18n/ui-review.json "ar" is null), but ar is enabled in site.config.ts',
    ]);
  });

  it("lists every error together (ar and ru unreviewed, unknown code)", () => {
    const errors = localeGateErrors(realInput({ configured: ["tr", "en", "ar", "ru", "de"] }));
    expect(errors).toHaveLength(3);
    expect(errors.join("\n")).toMatch(/"de", which is not a known locale/);
    expect(errors.join("\n")).toMatch(/ar\.json is not Language-Reviewed/);
    expect(errors.join("\n")).toMatch(/ru\.json is not Language-Reviewed/);
  });

  it("passes when the recorded hash matches the file, fails once the file changes (stale review)", () => {
    const reviewed = { ar: fileHash("ar"), ru: null };
    expect(localeGateErrors(realInput({ configured: ["tr", "en", "ar"], review: reviewed }))).toEqual([]);
    const stale = { ar: sha("an older reviewed ar.json"), ru: null };
    expect(localeGateErrors(realInput({ configured: ["tr", "en", "ar"], review: stale }))).toEqual([
      "ar.json changed since its Language-Review (its SHA-256 no longer matches src/i18n/ui-review.json), but ar is enabled in site.config.ts",
    ]);
  });

  it("does not need a review for a disabled language", () => {
    expect(localeGateErrors(realInput({ review: { ar: sha("x"), ru: null } }))).toEqual([]);
  });

  it("fails on a malformed review record", () => {
    expect(localeGateErrors(realInput({ review: { ar: true, ru: null, fa: null } }))).toEqual([
      'src/i18n/ui-review.json: unexpected key "fa" (only ar, ru)',
      'src/i18n/ui-review.json: "ar" must be null or the lowercase SHA-256 hex of the reviewed ar.json',
    ]);
    expect(localeGateErrors(realInput({ review: [] }))).toEqual([
      'src/i18n/ui-review.json: not an object { "ar": null | sha256, "ru": null | sha256 }',
    ]);
  });

  it("fails naming the key and ar when en.json gains a key ar.json lacks (even while ar is disabled)", () => {
    const errors = localeGateErrors(realInput({ dicts: { ...DICTS, en: { ...en, "Home.newKey": "New" } } }));
    expect(errors).toContain('ar.json is missing key "Home.newKey"');
    expect(errors).toContain('ru.json is missing key "Home.newKey"');
    expect(errors).toContain('tr.json is missing key "Home.newKey"');
  });

  it("fails naming an extra key in ru.json and a dropped {date} placeholder", () => {
    const broken = { ...ru, "Extra.key": "x", "Stale.banner": "Курсы могут быть устаревшими." };
    expect(localeGateErrors(realInput({ dicts: { ...DICTS, ru: broken } }))).toEqual([
      'ru.json has key "Extra.key" that en.json lacks',
      'ru.json key "Stale.banner" has placeholders {} but en.json has {date}',
    ]);
  });

  it("fails when a known locale's dictionary is missing", () => {
    expect(localeGateErrors(realInput({ dicts: { tr, en, ar, ru: undefined } }))).toEqual(["ru: no src/i18n/ru.json dictionary"]);
  });

  it("fails when the fixture switch is set in a .env file for a Vite mode", () => {
    expect(localeGateErrors(realInput({ fixtureEnvFiles: { production: "ar", development: undefined } }))).toEqual([
      'PUBLIC_LL_FIXTURE_LOCALES is set in a .env file for Vite mode "production" ("ar"): it is test-only and must never be in .env, .env.local or .env.production',
    ]);
  });

  it("hashes the review text with CRLF normalised to LF", () => {
    expect(reviewText('{\r\n  "a": "b"\r\n}\r\n')).toBe('{\n  "a": "b"\n}\n');
  });

  it("fails whenever the fixture switch is set", () => {
    const errors = localeGateErrors(realInput({ fixtureEnv: "ar,ru" }));
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/PUBLIC_LL_FIXTURE_LOCALES is set \("ar,ru"\): it is test-only/);
    expect(localeGateErrors(realInput({ fixtureEnv: "" }))).toEqual([]);
  });
});

describe("Arabic and Russian labels", () => {
  it.each([
    ["ar", ar],
    ["ru", ru],
  ] as const)("%s.json uses calm wording: no exclamation marks", (_lang, dict) => {
    for (const [key, value] of Object.entries(dict)) expect(value, key).not.toMatch(/[!！¡]/);
  });

  it("keeps the Latin wordmark", () => {
    expect(ar["Site.name"]).toBe("Lira Lens");
    expect(ru["Site.name"]).toBe("Lira Lens");
  });
});

describe("fixture switch parsing", () => {
  const enabledInNode = (env: Record<string, string>) => {
    const base = { ...process.env };
    delete base.PUBLIC_LL_FIXTURE_LOCALES;
    const res = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", 'const m = await import("./site.config.ts"); console.log(JSON.stringify(m.siteConfig.locales.enabled));'],
      { cwd: root, env: { ...base, ...env }, encoding: "utf8" },
    );
    expect(res.stderr).toBe("");
    return JSON.parse(res.stdout);
  };

  it("reads process.env in plain Node (no import.meta.env)", () => {
    expect(enabledInNode({ PUBLIC_LL_FIXTURE_LOCALES: "ar,ru" })).toEqual(["tr", "en", "ar", "ru"]);
    expect(enabledInNode({})).toEqual(["tr", "en", "ar", "ru"]);
  });

  it("parses a comma list, trimming and dropping empties", () => {
    expect(parseLocaleList(" ar, ru ,,")).toEqual(["ar", "ru"]);
    expect(parseLocaleList(undefined)).toEqual([]);
  });

  it("is off under Vitest, so the effective list is the configured one", () => {
    expect(siteConfig.locales.enabled).toEqual(CONFIGURED_LOCALES);
  });
});

describe("fixtureAnalyticsErrors (Story 8.2)", () => {
  it("passes when the switch is unset or empty", () => {
    expect(fixtureAnalyticsErrors(undefined)).toEqual([]);
    expect(fixtureAnalyticsErrors(" ", { production: undefined, development: "" })).toEqual([]);
  });

  it("fails for any value, from the environment or a .env file", () => {
    expect(fixtureAnalyticsErrors("umami")).toEqual([
      'PUBLIC_LL_FIXTURE_ANALYTICS is set ("umami"): it is test-only (playwright.config.ts FIXTURE_ENV) and must never be set for npm run lint or npm run build',
    ]);
    expect(fixtureAnalyticsErrors(undefined, { development: "umami" })).toEqual([
      'PUBLIC_LL_FIXTURE_ANALYTICS is set in a .env file for Vite mode "development" ("umami"): it is test-only and must never be in .env, .env.local or .env.development',
    ]);
  });
});

describe("fixtureAdsErrors and fixtureDonationsErrors (Story 8.3, D1)", () => {
  it("passes when unset or blank", () => {
    expect(fixtureAdsErrors(undefined)).toEqual([]);
    expect(fixtureDonationsErrors(" ", { production: undefined, development: "" })).toEqual([]);
  });

  it("fails on any value, from the environment or a .env file, naming its own switch", () => {
    expect(fixtureAdsErrors("on")).toEqual([
      'PUBLIC_LL_FIXTURE_ADS is set ("on"): it is test-only (playwright.config.ts FIXTURE_ENV) and must never be set for npm run lint or npm run build',
    ]);
    expect(fixtureDonationsErrors(undefined, { production: "on" })).toEqual([
      'PUBLIC_LL_FIXTURE_DONATIONS is set in a .env file for Vite mode "production" ("on"): it is test-only and must never be in .env, .env.local or .env.production',
    ]);
  });
});

describe("scripts/check-locales.ts", () => {
  const run = (env: Record<string, string> = {}) => {
    const base = { ...process.env };
    delete base.PUBLIC_LL_FIXTURE_LOCALES;
    delete base.PUBLIC_LL_FIXTURE_ANALYTICS;
    delete base.PUBLIC_LL_FIXTURE_ADS;
    delete base.PUBLIC_LL_FIXTURE_DONATIONS;
    return spawnSync(process.execPath, [join(root, "scripts", "check-locales.ts")], {
      cwd: root,
      env: { ...base, ...env },
      encoding: "utf8",
    });
  };

  it("passes on the real files", () => {
    const res = run();
    expect(res.stderr).toBe("");
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("check-locales: ok");
  });

  it("exits 1 naming ar.json when ar is enabled without a review", () => {
    const dir = mkdtempSync(join(tmpdir(), "ll-locales-"));
    try {
      const file = join(dir, "ui-review.json");
      writeFileSync(file, JSON.stringify({ ar: null, ru: null }));
      const res = run({ LOCALES_CONFIGURED: "tr,en,ar", LOCALES_REVIEW_FILE: file });
      expect(res.status).toBe(1);
      expect(res.stderr).toContain("ar.json is not Language-Reviewed");
      expect(res.stderr).not.toContain("ru.json");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("exits 1 on a stale review hash and passes on a matching one", () => {
    const dir = mkdtempSync(join(tmpdir(), "ll-locales-"));
    try {
      const file = join(dir, "ui-review.json");
      writeFileSync(file, JSON.stringify({ ar: sha("old"), ru: null }));
      const stale = run({ LOCALES_CONFIGURED: "tr,en,ar", LOCALES_REVIEW_FILE: file });
      expect(stale.status).toBe(1);
      expect(stale.stderr).toContain("ar.json changed since its Language-Review");
      writeFileSync(file, JSON.stringify({ ar: fileHash("ar"), ru: null }));
      expect(run({ LOCALES_CONFIGURED: "tr,en,ar", LOCALES_REVIEW_FILE: file }).status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("exits 1 naming the key and locale when ar.json lacks a key en.json has", () => {
    const dir = mkdtempSync(join(tmpdir(), "ll-locales-"));
    try {
      for (const [lang, dict] of Object.entries(DICTS)) writeFileSync(join(dir, `${lang}.json`), JSON.stringify(dict));
      writeFileSync(join(dir, "en.json"), JSON.stringify({ ...en, "Home.newKey": "New" }));
      writeFileSync(join(dir, "tr.json"), JSON.stringify({ ...tr, "Home.newKey": "Yeni" }));
      writeFileSync(join(dir, "ru.json"), JSON.stringify({ ...ru, "Home.newKey": "Новое" }));
      writeFileSync(join(dir, "ui-review.json"), JSON.stringify({ ar: null, ru: null }));
      const res = run({ LOCALES_I18N_DIR: dir, LOCALES_CONFIGURED: "tr,en" });
      expect(res.status).toBe(1);
      expect(res.stderr).toContain('ar.json is missing key "Home.newKey"');
      expect(res.stderr).not.toContain("ru.json");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("accepts a CRLF checkout of a reviewed ar.json (same hash as LF)", () => {
    const dir = mkdtempSync(join(tmpdir(), "ll-locales-"));
    try {
      for (const lang of ["tr", "en", "ru"]) writeFileSync(join(dir, `${lang}.json`), readFileSync(join(root, "src", "i18n", `${lang}.json`)));
      const lf = readFileSync(join(root, "src", "i18n", "ar.json"), "utf8");
      writeFileSync(join(dir, "ar.json"), lf.replace(/\n/g, "\r\n"));
      writeFileSync(join(dir, "ui-review.json"), JSON.stringify({ ar: fileHash("ar"), ru: null }));
      const res = run({ LOCALES_I18N_DIR: dir, LOCALES_CONFIGURED: "tr,en,ar" });
      expect(res.stderr).toBe("");
      expect(res.status).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("still runs every other check when a dictionary is not valid JSON", () => {
    const dir = mkdtempSync(join(tmpdir(), "ll-locales-"));
    try {
      for (const [lang, dict] of Object.entries(DICTS)) writeFileSync(join(dir, `${lang}.json`), JSON.stringify(dict));
      writeFileSync(join(dir, "ru.json"), "{ not json");
      writeFileSync(join(dir, "ui-review.json"), JSON.stringify({ ar: null, ru: null }));
      const res = run({ LOCALES_I18N_DIR: dir, LOCALES_CONFIGURED: "tr,en,ar,de", PUBLIC_LL_FIXTURE_LOCALES: "ar" });
      expect(res.status).toBe(1);
      expect(res.stderr).toContain("ru.json: cannot be read as JSON");
      expect(res.stderr).toContain("ru: no src/i18n/ru.json dictionary");
      expect(res.stderr).toContain('"de", which is not a known locale');
      expect(res.stderr).toContain("ar.json is not Language-Reviewed");
      expect(res.stderr).toContain("PUBLIC_LL_FIXTURE_LOCALES is set");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("exits 1 when PUBLIC_LL_FIXTURE_LOCALES is in a .env file", () => {
    for (const name of [".env", ".env.production", ".env.local"]) {
      const dir = mkdtempSync(join(tmpdir(), "ll-locales-env-"));
      try {
        writeFileSync(join(dir, name), "PUBLIC_LL_FIXTURE_LOCALES=ar,ru\n");
        const res = run({ LOCALES_ENV_DIR: dir });
        expect(res.status, name).toBe(1);
        expect(res.stderr, name).toContain('PUBLIC_LL_FIXTURE_LOCALES is set in a .env file for Vite mode "production"');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it("exits 1 on an unknown code and when the fixture switch is set", () => {
    const unknown = run({ LOCALES_CONFIGURED: "tr,en,de" });
    expect(unknown.status).toBe(1);
    expect(unknown.stderr).toContain('"de", which is not a known locale');
    const fixture = run({ PUBLIC_LL_FIXTURE_LOCALES: "ar,ru" });
    expect(fixture.status).toBe(1);
    expect(fixture.stderr).toContain("PUBLIC_LL_FIXTURE_LOCALES is set");
  });

  it("exits 1 when PUBLIC_LL_FIXTURE_ANALYTICS is set, in the environment or a .env file (Story 8.2, D2)", () => {
    const res = run({ PUBLIC_LL_FIXTURE_ANALYTICS: "umami" });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('PUBLIC_LL_FIXTURE_ANALYTICS is set ("umami"): it is test-only');
    for (const name of [".env", ".env.production"]) {
      const dir = mkdtempSync(join(tmpdir(), "ll-analytics-env-"));
      try {
        writeFileSync(join(dir, name), "PUBLIC_LL_FIXTURE_ANALYTICS=umami\n");
        const fromFile = run({ LOCALES_ENV_DIR: dir });
        expect(fromFile.status, name).toBe(1);
        expect(fromFile.stderr, name).toContain('PUBLIC_LL_FIXTURE_ANALYTICS is set in a .env file for Vite mode "production"');
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it("exits 1 when PUBLIC_LL_FIXTURE_ADS or PUBLIC_LL_FIXTURE_DONATIONS is set, in the environment or a .env file (Story 8.3, D1)", () => {
    for (const name of ["PUBLIC_LL_FIXTURE_ADS", "PUBLIC_LL_FIXTURE_DONATIONS"]) {
      const res = run({ [name]: "on" });
      expect(res.status, name).toBe(1);
      expect(res.stderr, name).toContain(`${name} is set ("on"): it is test-only`);
      const dir = mkdtempSync(join(tmpdir(), "ll-monetization-env-"));
      try {
        writeFileSync(join(dir, ".env"), `${name}=on\n`);
        const fromFile = run({ LOCALES_ENV_DIR: dir });
        expect(fromFile.status, name).toBe(1);
        expect(fromFile.stderr, name).toContain(`${name} is set in a .env file for Vite mode "production"`);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it("runs in npm run lint and npm run build", () => {
    const { scripts } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
    expect(scripts.lint).toContain("node scripts/check-locales.ts");
    expect(scripts.build).toContain("node scripts/check-locales.ts");
  });
});
