import { fileURLToPath } from "node:url";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { convertibleCurrencies } from "../../src/lib/currencies";
import { loadSiteData } from "../../src/lib/data/load";
import { inlineSlice, type InlineSlice } from "../../src/lib/data/slice";
import { staleBannerTexts } from "../../src/lib/stale-view";

// Render tests for StaleBanner.astro and InlineSlice.astro (Story 1.16): the build-time states.

const { default: StaleBanner } = await import("../../src/components/StaleBanner.astro");
const { default: InlineSlice } = await import("../../src/components/InlineSlice.astro");

const fixtureData = loadSiteData(fileURLToPath(new URL("../fixtures/site-data", import.meta.url)));
const codes = convertibleCurrencies().map((c) => c.code);
const homeSlice = inlineSlice(fixtureData, codes);
const usdSlice = inlineSlice(fixtureData, ["USD"]);
const basketSlice = inlineSlice(fixtureData, ["BASKET"]);
/** Today's real build: calendars, no rates. */
const realSlice = inlineSlice(loadSiteData("data"), codes);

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

describe("StaleBanner.astro", () => {
  it("fresh at build: an empty role=status container, no banner", async () => {
    const html = await render({ lang: "en", slice: usdSlice, pairs: ["USD/TRY"], now: MONDAY_MORNING });
    expect(containerTag(html)).toContain('role="status"');
    expect(live(html)).not.toContain('class="stale-banner"');
    expect(text(live(html))).toBe("");
  });

  it("stale at build (EN): visible banner with icon and date, no live role", async () => {
    const html = await render({ lang: "en", slice: usdSlice, pairs: ["USD/TRY"], now: WEDNESDAY_LATE });
    expect(containerTag(html)).not.toContain("role=");
    const banner = live(html);
    expect(banner).toMatch(/<p class="stale-banner" data-stale-date="2026-11-27">/);
    expect(banner).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(text(banner)).toBe("Rates may be out of date. Latest official rate: 27 Nov 2026.");
    expect(banner).not.toMatch(/<button/);
  });

  it("the Lira Basket page (Story 5.1): stale at build shows the Basket's own Rate Date; fresh shows nothing", async () => {
    expect(Object.keys(basketSlice.latest)).toEqual(["BASKET/TRY"]);
    const stale = live(await render({ lang: "en", slice: basketSlice, pairs: ["BASKET/TRY"], now: WEDNESDAY_LATE }));
    expect(stale).toMatch(/<p class="stale-banner" data-stale-date="2026-11-27">/);
    expect(text(stale)).toBe("Rates may be out of date. Latest official rate: 27 Nov 2026.");
    const fresh = live(await render({ lang: "en", slice: basketSlice, pairs: ["BASKET/TRY"], now: MONDAY_MORNING }));
    expect(fresh).not.toContain('class="stale-banner"');
  });

  it("follow=converter (Home): the container is a status region even when built stale", async () => {
    const html = await render({ lang: "en", slice: homeSlice, pairs: ["USD/TRY"], follow: "converter", now: WEDNESDAY_LATE });
    expect(containerTag(html)).toContain('role="status"');
    expect(live(html)).toContain('class="stale-banner"');
  });

  it("Home (Story 1.17): fixed pairs are judged with the Converter's pair and carried for the browser", async () => {
    // Mon 30 Nov 17:00: USD/TRY (27 Nov) is fresh, SAR/TRY (26 Nov) is stale.
    const at = ist("2026-11-30T17:00:00");
    const fresh = await render({ lang: "en", slice: homeSlice, pairs: ["USD/TRY"], fixedPairs: ["USD/TRY"], follow: "converter", now: at });
    expect(containerTag(fresh)).toContain('data-fixed-pairs="USD/TRY"');
    expect(live(fresh)).not.toContain('class="stale-banner"');
    const stale = await render({ lang: "en", slice: homeSlice, pairs: ["USD/TRY"], fixedPairs: ["SAR/TRY"], follow: "converter", now: at });
    expect(text(live(stale))).toBe("Rates may be out of date. Latest official rate: 26 Nov 2026.");
    // Without a fixed pair (no USD/TRY Rate) there is no attribute; without follow, fixed pairs are ignored.
    const none = await render({ lang: "en", slice: realSlice, pairs: ["USD/TRY"], fixedPairs: [], follow: "converter", now: at });
    expect(containerTag(none)).not.toContain("data-fixed-pairs");
    const ignored = await render({ lang: "en", slice: homeSlice, pairs: ["USD/TRY"], fixedPairs: ["SAR/TRY"], now: at });
    expect(containerTag(ignored)).not.toContain("data-fixed-pairs");
    expect(live(ignored)).not.toContain('class="stale-banner"');
  });

  it("stale at build (TR): Turkish text and date", async () => {
    const html = await render({ lang: "tr", slice: usdSlice, pairs: ["USD/TRY"], now: WEDNESDAY_LATE });
    expect(text(live(html))).toBe("Kurlar güncel olmayabilir. En son resmî kur: 27 Kasım 2026.");
  });

  it("names the oldest stale date of several displayed pairs", async () => {
    const html = await render({ lang: "en", slice: homeSlice, pairs: ["EUR/TRY", "SAR/TRY"], now: ist("2026-12-01T17:00:00") });
    expect(text(live(html))).toBe("Rates may be out of date. Latest official rate: 26 Nov 2026.");
  });

  it("no data (today's real build): no banner, nothing to say", async () => {
    const html = await render({ lang: "en", slice: realSlice, pairs: ["USD/TRY"], follow: "converter", now: WEDNESDAY_LATE });
    expect(containerTag(html)).toContain('role="status"');
    expect(live(html)).not.toContain('class="stale-banner"');
    expect(containerTag(html)).toContain("data-texts=\"{}\"");
  });

  it("a pair with no meta entry never triggers the banner", async () => {
    const html = await render({ lang: "en", slice: homeSlice, pairs: ["KZT/TRY"], now: WEDNESDAY_LATE });
    expect(live(html)).not.toContain('class="stale-banner"');
  });

  it("a calendar gap at build gives the fresh default (the build does not fail)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const html = await render({ lang: "en", slice: usdSlice, pairs: ["USD/TRY"], now: ist("2029-01-03T17:00:00") });
      expect(containerTag(html)).toContain('role="status"');
      expect(live(html)).not.toContain('class="stale-banner"');
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it("carries the displayed pairs, the follow mode and a text for every possible date", async () => {
    const html = await render({ lang: "en", slice: homeSlice, pairs: ["USD/TRY"], follow: "converter", now: MONDAY_MORNING });
    const tag = containerTag(html);
    expect(tag).toContain('data-pairs="USD/TRY"');
    expect(tag).toContain('data-follow="converter"');
    expect(staleBannerTexts("en", homeSlice)).toEqual({
      "2026-11-27": "Rates may be out of date. Latest official rate: 27 Nov 2026.",
      "2026-11-26": "Rates may be out of date. Latest official rate: 26 Nov 2026.",
      "2026-10-27": "Rates may be out of date. Latest official rate: 27 Oct 2026.",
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
