#!/usr/bin/env node
// Generates the synthetic rate history in tests/fixtures/site-data/rates/ (Story 2.1).
// SYNTHETIC VALUES, NEVER REAL RATES. Deterministic: the same output on every run.
//
// - USD/TRY, EUR/TRY, GBP/TRY: one Rate every weekday (Mon–Fri) from 2005-01-03 to 2026-11-25,
//   then the two existing records for 26 and 27 Nov 2026 unchanged.
//   USD/TRY has a 10-weekday outage (2015-03-02 … 2015-03-13) to test the line break.
//   GBP/TRY history is TCMB EVDS direct; its last two records stay ECB-derived (mixed sources).
// - JOD/TRY: derived from the USD/TRY history and the 0.709 peg, every weekday from 2023-06-01,
//   then its two existing records.
// - BASKET/TRY (Story 5.1): the Lira Basket, derived from the USD/TRY and EUR/TRY files above with
//   the real `deriveBasket()` and registry weights (so it shares the USD outage), values rounded to
//   6 decimals like the pipeline. Its latest/previous Rates are also written into latest.json and
//   meta.json (after GBP/TRY, registry order); the rest of those two files is not touched.
// AZN, SAR and AED stay single-record files and are not touched.
//
// Output: compact JSON, one record per line. Run: node tests/fixtures/generate-history.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { deriveBasket } from "../../src/lib/analytics/derive.ts";
import { BASKET_CODE } from "../../src/lib/currencies.ts";
import { VALUE_DECIMALS } from "../../src/lib/data/constants.ts";

const RATES_DIR = fileURLToPath(new URL("./site-data/rates/", import.meta.url));
const SITE_DATA = fileURLToPath(new URL("./site-data/", import.meta.url));
const DAY_MS = 86_400_000;
const START = "2005-01-03";
const LAST_HISTORY = "2026-11-25";
const USD_OUTAGE = ["2015-03-02", "2015-03-13"];
const JOD_START = "2023-06-01";
const JOD_PEG = 0.709;

/** Days since 1970-01-01 of an ISO date, by UTC arithmetic. */
const dayNumber = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / DAY_MS;
};
const isoOf = (day) => new Date(day * DAY_MS).toISOString().slice(0, 10);
/** 0 = Sunday … 6 = Saturday (1970-01-01 was a Thursday). */
const weekday = (day) => (((day + 4) % 7) + 7) % 7;

function weekdays(from, to) {
  const out = [];
  for (let day = dayNumber(from); day <= dayNumber(to); day++) {
    const w = weekday(day);
    if (w >= 1 && w <= 5) out.push(isoOf(day));
  }
  return out;
}

/** A smooth synthetic curve from `startValue` (2005-01-03) to about `endValue` (2026-11-26), with a gentle wave. */
function curve(startValue, endValue, phase) {
  const d0 = dayNumber(START);
  const span = dayNumber("2026-11-26") - d0;
  const k = Math.log(endValue / startValue) / span;
  return (iso) => {
    const t = dayNumber(iso) - d0;
    const wave = 1 + 0.03 * Math.sin(t / 97 + phase) * Math.min(1, t / 400);
    return Math.round(startValue * Math.exp(k * t) * wave * 10_000) / 10_000;
  };
}

const usdValue = curve(1.35, 34.0, 0);
const eurValue = curve(1.82, 37.5, 1.3);
const gbpValue = curve(2.6, 44.0, 2.1);

const evds = (pair, series, valueOf) => (date) => ({ pair, date, value: valueOf(date), source: "TCMB_EVDS", method: "direct", series });

const TAIL = {
  USD: [
    { pair: "USD/TRY", date: "2026-11-26", value: 34.0, source: "TCMB_EVDS", method: "direct", series: "TP.DK.USD.A" },
    { pair: "USD/TRY", date: "2026-11-27", value: 34.714, source: "TCMB_EVDS", method: "direct", series: "TP.DK.USD.A" },
  ],
  EUR: [
    { pair: "EUR/TRY", date: "2026-11-26", value: 37.5, source: "TCMB_EVDS", method: "direct", series: "TP.DK.EUR.A" },
    { pair: "EUR/TRY", date: "2026-11-27", value: 37.5, source: "TCMB_EVDS", method: "direct", series: "TP.DK.EUR.A" },
  ],
  GBP: [
    { pair: "GBP/TRY", date: "2026-11-26", value: 44.0, source: "ECB", method: "derived", inputs: ["ECB:EUR/GBP", "ECB:EUR/TRY"] },
    { pair: "GBP/TRY", date: "2026-11-27", value: 43.0, source: "ECB", method: "derived", inputs: ["ECB:EUR/GBP", "ECB:EUR/TRY"] },
  ],
  JOD: [
    { pair: "JOD/TRY", date: "2026-11-26", value: 47.9548660085, source: "TCMB_EVDS", method: "derived", inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"] },
    { pair: "JOD/TRY", date: "2026-11-27", value: 48.9619181946, source: "TCMB_EVDS", method: "derived", inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"] },
  ],
};

const all = weekdays(START, LAST_HISTORY);
const inOutage = (d) => d >= USD_OUTAGE[0] && d <= USD_OUTAGE[1];

const files = {
  USD: [...all.filter((d) => !inOutage(d)).map(evds("USD/TRY", "TP.DK.USD.A", usdValue)), ...TAIL.USD],
  EUR: [...all.map(evds("EUR/TRY", "TP.DK.EUR.A", eurValue)), ...TAIL.EUR],
  GBP: [...all.map(evds("GBP/TRY", "TP.DK.GBP.A", gbpValue)), ...TAIL.GBP],
  JOD: [
    ...weekdays(JOD_START, LAST_HISTORY).map((date) => ({
      pair: "JOD/TRY",
      date,
      value: Math.round((usdValue(date) / JOD_PEG) * 10_000_000_000) / 10_000_000_000,
      source: "TCMB_EVDS",
      method: "derived",
      inputs: ["TCMB_EVDS:USD/TRY", "peg:JOD"],
    })),
    ...TAIL.JOD,
  ],
};

files[BASKET_CODE] = deriveBasket({ USD: files.USD, EUR: files.EUR })
  .filter((r) => r.date >= START)
  .map((r) => ({ ...r, value: Number(r.value.toFixed(VALUE_DECIMALS)) }));

for (const [code, records] of Object.entries(files)) {
  writeFileSync(`${RATES_DIR}${code}.json`, `[\n${records.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
  console.log(`${code}.json: ${records.length} records, ${records[0].date} … ${records.at(-1).date}`);
}

/**
 * Puts `"BASKET/TRY": value` (2-space JSON) into the top-level object text `text`, right before the
 * `"JOD/TRY"` key (after GBP/TRY, registry order), replacing any earlier BASKET/TRY entry. Text-level
 * so the rest of the hand-written file keeps its exact bytes.
 */
function withBasketEntry(text, value) {
  const key = `"${BASKET_CODE}/TRY"`;
  const block = `  ${key}: ${JSON.stringify(value, null, 2).split("\n").join("\n  ")},\n`;
  const existing = new RegExp(`  ${key.replace("/", "\\/")}: \\{[\\s\\S]*?\\n  \\},\\n`);
  const cleaned = text.replace(existing, "");
  const at = cleaned.indexOf('  "JOD/TRY": {');
  if (at < 0) throw new Error("no JOD/TRY entry to insert BASKET/TRY before");
  return cleaned.slice(0, at) + block + cleaned.slice(at);
}

const basket = files[BASKET_CODE];
const latestPath = `${SITE_DATA}latest.json`;
writeFileSync(latestPath, withBasketEntry(readFileSync(latestPath, "utf8"), { latest: basket.at(-1), previous: basket.at(-2) }));
const metaPath = `${SITE_DATA}meta.json`;
const metaText = readFileSync(metaPath, "utf8");
const pairsAt = metaText.indexOf('  "pairs": {\n');
const pairsText = metaText.slice(pairsAt + '  "pairs": '.length).replace(/\n}\n$/, "\n");
const pairsIndented = pairsText.split("\n").map((l) => l.replace(/^  /, "")).join("\n");
const newPairs = withBasketEntry(pairsIndented, { TCMB_EVDS: basket.at(-1).date }).split("\n").map((l, i) => (i === 0 || l === "" ? l : `  ${l}`)).join("\n");
writeFileSync(metaPath, `${metaText.slice(0, pairsAt)}  "pairs": ${newPairs.replace(/\n$/, "")}\n}\n`);
console.log(`latest.json, meta.json: ${BASKET_CODE}/TRY ${basket.at(-2).date} → ${basket.at(-1).date}`);
