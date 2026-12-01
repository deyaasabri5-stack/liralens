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
// AZN, SAR and AED stay single-record files and are not touched.
//
// Output: compact JSON, one record per line. Run: node tests/fixtures/generate-history.mjs
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const RATES_DIR = fileURLToPath(new URL("./site-data/rates/", import.meta.url));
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

for (const [code, records] of Object.entries(files)) {
  writeFileSync(`${RATES_DIR}${code}.json`, `[\n${records.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
  console.log(`${code}.json: ${records.length} records, ${records[0].date} … ${records.at(-1).date}`);
}
