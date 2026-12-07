#!/usr/bin/env node
// Generates the synthetic Outlook files in tests/fixtures/site-data/derived/ (Story 5.4).
// SYNTHETIC VALUES, NEVER REAL RATES. Deterministic: the same output on every run.
//
// For every registry entry with `outlook: true` (registry order), runs the real `buildOutlook()`
// (src/lib/analytics/outlook.ts, with BAND_CONFIG) on the fixture history
// tests/fixtures/site-data/rates/{CODE}.json and the fixture calendar/tcmb.json, and writes
// derived/outlook-{code}.json (2-space JSON, like the pipeline), validated with `OutlookFile`.
//
// One documented synthetic override (the synthetic history never yields a period below the held
// threshold, so nothing would be held otherwise), applied to each entry of `HELD`: that pair's
// horizon, period of the reported run, has its hits lowered to just below `heldBelow`,
// `passed: false`, and the horizon's status set to "held". Its retry run is kept as built. The
// entries are GBP/TRY 60 trading days "2021" (Story 5.4: caution + held) and EUR/TRY 20 trading
// days "2021" (Story 5.6: the 20 → 5 fallback), and all three BASKET/TRY horizons (5 and 20 "2021",
// 60 "2018"), so the fixture build has one all-held Outlook page (user decision 2026-12-07: the
// all-held explanation text). See tests/fixtures/site-data/README.md.
//
// Run after generate-history.mjs: node tests/fixtures/generate-outlook.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BAND_CONFIG, buildOutlook } from "../../src/lib/analytics/outlook.ts";
import { launchCurrencies } from "../../src/lib/currencies.ts";
import { OutlookFile } from "../../src/lib/data/schemas.ts";

const SITE_DATA = fileURLToPath(new URL("./site-data/", import.meta.url));
const readJson = (rel) => JSON.parse(readFileSync(`${SITE_DATA}${rel}`, "utf8"));

/** The held overrides: pair code, horizon days and period id. */
const HELD = [
  { code: "GBP", days: 60, period: "2021" },
  { code: "EUR", days: 20, period: "2021" },
  { code: "BASKET", days: 5, period: "2021" },
  { code: "BASKET", days: 20, period: "2021" },
  { code: "BASKET", days: 60, period: "2018" },
];

/** `outlook` with the held override `held` applied to its `held.days` horizon. */
function withHeldOverride(outlook, held) {
  if (!outlook.horizons.some((h) => h.days === held.days)) throw new Error(`held override: ${held.code} has no ${held.days}-day horizon`);
  return {
    ...outlook,
    horizons: outlook.horizons.map((h) => {
      if (h.days !== held.days) return h;
      if (!h.hitRate.some((p) => p.period === held.period)) throw new Error(`held override: ${held.code} ${held.days}d has no period ${held.period}`);
      const hitRate = h.hitRate.map((p) => {
        if (p.period !== held.period) return p;
        // The largest hit count whose rate is strictly below heldBelow.
        const hits = Math.ceil((BAND_CONFIG.hitRate.heldBelow / 100) * p.tested) - 1;
        if (hits < 0 || p.tested === 0) throw new Error(`held override: period ${p.period} has no tests`);
        return { ...p, hits, hitRate: (hits / p.tested) * 100, passed: false };
      });
      return { ...h, hitRate, status: "held" };
    }),
  };
}

const calendar = readJson("calendar/tcmb.json");
for (const c of launchCurrencies().filter((cur) => cur.outlook)) {
  const series = readJson(`rates/${c.code}.json`);
  let outlook = buildOutlook(series, calendar);
  if (outlook === null) throw new Error(`${c.code}: no EVDS record, no Outlook`);
  for (const held of HELD.filter((o) => o.code === c.code)) outlook = withHeldOverride(outlook, held);
  const checked = OutlookFile.safeParse(outlook);
  if (!checked.success) throw new Error(`${c.code}: invalid Outlook file: ${checked.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  const name = `derived/outlook-${c.code.toLowerCase()}.json`;
  writeFileSync(`${SITE_DATA}${name}`, `${JSON.stringify(outlook, null, 2)}\n`);
  const summary = outlook.horizons
    .map((h) => `${h.days}d ${h.status} (${h.window}${h.retry ? `, retry ${h.retry.window}` : ""})`)
    .join(", ");
  console.log(`${name}: as of ${outlook.asOf}: ${summary}`);
}
