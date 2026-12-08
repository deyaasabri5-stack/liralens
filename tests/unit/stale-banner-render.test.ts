import { cpSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { convertibleCurrencies } from "../../src/lib/currencies";
import { loadSiteData } from "../../src/lib/data/load";
import { inlineSlice, type InlineSlice } from "../../src/lib/data/slice";
import { rateDateTexts, staleBannerTexts } from "../../src/lib/stale-view";

// Render tests for StaleBanner.astro and InlineSlice.astro (Story 1.16): the build-time states of the
// Rate Date line (fresh line, warning, or nothing; approved 2026-12-08).

const { default: StaleBanner } = await import("../../src/components/StaleBanner.astro");
const { default: InlineSlice } = await import("../../src/components/InlineSlice.astro");

const fixtureData = loadSiteData(fileURLToPath(new URL("../fixtures/site-data", import.meta.url)));
const codes = convertibleCurrencies().map((c) => c.code);
const homeSlice = inlineSlice(fixtureData, codes);
const usdSlice = inlineSlice(fixtureData, ["USD"]);
const basketSlice = inlineSlice(fixtureData, ["BASKET"]);
/** A build with no rates yet (calendars only): a temp data dir holding a copy of data/calendar. */
function noRatesDataDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "lira-no-rates-"));
  cpSync("data/calendar", join(dir, "calendar"), { recursive: true });
  return dir;
}
/** A build before the first EVDS backfill: calendars, no rates. */
const realSlice = inlineSlice(loadSiteData(noRatesDataDir()), codes);

/** Istanbul is UTC+3 all year. */
const ist = (local: string) => new Date(`${local}+03:00`);
const MONDAY_MORNING = ist("2026-11-30T09:00:00");
const WEDNESDAY_LATE = ist("2026-12-02T17:00:00");

let container: AstroContainer;
beforeAll(async () => {
  container = await AstroContainer.create();
});

const render = (props: {
  lang: "tr" | "en";
  slice: InlineSlice;
  pairs: string[];
  follow?: "converter";
  fixedPairs?: string[];
  now: Date;
}) =>
  container.renderToString(StaleBanner, { props, request: new Request(`http://localhost/${props.lang}/`) });

/** The opening tag of the banner container. */
const containerTag = (html: string) => /<div[^>]*data-stale-banner[^>]*>/.exec(html)?.[0] ?? "";
/** The HTML outside the inert <template>. */
const live = (html: string) => html.replace(/<template[\s\S]*?<\/template>/g, "");
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
/** The opening tag of the Rate Date line (outside the template), or "". */
const lineTag = (html: string) => /<p class="rate-date[^"]*"[^>]*>/.exec(live(html))?.[0] ?? "";
/** The opening tag of the warning text span (outside the template), or "". */
const staleSpanTag = (html: string) => /<span[^>]*data-stale-text[^>]*>/.exec(live(html))?.[0] ?? "";
/** The reserved text (data-reserve) of the line's body, decoded. */
const reserve = (html: string) =>
  (/<span class="rate-date__body" data-reserve="([^"]*)"/.exec(live(html))?.[1] ?? "").replace(/&#39;/g, "'").replace(/&amp;/g, "&");

const EN_FRESH_27_NOV = "Latest official rate: 27 Nov 2026.";
const EN_STALE_27_NOV = "Rates may be out of date. Latest official rate: 27 Nov 2026.";

describe("StaleBanner.astro (Rate Date line)", () => {
  it("fresh at build: a quiet Rate Date line, the warning span empty and a status region", async () => {
    const html = await render({ lang: "en", slice: usdSlice, pairs: ["USD/TRY"], now: MONDAY_MORNING });
    expect(containerTag(html)).not.toContain("role=");
    expect(lineTag(html)).toBe('<p class="rate-date" data-rate-date="2026-11-27">');
    expect(text(live(html))).toBe(EN_FRESH_27_NOV);
    expect(staleSpanTag(html)).toContain('role="status"');
    expect(live(html)).toMatch(/<span class="rate-date__text" data-stale-text role="status"><\/span>/);
    // The line reserves the warning's size, so turning stale in the browser moves nothing.
    expect(reserve(html)).toBe(EN_STALE_27_NOV);
    expect(live(html)).toMatch(/<svg[^>]*icon--calendar[^>]*aria-hidden="true"/);
  });

  it("stale at build (EN): the same line in the warning style, with icon and date, no live role", async () => {
    const html = await render({ lang: "en", slice: usdSlice, pairs: ["USD/TRY"], now: WEDNESDAY_LATE });
    expect(lineTag(html)).toBe('<p class="rate-date stale-banner" data-rate-date="2026-11-27" data-stale-date="2026-11-27">');
    expect(staleSpanTag(html)).not.toContain("role=");
    expect(live(html)).toMatch(/<svg[^>]*icon--warning[^>]*aria-hidden="true"/);
    expect(text(live(html))).toBe(EN_STALE_27_NOV);
    expect(live(html)).toMatch(/<span class="rate-date__text" data-fresh-text><\/span>/);
    expect(reserve(html)).toBe(EN_STALE_27_NOV);
    expect(live(html)).not.toMatch(/<button/);
  });

  it("the Lira Basket page (Story 5.1): stale at build names the Basket's own Rate Date; fresh shows the quiet line", async () => {
    expect(Object.keys(basketSlice.latest)).toEqual(["BASKET/TRY"]);
    const stale = await render({ lang: "en", slice: basketSlice, pairs: ["BASKET/TRY"], now: WEDNESDAY_LATE });
    expect(lineTag(stale)).toContain('data-stale-date="2026-11-27"');
    expect(text(live(stale))).toBe(EN_STALE_27_NOV);
    const fresh = await render({ lang: "en", slice: basketSlice, pairs: ["BASKET/TRY"], now: MONDAY_MORNING });
    expect(lineTag(fresh)).not.toContain("stale-banner");
    expect(text(live(fresh))).toBe(EN_FRESH_27_NOV);
  });

  it("follow=converter (Home): the warning span is a status region even when built stale", async () => {
    const html = await render({ lang: "en", slice: homeSlice, pairs: ["USD/TRY"], follow: "converter", now: WEDNESDAY_LATE });
    expect(staleSpanTag(html)).toContain('role="status"');
    expect(lineTag(html)).toContain("stale-banner");
  });

  it("Home (Story 1.17): fixed pairs are judged with the Converter's pair and carried for the browser", async () => {
    // Mon 30 Nov 17:00: USD/TRY (27 Nov) is fresh, SAR/TRY (26 Nov) is stale.
    const at = ist("2026-11-30T17:00:00");
    const fresh = await render({ lang: "en", slice: homeSlice, pairs: ["USD/TRY"], fixedPairs: ["USD/TRY"], follow: "converter", now: at });
    expect(containerTag(fresh)).toContain('data-fixed-pairs="USD/TRY"');
    expect(lineTag(fresh)).not.toContain("stale-banner");
    expect(text(live(fresh))).toBe(EN_FRESH_27_NOV);
    const stale = await render({ lang: "en", slice: homeSlice, pairs: ["USD/TRY"], fixedPairs: ["SAR/TRY"], follow: "converter", now: at });
    expect(text(live(stale))).toBe("Rates may be out of date. Latest official rate: 26 Nov 2026.");
    // Without a fixed pair (no USD/TRY Rate) there is no attribute; without follow, fixed pairs are ignored.
    const none = await render({ lang: "en", slice: realSlice, pairs: ["USD/TRY"], fixedPairs: [], follow: "converter", now: at });
    expect(containerTag(none)).not.toContain("data-fixed-pairs");
    const ignored = await render({ lang: "en", slice: homeSlice, pairs: ["USD/TRY"], fixedPairs: ["SAR/TRY"], now: at });
    expect(containerTag(ignored)).not.toContain("data-fixed-pairs");
    expect(lineTag(ignored)).not.toContain("stale-banner");
  });

  it("TR: Turkish texts and dates, fresh and stale", async () => {
    const stale = await render({ lang: "tr", slice: usdSlice, pairs: ["USD/TRY"], now: WEDNESDAY_LATE });
    expect(text(live(stale))).toBe("Kurlar güncel olmayabilir. En son resmî kur: 27 Kasım 2026.");
    const fresh = await render({ lang: "tr", slice: usdSlice, pairs: ["USD/TRY"], now: MONDAY_MORNING });
    expect(text(live(fresh))).toBe("En son resmî kur: 27 Kasım 2026.");
    expect(reserve(fresh)).toBe("Kurlar güncel olmayabilir. En son resmî kur: 27 Kasım 2026.");
  });

  it("names the oldest stale date of several displayed pairs; fresh, the oldest Rate Date", async () => {
    const stale = await render({ lang: "en", slice: homeSlice, pairs: ["EUR/TRY", "SAR/TRY"], now: ist("2026-12-01T17:00:00") });
    expect(text(live(stale))).toBe("Rates may be out of date. Latest official rate: 26 Nov 2026.");
    const fresh = await render({ lang: "en", slice: homeSlice, pairs: ["EUR/TRY", "SAR/TRY"], now: MONDAY_MORNING });
    expect(text(live(fresh))).toBe("Latest official rate: 26 Nov 2026.");
  });

  it("no data (a build before the first backfill): no line at all, no empty box and no number", async () => {
    const html = await render({ lang: "en", slice: realSlice, pairs: ["USD/TRY"], follow: "converter", now: WEDNESDAY_LATE });
    expect(live(html)).not.toContain("rate-date");
    expect(text(live(html))).toBe("");
    expect(containerTag(html)).toContain('data-texts="{}"');
    expect(containerTag(html)).toContain('data-fresh-texts="{}"');
  });

  it("a pair with no meta entry never shows the line", async () => {
    const html = await render({ lang: "en", slice: homeSlice, pairs: ["KZT/TRY"], now: WEDNESDAY_LATE });
    expect(live(html)).not.toContain("rate-date");
  });

  it("a calendar gap at build gives the fresh default (the build does not fail)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const html = await render({ lang: "en", slice: usdSlice, pairs: ["USD/TRY"], now: ist("2029-01-03T17:00:00") });
      expect(lineTag(html)).toBe('<p class="rate-date" data-rate-date="2026-11-27">');
      expect(text(live(html))).toBe(EN_FRESH_27_NOV);
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it("carries the displayed pairs, the follow mode and both texts for every possible date", async () => {
    const html = await render({ lang: "en", slice: homeSlice, pairs: ["USD/TRY"], follow: "converter", now: MONDAY_MORNING });
    const tag = containerTag(html);
    expect(tag).toContain('data-pairs="USD/TRY"');
    expect(tag).toContain('data-follow="converter"');
    expect(staleBannerTexts("en", homeSlice)).toEqual({
      "2026-11-27": EN_STALE_27_NOV,
      "2026-11-26": "Rates may be out of date. Latest official rate: 26 Nov 2026.",
      "2026-10-27": "Rates may be out of date. Latest official rate: 27 Oct 2026.",
    });
    expect(rateDateTexts("en", homeSlice)).toEqual({
      "2026-11-27": EN_FRESH_27_NOV,
      "2026-11-26": "Latest official rate: 26 Nov 2026.",
      "2026-10-27": "Latest official rate: 27 Oct 2026.",
    });
    expect(html).toMatch(/<template data-stale-template>/);
  });
});

describe("InlineSlice.astro", () => {
  it("renders one non-executable JSON element with the whole slice, < escaped", async () => {
    const html = await container.renderToString(InlineSlice, { props: { slice: homeSlice } });
    const m = /<script type="application\/json" data-inline-slice>([\s\S]*?)<\/script>/.exec(html);
    expect(m).not.toBeNull();
    expect(JSON.parse(m![1]!)).toEqual(homeSlice);
    expect(homeSlice.calendars).not.toBeNull();
  });
});
