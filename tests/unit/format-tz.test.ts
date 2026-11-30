import { spawnSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

// Each zone runs in its own Node process, because the process time zone is fixed at startup.
const formatModule = pathToFileURL(fileURLToPath(new URL("../../src/i18n/format.ts", import.meta.url))).href;
const SCRIPT = `
const { formatRateDate } = await import(process.argv[1]);
const out = {};
for (const lang of ["tr", "en", "ar", "ru"]) out[lang] = ["2026-11-29", "2026-01-01", "2026-12-31"].map((d) => formatRateDate(d, lang));
process.stdout.write(JSON.stringify({ offset: new Date(Date.UTC(2026, 10, 29)).getTimezoneOffset(), out }));
`;

/** The formatted dates under `tz`, after checking the child process really ran in that zone. */
function datesIn(tz: string, offsetMinutes: number): Record<string, string[]> {
  const res = spawnSync(process.execPath, ["--input-type=module", "-e", SCRIPT, formatModule], {
    env: { ...process.env, TZ: tz },
    encoding: "utf8",
  });
  expect(res.status, res.stderr).toBe(0);
  const { offset, out } = JSON.parse(res.stdout);
  expect(offset, tz).toBe(offsetMinutes);
  return out;
}

describe("formatRateDate in different visitor time zones", () => {
  it("gives the same text under America/Los_Angeles, Asia/Tokyo, the UTC+14 and UTC\u221212 extremes, and UTC", () => {
    const la = datesIn("America/Los_Angeles", 480);
    expect(datesIn("Asia/Tokyo", -540)).toEqual(la);
    expect(datesIn("Pacific/Kiritimati", -840)).toEqual(la);
    expect(datesIn("Etc/GMT+12", 720)).toEqual(la);
    expect(datesIn("UTC", 0)).toEqual(la);
    expect(la.tr?.[0]).toBe("29 Kasım 2026");
    expect(la.en).toEqual(["29 Nov 2026", "1 Jan 2026", "31 Dec 2026"]);
  });
});
