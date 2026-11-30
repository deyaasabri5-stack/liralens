import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runPipeline } from "../../pipeline/run";
import { CURRENCIES } from "../../src/lib/currencies";
import { fixtureFetch, snapshot, tempDir } from "./pipeline-helpers";

// Uses the real registry: until the live probe runs, every EVDS series is `verified: false`.
const root = fileURLToPath(new URL("../..", import.meta.url));
const anyUnverified = CURRENCIES.some((c) => c.evdsSeries && !c.evdsSeries.verified);

describe.runIf(anyUnverified)("pipeline with unverified EVDS series", () => {
  it("refuses before any fetch, with a clear message, and exits non-zero", async () => {
    const dir = tempDir();
    const f = fixtureFetch();
    const out: string[] = [];
    const code = await runPipeline(
      { EVDS_KEY: "TESTKEY123" },
      { fetch: f.fetch, now: () => new Date(), dataDir: dir, log: (s) => out.push(s), error: (s) => out.push(s) },
    );
    expect(code).not.toBe(0);
    expect(f.calls).toHaveLength(0);
    expect(out.join("\n")).toMatch(/is not verified yet/);
    expect(out.join("\n")).toMatch(/refusing to run/);
    expect(readdirSync(dir)).toEqual([]);
  });

  it("`npm run pipeline` exits non-zero and leaves data/ unchanged", () => {
    const before = snapshot(join(root, "data"), { dirs: true });
    const res = spawnSync(process.execPath, ["pipeline/run.ts"], {
      cwd: root,
      env: { ...process.env, EVDS_KEY: "" },
      encoding: "utf8",
    });
    expect(res.status).not.toBe(0);
    expect(res.stderr).toMatch(/not verified yet/);
    expect(snapshot(join(root, "data"), { dirs: true })).toEqual(before);
  });
});
