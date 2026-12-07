#!/usr/bin/env node
// Currency-name check (Story 7.1), run by `npm run lint` and `npm run build`. Runs
// currencyNameErrors (src/i18n/currency-name-checks.ts) on src/i18n/currency-names.json, the review
// record src/i18n/currency-names-review.json, the registry (src/lib/currencies.ts) and
// siteConfig.locales.enabled: every registry code needs a non-empty native/tr/en/ar/ru name, neither
// file may list an unknown code, and an enabled `ar`/`ru` needs every name in its reviewed record, with the current text.
// All errors are collected; any error exits 1.
//
// CURRENCY_NAMES_FILE and CURRENCY_NAMES_REVIEW_FILE override the two files, and
// CURRENCY_NAMES_ENABLED_LOCALES (comma-separated, e.g. "tr,en,ar") the enabled locales (tests use them).
import { readFileSync } from "node:fs";
import { siteConfig } from "../site.config.ts";
import { currencyNameErrors } from "../src/i18n/currency-name-checks.ts";
import { CURRENCIES } from "../src/lib/currencies.ts";

const namesFile = process.env.CURRENCY_NAMES_FILE || "src/i18n/currency-names.json";
const reviewFile = process.env.CURRENCY_NAMES_REVIEW_FILE || "src/i18n/currency-names-review.json";

const enabled: readonly string[] = process.env.CURRENCY_NAMES_ENABLED_LOCALES
  ? process.env.CURRENCY_NAMES_ENABLED_LOCALES.split(",").map((l) => l.trim()).filter((l) => l !== "")
  : siteConfig.locales.enabled;
const errors: string[] = [];

function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    errors.push(`${file}: cannot be read as JSON (${(e as Error).message})`);
    return undefined;
  }
}

const names = readJson(namesFile);
const review = readJson(reviewFile);
if (errors.length === 0) {
  errors.push(
    ...currencyNameErrors(
      names,
      review,
      CURRENCIES.map((c) => c.code),
      enabled,
    ),
  );
}

if (errors.length > 0) {
  console.error(`check-currency-names: ${errors.length} problem(s)`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log("check-currency-names: ok");
