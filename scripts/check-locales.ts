#!/usr/bin/env node
// Locale enablement gate (Story 7.2), run by `npm run lint` and `npm run build`. Runs
// localeGateErrors (src/i18n/locale-gate.ts) on site.config.ts's configured locales (before any
// fixture switch), the review record src/i18n/ui-review.json, every UI dictionary
// (src/i18n/{tr,en,ar,ru}.json) and the SHA-256 of ar.json and ru.json (text with CRLF normalised to
// LF, so a Windows checkout hashes the same). It fails when:
// - any dictionary's keys or {placeholders} differ from en.json (enabled or not), naming locale and key;
// - site.config.ts enables `ar`/`ru` while its review hash is null or no longer matches the file;
// - site.config.ts enables an unknown code;
// - PUBLIC_LL_FIXTURE_LOCALES is set (it is test-only: playwright.config.ts FIXTURE_ENV), in the
//   environment or in a .env* file Vite would load in production or development mode;
// - PUBLIC_LL_FIXTURE_ANALYTICS is set the same way (Story 8.2: also test-only, fixtureAnalyticsErrors);
// - PUBLIC_LL_FIXTURE_ADS or PUBLIC_LL_FIXTURE_DONATIONS is set the same way (Story 8.3, D1).
// All errors are collected; any error exits 1. A dictionary that cannot be parsed counts as missing,
// and the other checks still run.
//
// LOCALES_CONFIGURED (comma-separated, e.g. "tr,en,ar") overrides the configured locales,
// LOCALES_REVIEW_FILE the review record, LOCALES_I18N_DIR the dictionary directory and
// LOCALES_ENV_DIR the directory searched for .env files (default: the working directory). Tests use them.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { loadEnv } from "vite";
import { CONFIGURED_LOCALES, FIXTURE_ADS_ENV, FIXTURE_ANALYTICS_ENV, FIXTURE_DONATIONS_ENV, FIXTURE_LOCALES_ENV, LOCALE_CODES, parseLocaleList } from "../site.config.ts";
import { REVIEWED_UI_LANGS, fixtureAnalyticsErrors, fixtureSwitchErrors, localeGateErrors, reviewText, type Messages } from "../src/i18n/locale-gate.ts";

const i18nDir = process.env.LOCALES_I18N_DIR || "src/i18n";
const reviewFile = process.env.LOCALES_REVIEW_FILE || join(i18nDir, "ui-review.json");
const envDir = process.env.LOCALES_ENV_DIR || process.cwd();
const configured: readonly string[] =
  process.env.LOCALES_CONFIGURED !== undefined ? parseLocaleList(process.env.LOCALES_CONFIGURED) : CONFIGURED_LOCALES;

const errors: string[] = [];

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    errors.push(`${file}: cannot be read as JSON (${(e as Error).message})`);
    return undefined;
  }
}

const dicts: Record<string, Messages | undefined> = {};
for (const code of LOCALE_CODES) {
  const file = join(i18nDir, `${code}.json`);
  const parsed = existsSync(file) ? readJson(file) : undefined;
  dicts[code] = typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Messages) : undefined;
}

const hashes: Record<string, string | undefined> = {};
for (const lang of REVIEWED_UI_LANGS) {
  const file = join(i18nDir, `${lang}.json`);
  if (existsSync(file)) hashes[lang] = createHash("sha256").update(reviewText(readFileSync(file, "utf8"))).digest("hex");
}

// What Vite would load from .env files only: the environment variable is set aside for the call
// (loadEnv also returns environment values), so each source is reported once.
const fromEnvironment = process.env[FIXTURE_LOCALES_ENV];
const analyticsFromEnvironment = process.env[FIXTURE_ANALYTICS_ENV];
// Story 8.3 (D1): the ads and donations switches, checked the same way.
const MONETIZATION_SWITCHES = [FIXTURE_ADS_ENV, FIXTURE_DONATIONS_ENV] as const;
const monetizationFromEnvironment: Record<string, string | undefined> = {};
for (const name of MONETIZATION_SWITCHES) monetizationFromEnvironment[name] = process.env[name];
delete process.env[FIXTURE_LOCALES_ENV];
delete process.env[FIXTURE_ANALYTICS_ENV];
for (const name of MONETIZATION_SWITCHES) delete process.env[name];
const fixtureEnvFiles: Record<string, string | undefined> = {};
const analyticsEnvFiles: Record<string, string | undefined> = {};
const monetizationEnvFiles: Record<string, Record<string, string | undefined>> = {};
for (const name of MONETIZATION_SWITCHES) monetizationEnvFiles[name] = {};
for (const mode of ["production", "development"]) {
  const loaded = loadEnv(mode, envDir, "PUBLIC_");
  fixtureEnvFiles[mode] = loaded[FIXTURE_LOCALES_ENV];
  analyticsEnvFiles[mode] = loaded[FIXTURE_ANALYTICS_ENV];
  for (const name of MONETIZATION_SWITCHES) monetizationEnvFiles[name][mode] = loaded[name];
}
if (fromEnvironment !== undefined) process.env[FIXTURE_LOCALES_ENV] = fromEnvironment;
if (analyticsFromEnvironment !== undefined) process.env[FIXTURE_ANALYTICS_ENV] = analyticsFromEnvironment;
for (const name of MONETIZATION_SWITCHES) {
  const value = monetizationFromEnvironment[name];
  if (value !== undefined) process.env[name] = value;
}

const review = existsSync(reviewFile) ? readJson(reviewFile) : (errors.push(`${reviewFile}: missing`), undefined);
errors.push(...localeGateErrors({ configured, review, dicts, hashes, fixtureEnv: fromEnvironment, fixtureEnvFiles }));
errors.push(...fixtureAnalyticsErrors(analyticsFromEnvironment, analyticsEnvFiles));
for (const name of MONETIZATION_SWITCHES) {
  errors.push(...fixtureSwitchErrors(name, monetizationFromEnvironment[name], monetizationEnvFiles[name]));
}

if (errors.length > 0) {
  console.error(`check-locales: ${errors.length} problem(s)`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("check-locales: ok");
