import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { convertibleCurrencies } from "../../src/lib/currencies";
import { loadSiteData } from "../../src/lib/data/load";
import { inlineSlice } from "../../src/lib/data/slice";
import { displayedRateDate, rateDateState } from "../../src/lib/rate-date-state";
import { buildRateDateState, pairMetasFor, rateDateText, rateDateTexts, staleBannerText } from "../../src/lib/stale-view";

// The Rate Date line's state (Story 1.16 follow-up, approved 2026-12-08): the fresh line, the warning,
// or nothing, judged with the same rule at build (buildRateDateState) and in the browser (rateDateState).

const fixtureData = loadSiteData(fileURLToPath(new URL("../fixtures/site-data", import.meta.url)));
const slice = inlineSlice(fixtureData, convertibleCurrencies().map((c) => c.code));
/** A build with no rates yet (calendars only): a temp data dir holding a copy of data/calendar. */
function noRatesDataDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "lira-no-rates-"));
  cpSync("data/calendar", join(dir, "calendar"), { recursive: true });
  return dir;
}
const realSlice = inlineSlice(loadSiteData(noRatesDataDir()), convertibleCurrencies().map((c) => c.code));
const calendars = slice.calendars!;
const metas = (...pairs: string[]) => pairMetasFor(slice, pairs);

/** Istanbul is UTC+3 all year. */
const ist = (local: string) => new Date(`${local}+03:00`);
const MONDAY_MORNING = ist("2026-11-30T09:00:00");
const MONDAY_LATE = ist("2026-11-30T17:00:00");
const WEDNESDAY_LATE = ist("2026-12-02T17:00:00");

describe("displayedRateDate", () => {
  it("is the oldest source-in-use Rate Date of the displayed pairs", () => {
    expect(displayedRateDate(metas("USD/TRY"))).toBe("2026-11-27");
    expect(displayedRateDate(metas("USD/TRY", "SAR/TRY"))).toBe("2026-11-26");
    expect(displayedRateDate([{ TCMB_EVDS: "2026-11-20", ECB: "2026-11-27" }])).toBe("2026-11-27");
  });

  it("ignores pairs with no Rate, and is null when none has one", () => {
    expect(displayedRateDate(metas("KZT/TRY", "USD/TRY"))).toBe("2026-11-27");
    expect(displayedRateDate(metas("KZT/TRY"))).toBeNull();
    expect(displayedRateDate([undefined, null, {}])).toBeNull();
    expect(displayedRateDate([])).toBeNull();
  });
});

describe("rateDateState", () => {
  it("fresh: the quiet line names the displayed Rate Date", () => {
    expect(rateDateState(metas("USD/TRY"), calendars, MONDAY_MORNING)).toEqual({ kind: "fresh", date: "2026-11-27" });
  });

  it("stale: the warning names the stale Rate Date", () => {
    expect(rateDateState(metas("USD/TRY"), calendars, WEDNESDAY_LATE)).toEqual({ kind: "stale", date: "2026-11-27" });
  });

  it("with several pairs, the oldest stale Rate Date is named", () => {
    expect(rateDateState(metas("EUR/TRY", "SAR/TRY"), calendars, ist("2026-12-01T17:00:00"))).toEqual({ kind: "stale", date: "2026-11-26" });
    // Mon 17:00: USD/TRY (27 Nov) is fresh, SAR/TRY (26 Nov) is stale: the warning wins.
    expect(rateDateState(metas("USD/TRY", "SAR/TRY"), calendars, MONDAY_LATE)).toEqual({ kind: "stale", date: "2026-11-26" });
  });

  it("a pair with no Rate shows nothing, even late on a Wednesday", () => {
    expect(rateDateState(metas("KZT/TRY"), calendars, WEDNESDAY_LATE)).toBeNull();
    // Home: the Converter's KZT/TRY has no Rate, the fixed USD/TRY does.
    expect(rateDateState(metas("USD/TRY", "KZT/TRY"), calendars, MONDAY_MORNING)).toEqual({ kind: "fresh", date: "2026-11-27" });
  });

  it("throws on a calendar gap, so the browser keeps the build-time state", () => {
    expect(() => rateDateState(metas("USD/TRY"), calendars, ist("2029-01-03T17:00:00"))).toThrow();
  });
});

describe("buildRateDateState", () => {
  it("judges like rateDateState", () => {
    expect(buildRateDateState(slice, ["USD/TRY"], MONDAY_MORNING)).toEqual({ kind: "fresh", date: "2026-11-27" });
    expect(buildRateDateState(slice, ["AED/TRY"], MONDAY_MORNING)).toEqual({ kind: "stale", date: "2026-10-27" });
    expect(buildRateDateState(slice, ["KZT/TRY"], WEDNESDAY_LATE)).toBeNull();
  });

  it("a build with no rates yet: nothing, so no empty box and no number", () => {
    expect(buildRateDateState(realSlice, ["USD/TRY"], WEDNESDAY_LATE)).toBeNull();
    expect(buildRateDateState({ ...slice, meta: null }, ["USD/TRY"], WEDNESDAY_LATE)).toBeNull();
  });

  it("with no calendars, or a judge error, gives the fresh default", () => {
    expect(buildRateDateState({ ...slice, calendars: null }, ["USD/TRY"], WEDNESDAY_LATE)).toEqual({ kind: "fresh", date: "2026-11-27" });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(buildRateDateState(slice, ["USD/TRY"], ist("2029-01-03T17:00:00"))).toEqual({ kind: "fresh", date: "2026-11-27" });
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });
});

describe("Rate Date line texts", () => {
  it("the fresh text is the warning's last sentence, in every language", () => {
    for (const lang of ["tr", "en", "ar", "ru"] as const) {
      const fresh = rateDateText(lang, "2026-11-27");
      expect(staleBannerText(lang, "2026-11-27").endsWith(fresh), lang).toBe(true);
      expect(fresh.length).toBeLessThan(staleBannerText(lang, "2026-11-27").length);
    }
    expect(rateDateText("en", "2026-11-27")).toBe("Latest official rate: 27 Nov 2026.");
    expect(rateDateText("tr", "2026-11-27")).toBe("En son resmî kur: 27 Kasım 2026.");
  });

  it("has a text for every date the browser could name", () => {
    expect(Object.keys(rateDateTexts("en", slice)).sort()).toEqual(["2026-10-27", "2026-11-26", "2026-11-27"]);
    expect(rateDateTexts("en", realSlice)).toEqual({});
  });
});
