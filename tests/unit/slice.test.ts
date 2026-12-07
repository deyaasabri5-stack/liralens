import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { quotedCurrencies, convertibleCurrencies } from "../../src/lib/currencies";
import { loadSiteData, type SiteData } from "../../src/lib/data/load";
import { LatestFile, MetaFile } from "../../src/lib/data/schemas";
import { inlineSlice, sliceJson } from "../../src/lib/data/slice";

const FIXTURE = fileURLToPath(new URL("../fixtures/site-data", import.meta.url));
const fixture = loadSiteData(FIXTURE);

describe("inlineSlice()", () => {
  it("keeps only the latest Rate for the requested pairs, and the meta for those pairs", () => {
    const slice = inlineSlice(fixture, ["TRY", "USD", "SAR", "KZT"]);
    expect(Object.keys(slice.latest)).toEqual(["USD/TRY", "SAR/TRY"]);
    expect(slice.latest["USD/TRY"]).toEqual(fixture.latest["USD/TRY"]!.latest);
    expect(JSON.stringify(slice)).not.toContain('"previous"');
    expect(slice.meta).toEqual({
      generatedAt: fixture.meta!.generatedAt,
      pairs: { "USD/TRY": { TCMB_EVDS: "2026-11-27" }, "SAR/TRY": { TCMB_EVDS: "2026-11-26" } },
    });
    expect(MetaFile.safeParse(slice.meta).success).toBe(true);
  });

  it("carries both holiday calendars, whole", () => {
    const slice = inlineSlice(fixture, ["USD"]);
    expect(fixture.calendars).not.toBeNull();
    expect(slice.calendars).toEqual(fixture.calendars);
    expect(Object.keys(slice.calendars!)).toEqual(["TCMB_EVDS", "ECB"]);
  });

  it("is empty with null meta when there is no data (today's real build)", () => {
    const empty: SiteData = { latest: {}, meta: null, calendars: null };
    expect(inlineSlice(empty, convertibleCurrencies().map((c) => c.code))).toEqual({ latest: {}, meta: null, calendars: null });
    // The real data/ always has both calendars, so every real page can re-judge freshness.
    expect(inlineSlice(loadSiteData("data"), ["USD"]).calendars).not.toBeNull();
  });

  it("all 13 launch pairs plus both calendars stay within the 20 KB gzip inline-data budget", () => {
    // Fill every Launch Currency the fixture lacks with a copy of a fixture Rate (worst case: all present).
    const template = fixture.latest["GBP/TRY"]!;
    const latest: LatestFile = { ...fixture.latest };
    const pairs: MetaFile["pairs"] = { ...fixture.meta!.pairs };
    for (const c of quotedCurrencies()) {
      const pair = `${c.code}/TRY`;
      latest[pair] ??= {
        latest: { ...template.latest, pair },
        previous: template.previous && { ...template.previous, pair },
      };
      pairs[pair] ??= { TCMB_EVDS: "2026-11-27", ECB: "2026-11-27" };
    }
    const slice = inlineSlice(
      { latest, meta: { ...fixture.meta!, pairs }, calendars: fixture.calendars },
      convertibleCurrencies().map((c) => c.code),
    );
    expect(Object.keys(slice.latest)).toHaveLength(13);
    expect(slice.calendars).not.toBeNull();
    expect(gzipSync(sliceJson(slice)).length).toBeLessThanOrEqual(20 * 1024);
  });
});

describe("sliceJson()", () => {
  it("escapes < so a value can never close the script element", () => {
    const slice = inlineSlice(fixture, ["USD"]);
    const hostile = { ...slice, meta: { generatedAt: "x</script><script>alert(1)</script>", pairs: {} } };
    const json = sliceJson(hostile);
    expect(json).not.toContain("<");
    expect(JSON.parse(json)).toEqual(hostile);
  });
});
