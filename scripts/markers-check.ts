#!/usr/bin/env node
// Marker coverage report (Story 2.12), `npm run markers:check`. Reads derived/large-moves.json from
// the data directory and the published Events, then prints every Large Move with the Event that
// explains it (or "no Event") and, per period, the published Events, Large Moves and explained
// moves (src/lib/analytics/coverage.ts). Events that cannot be read are printed as warnings.
//
// Unexplained moves never fail the script. A missing large-moves file prints a note and the
// per-period Event counts (exit 0); a large-moves file that is not valid exits 1, naming the file.
//
// LL_DATA_DIR overrides the data directory (default data); EVENTS_DIR the events directory
// (default src/content/events).
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readPublishedEvents } from "../pipeline/events.ts";
import { coverageReport, formatCoverageReport } from "../src/lib/analytics/coverage.ts";
import { dataDir, parseDataFile } from "../src/lib/data/load.ts";
import type { LargeMovesFile } from "../src/lib/data/schemas.ts";

const REL = "derived/large-moves.json";
const file = join(dataDir(), ...REL.split("/"));

let moves: LargeMovesFile = [];
if (existsSync(file)) {
  try {
    moves = parseDataFile(REL, readFileSync(file, "utf8"), file) as LargeMovesFile;
  } catch (err) {
    console.error(`markers:check: ${(err as Error).message}`);
    process.exit(1);
  }
} else {
  console.log(`markers:check: no Large Moves yet (${file} does not exist)`);
}

const { events, problems } = readPublishedEvents(process.env.EVENTS_DIR || "src/content/events");
for (const p of problems) console.warn(`markers:check: warning: ${p}`);
for (const line of formatCoverageReport(coverageReport(moves, events))) console.log(line);
