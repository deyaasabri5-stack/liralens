#!/usr/bin/env node
// `npm run check:live`: fails when the live site does not serve the committed rates (data/latest.json).
// The data-refresh workflow runs it last, so a deploy that silently stops (as from 2026-12-11) turns the
// run red and GitHub emails the owner. It retries, because the CDN can lag a few minutes behind a deploy.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { siteConfig } from "../site.config.ts";

interface Options {
  readonly origin: string;
  readonly committed: string;
  readonly attempts?: number;
  readonly waitMs?: number;
  readonly fetchImpl?: typeof fetch;
}

/** `null` when the live file equals the committed one, else why not (after the last attempt). */
export async function liveProblem({ origin, committed, attempts = 6, waitMs = 60_000, fetchImpl = fetch }: Options): Promise<string | null> {
  let problem = "";
  for (let n = 1; n <= attempts; n += 1) {
    const url = `${origin}/data/latest.json?check=${Date.now()}`;
    try {
      const res = await fetchImpl(url, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
      if (!res.ok) problem = `${origin}/data/latest.json answered HTTP ${res.status}`;
      else if ((await res.text()) === committed) return null;
      else problem = `${origin}/data/latest.json is not the committed data/latest.json: the last deploy did not reach the site`;
    } catch (error) {
      problem = `${origin}/data/latest.json could not be read: ${error instanceof Error ? error.message : String(error)}`;
    }
    if (n < attempts) await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  return problem;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const committed = readFileSync(new URL("../data/latest.json", import.meta.url), "utf8");
  const problem = await liveProblem({ origin: siteConfig.siteUrl, committed });
  if (problem === null) console.log("check-live: ok (the live site serves the committed rates)");
  else {
    console.error(`check-live: ${problem}`);
    process.exitCode = 1;
  }
}
