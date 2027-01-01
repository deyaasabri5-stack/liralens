import { afterEach, describe, expect, it, vi } from "vitest";
import { RANGES } from "../../src/components/charts/range";
import { CURRENCIES } from "../../src/lib/currencies";
import {
  aboutContactPath,
  aboutPath,
  aheadPath,
  CHART_RANGES,
  privacyPath,
  sourcesPath,
  termsPath,
  alternatePath,
  liveAlternateHref,
  currenciesPath,
  currencyPath,
  currencyPathPrefix,
  eventPath,
  learnIndexPath,
  learnPath,
  eventsPath,
  homePath,
  homeSectionLinks,
  pathLocale,
  largeMovesDataPath,
  outlookPath,
  ratesDataPath,
  seriesDataPath,
  SERIES_IDS,
  BASKET_SLUG,
} from "../../src/lib/routes";
import { homeTeasers } from "../../src/lib/home";
import { SeriesId } from "../../src/lib/data/schemas";
import type { Locale } from "../../site.config";

// These cases need a two-language site (or a disabled language).
vi.mock("../../site.config", async () => (await import("../helpers/two-locales")).twoLocales());

describe("routes", () => {
  it("builds Outlook paths only for outlook: true codes (Story 5.5)", () => {
    expect(outlookPath("en", "USD")).toBe("/en/outlook/usd/");
    expect(outlookPath("tr", "eur")).toBe("/tr/outlook/eur/");
    expect(outlookPath("en", "GBP")).toBe("/en/outlook/gbp/");
    expect(outlookPath("tr", "BASKET")).toBe(`/tr/outlook/${BASKET_SLUG}/`);
    expect(outlookPath("en", "basket")).toBe("/en/outlook/basket/");
    for (const c of CURRENCIES) {
      if (c.outlook) expect(outlookPath("en", c.code)).toBe(`/en/outlook/${c.code.toLowerCase()}/`);
      else expect(() => outlookPath("en", c.code)).toThrow(/outlook: true/);
    }
    expect(() => outlookPath("en", "JPY")).toThrow(/outlook: true/);
    expect(() => outlookPath("en", "XYZ")).toThrow(/outlook: true/);
    expect(() => outlookPath("ar" as Locale, "USD")).toThrow();
  });

  it("builds the trust page paths (Story 3.1)", () => {
    expect(aboutPath("tr")).toBe("/tr/about/");
    expect(aboutPath("en")).toBe("/en/about/");
    expect(aboutContactPath("tr")).toBe("/tr/about/#contact");
    expect(aboutContactPath("en")).toBe("/en/about/#contact");
    expect(privacyPath("en")).toBe("/en/privacy/");
    expect(termsPath("tr")).toBe("/tr/terms/");
    expect(sourcesPath("en")).toBe("/en/sources/");
    for (const fn of [aboutPath, aboutContactPath, privacyPath, termsPath, sourcesPath]) {
      expect(() => fn("ar" as Locale)).toThrow();
    }
  });

  it("builds Event paths (Story 2.6)", () => {
    expect(eventPath("en", "2023-06-tcmb-rate-decision")).toBe("/en/events/2023-06-tcmb-rate-decision/");
    expect(eventPath("tr", "x")).toBe("/tr/events/x/");
    for (const bad of ["", "Foo", "a_b", "a--b", "-a", "a/b", "../x", "a b"]) {
      expect(() => eventPath("en", bad)).toThrow(/not a kebab-case Event id/);
    }
    expect(() => eventPath("ar" as Locale, "x")).toThrow();
  });

  it("builds Learn Article paths (Story 6.1)", () => {
    expect(learnPath("en", "what-moves-a-currency")).toBe("/en/learn/what-moves-a-currency/");
    expect(learnPath("tr", "x")).toBe("/tr/learn/x/");
    for (const bad of ["", "Foo", "a_b", "a--b", "-a", "a/b", "../x", "a b"]) {
      expect(() => learnPath("en", bad)).toThrow(/not a kebab-case Article id/);
    }
    expect(() => learnPath("ar" as Locale, "x")).toThrow();
  });

  it("builds the Learn index path (Story 6.2)", () => {
    expect(learnIndexPath("en")).toBe("/en/learn/");
    expect(learnIndexPath("tr")).toBe("/tr/learn/");
    expect(learnPath("en", "x").startsWith(learnIndexPath("en"))).toBe(true);
    expect(() => learnIndexPath("ar" as Locale)).toThrow();
  });

  it("builds the Events list path with its filters (Story 2.11)", () => {
    expect(eventsPath("en")).toBe("/en/events/");
    expect(eventsPath("tr", {})).toBe("/tr/events/");
    expect(eventsPath("en", { type: "tcmb-decision" })).toBe("/en/events/?type=tcmb-decision");
    expect(eventsPath("en", { pair: "usd" })).toBe("/en/events/?pair=usd");
    expect(eventsPath("en", { pair: "EUR" })).toBe("/en/events/?pair=eur");
    // Type first, then pair, whatever the object order.
    expect(eventsPath("tr", { pair: "gbp", type: "other" })).toBe("/tr/events/?type=other&pair=gbp");
    expect(eventsPath("en", { type: undefined, pair: undefined })).toBe("/en/events/");
    expect(() => eventsPath("en", { type: "foo" as never })).toThrow(/not an Event type/);
    expect(() => eventsPath("en", { pair: "xyz" })).toThrow(/not a registry currency code/);
    expect(() => eventsPath("en", { pair: "try" })).toThrow(/not a registry currency code/);
    expect(() => eventsPath("ar" as Locale)).toThrow();
  });

  it("builds the published history path of a pair (Story 2.1)", () => {
    expect(ratesDataPath("USD")).toBe("/data/rates/USD.json");
    expect(ratesDataPath("jod")).toBe("/data/rates/JOD.json");
    expect(() => ratesDataPath("XYZ")).toThrow(/"XYZ" is not a registry currency code/);
    expect(() => ratesDataPath("../x")).toThrow(/not a registry currency code/);
  });

  it("builds the published series path (Story 6.5)", () => {
    expect(seriesDataPath("cpi-yoy")).toBe("/data/series/cpi-yoy.json");
    expect(seriesDataPath("policy-rate")).toBe("/data/series/policy-rate.json");
    expect(seriesDataPath("survey-usd-try")).toBe("/data/series/survey-usd-try.json");
    // Every SeriesId has a path (the list in routes.ts is kept free of Zod).
    for (const id of SeriesId.options) expect(seriesDataPath(id)).toBe(`/data/series/${id}.json`);
    // …and no other id: the accepted set is exactly SeriesId.
    expect([...SERIES_IDS].sort()).toEqual([...SeriesId.options].sort());
    expect(() => seriesDataPath("survey-eur-try")).toThrow(/not a series id/);
    expect(() => seriesDataPath("CPI-YOY")).toThrow(/"CPI-YOY" is not a series id/);
    expect(() => seriesDataPath("../x")).toThrow(/not a series id/);
  });

  it("builds the published Large Moves path (Story 2.9)", () => {
    expect(largeMovesDataPath()).toBe("/data/derived/large-moves.json");
  });

  it("builds home paths", () => {
    expect(homePath("en")).toBe("/en/");
    expect(homePath("tr")).toBe("/tr/");
  });

  it("builds currencies list paths", () => {
    expect(currenciesPath("tr")).toBe("/tr/currencies/");
    expect(currenciesPath("en")).toBe("/en/currencies/");
  });

  it("builds currency paths with lowercase codes", () => {
    expect(currencyPath("tr", "USD")).toBe("/tr/currency/usd/");
    expect(currencyPath("en", "eur")).toBe("/en/currency/eur/");
  });

  it("builds a Currency page path that opens an Event (Story 2.10)", () => {
    expect(currencyPath("en", "USD", { event: "2023-06-fixture-rate-decision" })).toBe("/en/currency/usd/?event=2023-06-fixture-rate-decision");
    expect(currencyPath("tr", "eur", { event: "x" })).toBe("/tr/currency/eur/?event=x");
    expect(currencyPath("en", "USD", {})).toBe("/en/currency/usd/");
    for (const bad of ["", "Foo", "a_b", "a--b", "a&b=c", "../x", "a b"]) {
      expect(() => currencyPath("en", "USD", { event: bad })).toThrow(/not a kebab-case Event id/);
    }
    expect(() => currencyPath("en", "XYZ", { event: "x" })).toThrow(/not a registry currency code/);
  });

  it("builds a Currency page path with a range and an Event type (Story 4.3)", () => {
    expect(currencyPath("en", "USD", { range: "all", type: "tcmb-decision" })).toBe("/en/currency/usd/?range=all&type=tcmb-decision");
    expect(currencyPath("tr", "USD", { range: "all", type: "cpi-release" })).toBe("/tr/currency/usd/?range=all&type=cpi-release");
    for (const range of CHART_RANGES) expect(currencyPath("en", "eur", { range })).toBe(`/en/currency/eur/?range=${range}`);
    expect(currencyPath("en", "USD", { type: "tcmb-decision" })).toBe("/en/currency/usd/?type=tcmb-decision");
    // Order is always range, type, event, whatever the order of the keys.
    expect(currencyPath("en", "USD", { event: "x", type: "cpi-release", range: "1y" })).toBe("/en/currency/usd/?range=1y&type=cpi-release&event=x");
    expect(currencyPath("en", "USD", { range: "5y", event: "x" })).toBe("/en/currency/usd/?range=5y&event=x");
    expect(currencyPath("en", "USD", { range: undefined, type: undefined })).toBe("/en/currency/usd/");
  });

  it("CHART_RANGES are the chart's Range chips, lowercased", () => {
    expect([...CHART_RANGES]).toEqual(RANGES.map((r) => r.toLowerCase()));
  });

  it("throws for an unknown range or Event type", () => {
    for (const bad of ["", "All", "1Y", "3m", "max", "all&x=1"]) {
      expect(() => currencyPath("en", "USD", { range: bad as "all" })).toThrow(/is not a range/);
    }
    for (const bad of ["", "rate-decision", "TCMB-DECISION", "tcmb-decision&x=1"]) {
      expect(() => currencyPath("en", "USD", { type: bad as "tcmb-decision" })).toThrow(/is not an Event type/);
    }
  });

  it("builds the What's Ahead path (Story 4.3)", () => {
    expect(aheadPath("en")).toBe("/en/ahead/");
    expect(aheadPath("tr")).toBe("/tr/ahead/");
    expect(() => aheadPath("ar" as Locale)).toThrow(/not enabled/);
  });

  it("accepts every registry code", () => {
    for (const c of CURRENCIES) expect(currencyPath("en", c.code)).toBe(`/en/currency/${c.code.toLowerCase()}/`);
  });

  it("accepts the reserved basket slug", () => {
    expect(currencyPath("en", "BASKET")).toBe("/en/currency/basket/");
    expect(currencyPath("tr", "basket")).toBe("/tr/currency/basket/");
    expect(currencyPath("en", "Basket", { range: "all" })).toBe("/en/currency/basket/?range=all");
    expect(ratesDataPath("basket")).toBe("/data/rates/BASKET.json");
  });

  it("throws a clear message for an unknown code", () => {
    expect(() => currencyPath("en", "XYZ")).toThrow(/"XYZ" is not a registry currency code/);
    expect(() => currencyPath("en", "")).toThrow(/not a registry currency code/);
    expect(() => currencyPath("en", "usd/../x")).toThrow(/not a registry currency code/);
  });

  it("throws a clear message for a disabled locale", () => {
    expect(() => homePath("ar" as Locale)).toThrow(/Locale "ar" is not enabled/);
    expect(() => currenciesPath("ru" as Locale)).toThrow(/Locale "ru" is not enabled/);
    expect(() => currencyPath("ar" as Locale, "USD")).toThrow(/Locale "ar" is not enabled/);
  });

  it("throws for a locale the table does not know", () => {
    expect(() => homePath("de" as Locale)).toThrow(/"de" is not a known locale/);
  });

  it("ends every path with a slash (trailingSlash: always)", () => {
    for (const p of [homePath("tr"), currenciesPath("en"), currencyPath("tr", "GBP")]) expect(p.endsWith("/")).toBe(true);
  });
});

describe("currencyPathPrefix", () => {
  it("is the start of every Currency page address", () => {
    expect(currencyPathPrefix("en")).toBe("/en/currency/");
    expect(currencyPathPrefix("tr")).toBe("/tr/currency/");
    for (const c of CURRENCIES) expect(currencyPath("en", c.code).startsWith(currencyPathPrefix("en"))).toBe(true);
    expect(() => currencyPathPrefix("ar" as Locale)).toThrow(/not enabled/);
  });
});

describe("alternatePath", () => {
  it("swaps the leading language segment of a deep path", () => {
    expect(alternatePath("/tr/currency/usd/", "en")).toBe("/en/currency/usd/");
    expect(alternatePath("/en/currencies/", "tr")).toBe("/tr/currencies/");
  });

  it("swaps a home path, including to the same language", () => {
    expect(alternatePath("/tr/", "en")).toBe("/en/");
    expect(alternatePath("/en/", "en")).toBe("/en/");
  });

  it("gives the language's home for paths with no language segment", () => {
    expect(alternatePath("/", "en")).toBe("/en/");
    expect(alternatePath("/404.html", "tr")).toBe("/tr/");
    expect(alternatePath("/404/", "en")).toBe("/en/");
    expect(alternatePath("/ar/", "en")).toBe("/en/");
    expect(alternatePath("/tr", "en")).toBe("/en/");
    expect(alternatePath("/trx/", "en")).toBe("/en/");
  });

  it("keeps everything after the language segment unchanged", () => {
    expect(alternatePath("/tr/currency/eur/", "en")).toBe("/en/currency/eur/");
  });

  it("throws for a disabled target language", () => {
    expect(() => alternatePath("/tr/", "ar" as Locale)).toThrow(/Locale "ar" is not enabled/);
  });
});

describe("liveAlternateHref (Story 7.3)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("follows an open Event sheet's address to the same Event", () => {
    expect(liveAlternateHref("/tr/events/2023-06-fixture-rate-decision/", "", "", "tr", "en")).toBe(
      "/en/events/2023-06-fixture-rate-decision/",
    );
  });

  it("keeps the query string and hash unchanged", () => {
    expect(liveAlternateHref("/en/events/", "?type=crisis&pair=usd", "#list", "en", "tr")).toBe("/tr/events/?type=crisis&pair=usd#list");
    expect(liveAlternateHref("/tr/currency/usd/", "?event=x", "", "tr", "tr")).toBe("/tr/currency/usd/?event=x");
  });

  it("is null when the address does not start with the page language", () => {
    expect(liveAlternateHref("/en/currency/usd/", "", "", "tr", "en")).toBeNull();
    expect(liveAlternateHref("/", "", "", "tr", "en")).toBeNull();
    expect(liveAlternateHref("/404.html", "", "", "tr", "en")).toBeNull();
    expect(liveAlternateHref("/tr", "", "", "tr", "en")).toBeNull();
    expect(liveAlternateHref("/tr/events/e1/", "", "", "en", "tr")).toBeNull();
  });

  it("is null for an unknown or disabled target", () => {
    expect(liveAlternateHref("/tr/", "", "", "tr", "de")).toBeNull();
    expect(liveAlternateHref("/tr/", "", "", "tr", "")).toBeNull();
    expect(liveAlternateHref("/tr/", "", "", "tr", "ar")).toBeNull();
  });

  it("covers Arabic and Russian when they are enabled", async () => {
    vi.doUnmock("../../site.config"); // the real config enables all four
    vi.resetModules();
    const routes = await import("../../src/lib/routes");
    expect(routes.liveAlternateHref("/tr/events/e1/", "?a=1", "#x", "tr", "ar")).toBe("/ar/events/e1/?a=1#x");
    expect(routes.liveAlternateHref("/ar/events/e1/", "", "", "ar", "ru")).toBe("/ru/events/e1/");
    expect(routes.liveAlternateHref("/ru/currency/usd/", "", "", "ru", "en")).toBe("/en/currency/usd/");
    expect(routes.liveAlternateHref("/ru/currency/usd/", "", "", "ar", "en")).toBeNull();
  });
});

describe("pathLocale", () => {
  it("reads the enabled language of the leading segment", () => {
    expect(pathLocale("/tr/")).toBe("tr");
    expect(pathLocale("/en/currency/usd/")).toBe("en");
    expect(pathLocale("/")).toBeNull();
    expect(pathLocale("/404.html")).toBeNull();
    expect(pathLocale("/ar/")).toBeNull();
    expect(pathLocale("/tr/?x=1")).toBe("tr");
    expect(pathLocale("/en/#top")).toBe("en");
  });
});

describe("Home helpers (Story 1.17)", () => {
  it("homeSectionLinks lists only generated sections: none while the Outlook pages are not built", () => {
    expect(homeSectionLinks("tr", { outlook: false, learn: false })).toEqual([]);
    expect(homeSectionLinks("en", { outlook: false, learn: false })).toEqual([]);
    expect(() => homeSectionLinks("ar" as Locale, { outlook: false, learn: false })).toThrow();
  });

  it("homeSectionLinks: one Outlook link to the USD/TRY Outlook while the Outlook pages are built (Story 5.8)", () => {
    for (const lang of ["tr", "en"] as const) {
      expect(homeSectionLinks(lang, { outlook: true, learn: false })).toEqual([
        { id: "outlook", labelKey: "Home.outlookLink", labelVars: { pair: "USD/TRY" }, href: `/${lang}/outlook/usd/` },
      ]);
    }
  });

  it("homeSectionLinks: the Learn link to the Learn index after the Outlook, only while the index lists an Article (Story 6.2)", () => {
    for (const lang of ["tr", "en"] as const) {
      const learn = { id: "learn", labelKey: "Home.learnLink", href: `/${lang}/learn/` };
      expect(homeSectionLinks(lang, { outlook: false, learn: true })).toEqual([learn]);
      expect(homeSectionLinks(lang, { outlook: true, learn: true }).map((l) => l.id)).toEqual(["outlook", "learn"]);
      expect(homeSectionLinks(lang, { outlook: true, learn: false }).map((l) => l.id)).toEqual(["outlook"]);
    }
  });

  it("homeTeasers is empty with no published Event (Story 2.11)", () => {
    expect(homeTeasers("tr", [])).toEqual([]);
    expect(homeTeasers("en", [])).toEqual([]);
  });
});
